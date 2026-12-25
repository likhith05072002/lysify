"""Lysify API, and the built frontend, on one origin."""
import asyncio
import hashlib
import hmac
import html
import io
import json
import logging
import secrets
import shutil
import time
import zipfile
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode, urlparse

import httpx
from fastapi import APIRouter, Depends, FastAPI, File, Form, Request, UploadFile, WebSocket
from fastapi.exceptions import RequestValidationError
from fastapi.responses import (FileResponse, HTMLResponse, JSONResponse, PlainTextResponse, RedirectResponse, Response,
                               StreamingResponse)

from . import config, db, growth, ingest, providers, recap, study, syllabus, usage, voices
from .classroom import Classroom
from .voice import Session

log = logging.getLogger("lysify")
if not log.handlers:                               # app messages to the console
    _handler = logging.StreamHandler()
    _handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
    log.addHandler(_handler)
    log.setLevel(logging.INFO)
COOKIE, STATE_COOKIE = "lysify_session", "lysify_oauth"
SESSION_DAYS = 30
SSE = {"Cache-Control": "no-cache", "X-Accel-Buffering": "no"}
SAMPLE = ("Why cells need ATP\n\nCells rarely pay for work with glucose directly. They use a small molecule "
          "called adenosine triphosphate, or ATP. ATP has three phosphate groups. When a cell splits off one "
          "phosphate, forming ADP, energy is released that the cell can use.\n\n"
          "The energy does not come from one bond exploding. ADP and the free phosphate are more stable than "
          "ATP and water. Three negatively charged phosphates in a row repel each other, so separating one "
          "relieves that strain.\n\nWhat the energy does\n\nCells use ATP to contract muscle, pump ions across "
          "membranes and build large molecules. A resting adult turns over roughly their own body weight in "
          "ATP each day, because each molecule is recycled many times.\n\nRebuilding ATP\n\nCells rebuild ATP "
          "from ADP using energy from food. Glycolysis makes a small amount in the cytoplasm. Mitochondria "
          "make most of it using oxygen.")

locks: dict[str, asyncio.Lock] = {}
tasks: set[asyncio.Task] = set()


def background(coroutine):
    task = asyncio.create_task(coroutine)
    tasks.add(task)
    task.add_done_callback(tasks.discard)


async def forget_old_guests():
    """Once a day, delete guests who can no longer get back in, with everything they made."""
    while True:
        for guest in growth.expired_guests():
            _delete_everything(guest["id"])
        await asyncio.sleep(86400)


@asynccontextmanager
async def lifespan(_app):
    for doc in db.find("document"):              # processing interrupted by a restart
        if doc["status"]["stage"] not in ("ready", "failed"):
            doc["status"].update(stage="failed", error={"code": "processing_failed",
                                                        "message": "Processing was interrupted. Try again."})
            db.put("document", doc["id"], doc["user_id"], doc)
    background(forget_old_guests())
    yield
    for task in list(tasks):
        task.cancel()
    await providers.close()


app = FastAPI(title="Lysify", lifespan=lifespan, docs_url=None, redoc_url=None)
api = APIRouter(prefix="/api")


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str):
        self.status, self.code, self.message = status, code, message


def error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": message}}, status_code=status)


@app.exception_handler(ApiError)
async def _api_error(_r, e: ApiError):
    return error(e.status, e.code, e.message)


@app.exception_handler(providers.ProviderError)
async def _provider_error(_r, e):
    log.warning("provider: %s", e)
    return error(502, "provider_error", "The tutor is unavailable right now. Try again.")


@app.exception_handler(RequestValidationError)
async def _invalid(_r, _e):
    return error(422, "invalid_request", "That request was not valid.")


def not_found() -> ApiError:
    return ApiError(404, "not_found", "That could not be found.")


def out_of_time() -> ApiError:
    return ApiError(402, "out_of_time", "You have used all your tutor time for this month.")


# ─── sessions ───

def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def user_for(cookies: dict) -> dict | None:
    session = db.get("session", _hash(cookies.get(COOKIE, "")))
    if not session or session["expires"] < datetime.now(timezone.utc).isoformat():
        return None
    return db.get("user", session["user_id"])


def current_user(request: Request) -> dict:
    user = user_for(request.cookies)
    if not user:
        raise ApiError(401, "unauthorized", "Please sign in.")
    origin = request.headers.get("origin")       # cookie auth: refuse cross-site writes
    if request.method != "GET" and origin and urlparse(origin).netloc != request.headers.get("host"):
        raise ApiError(403, "bad_origin", "Request refused.")
    if request.method == "POST" and growth.too_often(f"writes:{user['id']}", config.WRITES_PER_DAY, 86400):
        raise ApiError(429, "busy", "That is a lot for one day. Please come back tomorrow.")
    return user


def _new_user(user_id: str, name: str, email: str, avatar: str | None = None, **more) -> dict:
    return db.put("user", user_id, user_id, {
        "id": user_id, "name": name, "email": email, "avatar_url": avatar, "age_confirmed": False,
        "terms_accepted_at": None, "onboarded": False, "guest": False, "source": "",
        "profile": {"studying": None, "goal": None, "exam_date": None, "styles": [], "lesson_voice_id": None,
                    "tutor_voice_id": None, "playback_speed": 1, "theme": "system"}, **more})


def _sign_in(email: str, name: str, avatar: str | None, return_to: str, before: dict | None = None) -> RedirectResponse:
    """`before` is who this browser was until now: a guest's courses move to the account."""
    user_id = "usr_" + _hash(email.lower())[:20]
    guest = before if before and before.get("guest") else None
    if not db.get("user", user_id):
        kept = {k: guest[k] for k in ("age_confirmed", "terms_accepted_at", "onboarded", "source", "profile")} if guest else {}
        _new_user(user_id, name, email, avatar, **kept)
        growth.count("signup", kept.get("source"))
    if guest:
        db.move_user(guest["id"], user_id)
    safe = return_to if return_to.startswith("/") and not return_to.startswith(("//", "/\\")) else "/app"
    return _start_session(RedirectResponse(safe, status_code=303), user_id)


def _start_session(response: Response, user_id: str) -> Response:
    token = secrets.token_urlsafe(32)
    db.put("session", _hash(token), user_id, {
        "user_id": user_id, "expires": (datetime.now(timezone.utc) + timedelta(days=SESSION_DAYS)).isoformat()})
    response.set_cookie(COOKIE, token, max_age=SESSION_DAYS * 86400, httponly=True, samesite="lax",
                        secure=config.PUBLIC_URL.startswith("https"), path="/")
    return response


def _redirect_uri(request: Request) -> str:
    base = config.PUBLIC_URL.rstrip("/") or f"{request.url.scheme}://{request.url.netloc}"
    return f"{base}/api/auth/google/callback"


def _state(value: str) -> str:
    return hmac.new(config.SESSION_SECRET.encode(), value.encode(), hashlib.sha256).hexdigest()


@api.get("/auth/google/start")
async def google_start(request: Request, return_to: str = "/app"):
    if config.GOOGLE_CLIENT_ID and config.GOOGLE_CLIENT_SECRET:
        nonce = secrets.token_urlsafe(16)
        url = "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode({
            "client_id": config.GOOGLE_CLIENT_ID, "redirect_uri": _redirect_uri(request),
            "response_type": "code", "scope": "openid email profile", "state": f"{nonce}.{_state(nonce)}"})
        response = RedirectResponse(url, status_code=303)
        response.set_cookie(STATE_COOKIE, json.dumps([nonce, return_to]), max_age=600, httponly=True, samesite="lax")
        return response
    if config.TEST_ACCESS_CODE:
        return _code_page(return_to)
    local = request.client and request.client.host in ("127.0.0.1", "::1", "testclient")
    host = request.url.hostname in ("localhost", "127.0.0.1", "testserver")
    if config.DEV_LOGIN and local and host and not config.PUBLIC_URL:
        return _sign_in("student@localhost", "Local Student", None, return_to, user_for(request.cookies))
    return RedirectResponse("/signin?error=1", status_code=303)


@api.get("/auth/options")
async def sign_in_options():
    """Which ways in are open right now, so the page offers only what works."""
    local = config.DEV_LOGIN and not config.PUBLIC_URL
    return {"google": bool(config.GOOGLE_CLIENT_ID and config.GOOGLE_CLIENT_SECRET) or local,
            "guest": growth.guests_today() < config.GUESTS_PER_DAY, "code": bool(config.TEST_ACCESS_CODE),
            "guest_seconds": config.GUEST_SECONDS}


def _visitor(request: Request) -> str:
    """Their address, used only in memory to spot too many tries. Cloudflare sets the header; it is never stored."""
    return request.headers.get("cf-connecting-ip") or (request.client.host if request.client else "")


@api.post("/auth/guest")
async def guest_sign_in(request: Request):
    """Start learning straight away. The work is kept in this browser's session until they make an account."""
    origin = request.headers.get("origin")
    if origin and urlparse(origin).netloc != request.headers.get("host"):
        raise ApiError(403, "bad_origin", "Request refused.")
    user = user_for(request.cookies)
    if user:
        return user
    body = await request.json()
    if body.get("agreed") is not True:
        raise ApiError(422, "agreement_required", "Confirm that you are 13 or older and accept the terms.")
    if growth.guests_today() >= config.GUESTS_PER_DAY:
        raise ApiError(429, "full_today", "All of today's free tries are taken. New ones open tomorrow.")
    if growth.too_often(f"guest:{_visitor(request)}", config.GUESTS_PER_VISITOR, 86400):
        raise ApiError(429, "full_today", "You have already tried Lysify a few times today. Please come back tomorrow.")
    source = growth.clean_source(body.get("source"))
    user = _new_user(db.new_id("gst"), "Guest", "", guest=True, source=source, age_confirmed=True,
                     terms_accepted_at=ingest.now(), onboarded=True)
    growth.count("guest", source)
    growth.seen(user)
    return _start_session(JSONResponse(user), user["id"])


@api.post("/event", status_code=204)
async def event(request: Request):
    """An anonymous tally: how many visits, and from which site. No cookie, address or identity is kept."""
    body = await request.json()
    if body.get("name") in growth.PUBLIC_EVENTS and not growth.too_often(f"event:{_visitor(request)}", 60, 3600):
        growth.count(body["name"], body.get("source"))
    return Response(status_code=204)


@api.post("/contact", status_code=204)
async def contact(request: Request):
    body = await request.json()
    text = str(body.get("message") or "").strip()
    if not text:
        raise ApiError(422, "empty", "Write a message first.")
    if growth.too_often(f"contact:{_visitor(request)}", 5, 86400) or growth.too_often("contact", 200, 86400):
        raise ApiError(429, "busy", "Too many messages today. Please try again tomorrow.")
    db.put("message", db.new_id("msg"), "", {"at": ingest.now(), "email": str(body.get("email") or "").strip()[:200],
                                             "message": text[:4000]})
    return Response(status_code=204)


_wrong_codes: dict[str, list[float]] = {}      # by visitor address: when they got the code wrong
_CODE_PAGE = """<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>Sign in · Lysify</title><style>body{font:16px system-ui;background:#faf9f6;color:#1c1b19;margin:0;
display:grid;min-height:100vh;place-items:center;padding:16px;box-sizing:border-box}form{width:100%%;max-width:340px}
input,button{width:100%%;box-sizing:border-box;font:inherit;padding:12px;border-radius:10px;margin-top:6px}
input{border:1px solid #cbc6bb;background:#fff}button{border:0;background:#4f3fc4;color:#fff;margin-top:18px}
label{display:block;margin-top:14px;font-size:14px}p.e{color:#b02a22}</style>
<form method=post action=/api/auth/test><h1>Lysify test access</h1>%(error)s
<input type=hidden name=return_to value="%(return_to)s">
<label>Your name<input name=name required maxlength=40 autocomplete=name></label>
<label>Access code<input name=code type=password required autocomplete=off></label>
<button>Continue</button></form>"""


def _code_page(return_to: str, error: str = "", status: int = 200) -> HTMLResponse:
    return HTMLResponse(_CODE_PAGE % {"return_to": html.escape(return_to, quote=True),
                                      "error": f"<p class=e>{html.escape(error)}</p>" if error else ""},
                        status_code=status, headers={"Cache-Control": "no-store"})


@api.post("/auth/test")
async def test_sign_in(request: Request, name: str = Form(""), code: str = Form(""), return_to: str = Form("/app")):
    origin = request.headers.get("origin")
    if not config.TEST_ACCESS_CODE or (origin and urlparse(origin).netloc != request.headers.get("host")):
        raise ApiError(403, "forbidden", "Request refused.")
    who = request.headers.get("cf-connecting-ip") or (request.client.host if request.client else "")
    recent = [t for t in _wrong_codes.get(who, []) if time.monotonic() - t < 600]
    if len(recent) >= 8:
        return _code_page(return_to, "Too many tries. Wait a few minutes.", 429)
    name = " ".join(name.split())[:40]
    if not name or not hmac.compare_digest(code.strip().encode(), config.TEST_ACCESS_CODE.encode()):
        _wrong_codes[who] = [*recent, time.monotonic()]
        return _code_page(return_to, "That code isn't right.", 401)
    return _sign_in(f"{name.lower()}@test.lysify", name, None, return_to, user_for(request.cookies))


@api.get("/auth/google/callback")
async def google_callback(request: Request, code: str = "", state: str = ""):
    try:
        nonce, return_to = json.loads(request.cookies.get(STATE_COOKIE, ""))
        if not hmac.compare_digest(state, f"{nonce}.{_state(nonce)}"):
            raise ValueError("state")
        async with httpx.AsyncClient(timeout=15) as c:
            token = (await c.post("https://oauth2.googleapis.com/token", data={
                "code": code, "client_id": config.GOOGLE_CLIENT_ID, "client_secret": config.GOOGLE_CLIENT_SECRET,
                "redirect_uri": _redirect_uri(request), "grant_type": "authorization_code"})).json()
            info = (await c.get("https://openidconnect.googleapis.com/v1/userinfo",
                                headers={"Authorization": f"Bearer {token['access_token']}"})).json()
        if not info.get("email_verified"):
            raise ValueError("unverified email")
    except Exception:  # noqa: BLE001
        log.warning("google sign-in failed", exc_info=True)
        return RedirectResponse("/signin?error=1", status_code=303)
    return _sign_in(info["email"], info.get("name") or info["email"], info.get("picture"), return_to,
                    user_for(request.cookies))


@api.get("/auth/me")
async def me(user: dict = Depends(current_user)):
    growth.seen(user)
    return user


@api.post("/auth/logout", status_code=204)
async def logout(request: Request, user: dict = Depends(current_user)):
    db.delete("session", _hash(request.cookies.get(COOKIE, "")))
    response = Response(status_code=204)
    response.delete_cookie(COOKIE, path="/")
    return response


# ─── account ───

@api.patch("/profile")
async def update_profile(request: Request, user: dict = Depends(current_user)):
    body = await request.json()
    for key, value in body.items():
        if key in user["profile"]:
            user["profile"][key] = value
        elif key == "name" and str(value).strip():
            user["name"] = str(value)[:80]
        elif key in ("age_confirmed", "onboarded"):
            user[key] = bool(value)
        elif key == "accept_terms" and value:
            user["terms_accepted_at"] = ingest.now()
    return db.put("user", user["id"], user["id"], user)


def _delete_everything(user_id: str) -> None:
    for doc in db.find("document", user_id):
        _remove_files(doc["id"], user_id)
    db.delete_user(user_id)


@api.delete("/account", status_code=204)
async def delete_account(user: dict = Depends(current_user)):
    _delete_everything(user["id"])
    response = Response(status_code=204)
    response.delete_cookie(COOKIE, path="/")
    return response


@api.get("/account/export")
async def export_account(user: dict = Depends(current_user)):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for kind in ("user", "document", "pages", "lesson", "conversation", "quiz", "card", "activity"):
            z.writestr(f"{kind}.json", json.dumps(db.find(kind, user["id"]), indent=2))
    return Response(out.getvalue(), media_type="application/zip",
                    headers={"Content-Disposition": "attachment; filename=lysify-data.zip"})


# ─── documents ───

def _document(doc_id: str, user: dict) -> dict:
    doc = db.get("document", doc_id, user["id"])
    if not doc:
        raise not_found()
    return doc


def _public_doc(doc: dict) -> dict:
    lessons = db.find("lesson", doc["user_id"], parent=doc["id"])
    done = sum(le["status"] == "learned" for le in lessons)
    shown = {k: v for k, v in doc.items() if k not in ("chapters", "user_id")}
    shown["progress"] = done / len(lessons) if lessons else 0
    return shown


def log_activity(user_id: str, kind: str, title: str, detail: str, doc_id=None, lesson_id=None):
    item_id = db.new_id("act")
    db.put("activity", item_id, user_id, {"id": item_id, "kind": kind, "title": title, "detail": detail,
                                          "at": ingest.now(), "document_id": doc_id, "lesson_id": lesson_id})


def _store_path(doc_id: str):
    path = config.DATA_DIR / "files"
    path.mkdir(parents=True, exist_ok=True)
    return path / doc_id


def _remove_files(doc_id: str, user_id: str):
    """The upload and any audio made from it."""
    _store_path(doc_id).unlink(missing_ok=True)
    for photo in _store_path(doc_id).parent.glob(f"{doc_id}_photo*"):
        photo.unlink(missing_ok=True)
    for lesson in db.find("lesson", user_id, parent=doc_id):
        shutil.rmtree(config.DATA_DIR / "audio" / lesson["id"], ignore_errors=True)
    shutil.rmtree(config.DATA_DIR / "audio" / "recap" / doc_id, ignore_errors=True)
    for folder in (config.DATA_DIR / "audio" / "recap").glob(f"{doc_id}-p*"):       # the full video's chapters
        shutil.rmtree(folder, ignore_errors=True)
    db.delete("recap", doc_id)


@api.get("/documents")
async def documents(user: dict = Depends(current_user)):
    return {"items": [_public_doc(d) for d in db.find("document", user["id"])], "next_cursor": None,
            "limits": {"max_bytes": config.MAX_BYTES, "max_pages": config.MAX_PAGES}}


@api.post("/documents")
async def create_document(user: dict = Depends(current_user), file: UploadFile | None = File(None),
                          text: str = Form(""), title: str = Form(""), sample: str = Form(""),
                          password: str = Form(""), rights_confirmed: str = Form(""), brief: str = Form(""),
                          photos: list[UploadFile] = File(default=[]), from_plan: str = Form("")):
    if user.get("guest") and len(db.find("document", user["id"])) >= config.GUEST_COURSES:
        raise ApiError(429, "guest_limit", f"You can keep {config.GUEST_COURSES} courses without an account. "
                                           "Delete one to add another.")
    if growth.too_often(f"courses:{user['id']}", config.COURSES_PER_DAY, 86400):
        raise ApiError(429, "busy", "That is a lot of courses for one day. Please add more tomorrow.")
    auto_title = False
    if sample == "true":
        data, kind, title = SAMPLE.encode(), "text", "Why cells need ATP (sample)"
    else:
        if rights_confirmed != "true":
            raise ApiError(422, "rights_required", "Confirm that you may use this material.")
        if file is not None:
            ext = (file.filename or "").rsplit(".", 1)[-1].lower()
            if ext in ("png", "jpg", "jpeg"):
                raise ApiError(415, "unsupported", "Photos of notes are not supported yet.")
            if ext not in ingest.KINDS:
                raise ApiError(415, "unsupported", "Use a PDF, Word, PowerPoint, text or Markdown file.")
            data = await file.read(config.MAX_BYTES + 1)
            if len(data) > config.MAX_BYTES:
                raise ApiError(413, "too_large", "That file is larger than the 50 MB limit.")
            kind, title = ingest.KINDS[ext], (file.filename or "Document").rsplit(".", 1)[0]
        elif from_plan == "true" and text.strip():          # topics to be taught, not material to read
            text = text.strip()[:syllabus.PLAN_CHARS]
            data, kind = text.encode(), "text"
            auto_title = not title.strip()
            if auto_title:
                title = next(ln.strip() for ln in text.splitlines() if ln.strip())[:80]
        elif text.strip():
            text = ingest.clean_web_text(text)
            data, kind = text.encode()[:config.MAX_BYTES], "text"
            auto_title = not title.strip()
            if auto_title:                          # a stand-in until the plan names it by its topic
                first = next((ln.strip() for ln in text.splitlines() if len(ln.strip()) > 3), "")
                title = first[:80] + ("…" if len(first) > 80 else "")
        else:
            raise ApiError(422, "empty", "Add a file or paste some text.")
    doc_id = db.new_id("doc")
    doc = {"id": doc_id, "user_id": user["id"], "title": (title or "Pasted notes")[:150], "kind": kind, "pages": 0,
           "size_bytes": len(data), "folder": None, "favorite": False, "created_at": ingest.now(),
           "last_opened_at": None, "progress": 0, "current_lesson_id": None, "current_lesson_title": None,
           "notice": None, "chapters": [], "auto_title": auto_title, "from_plan": from_plan == "true", "brief": brief.strip()[:1000], "goal": None, "level": None,
           "status": {"stage": "uploading", "percent": 5, "error": None, "scanned_pages": False}}
    # Pages photographed for this course: kept so the class can show them next to their text.
    for i, photo in enumerate(photos[:40]):
        image = await photo.read(10 * 1024 * 1024 + 1)
        if len(image) <= 10 * 1024 * 1024:
            _store_path(doc_id).with_name(f"{doc_id}_photo{i}").write_bytes(image)
            doc["photos"] = i + 1
    db.put("document", doc_id, user["id"], doc)
    _store_path(doc_id).write_bytes(data)
    log_activity(user["id"], "upload", doc["title"], "Added to your library", doc_id)
    growth.count("course", user.get("source"))
    background(ingest.process(user["id"], doc_id, data, kind, password))
    return _public_doc(doc)


MATERIAL_CHARS = 40_000   # most a student can add to a class at once
IMAGES = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png", "webp": "image/webp"}


@api.post("/extract")
async def extract_text(user: dict = Depends(current_user), file: UploadFile = File(...)):
    """The text of a file or photo: attached during a class, or pages photographed for a new course."""
    ext = (file.filename or "").rsplit(".", 1)[-1].lower()
    if ext not in ingest.KINDS and ext not in IMAGES:
        raise ApiError(415, "unsupported", "Use a photo, PDF, Word, PowerPoint, text or Markdown file.")
    data = await file.read(config.MAX_BYTES + 1)
    if len(data) > config.MAX_BYTES:
        raise ApiError(413, "too_large", "That file is larger than the 50 MB limit.")
    if ext in IMAGES:                           # a photo of a page, a board or an article: the AI reads it
        if len(data) > 10 * 1024 * 1024:
            raise ApiError(413, "too_large", "That photo is too large. Try again with a smaller one.")
        try:
            text = await providers.read_image(data, IMAGES[ext])
        except providers.ProviderError:
            raise ApiError(502, "image_failed", "I couldn't read that photo. Try again in better light.") from None
    elif ext in ("txt", "md"):                  # short notes are fine here
        text = data.decode("utf-8", errors="replace")
    else:
        try:
            pages, _ = await asyncio.to_thread(ingest.extract, data, ingest.KINDS[ext])
        except ingest.IngestError as e:
            raise ApiError(422, e.code, e.message) from None
        text = "\n\n".join(p for p in pages if p.strip())
    if not text.strip():
        raise ApiError(422, "empty", "I couldn't find any text in that file.")
    return {"name": (file.filename or "File").rsplit(".", 1)[0][:80], "text": text[:MATERIAL_CHARS],
            "truncated": len(text) > MATERIAL_CHARS, "words": len(text.split())}


@api.get("/documents/{doc_id}/photos/{n}")
async def document_photo(doc_id: str, n: int, user: dict = Depends(current_user)):
    _document(doc_id, user)
    path = _store_path(doc_id).with_name(f"{doc_id}_photo{n}")
    if not path.is_file():
        raise ApiError(404, "not_found", "No such photo.")
    return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=86400"})


@api.get("/documents/{doc_id}")
async def get_document(doc_id: str, user: dict = Depends(current_user)):
    return _public_doc(_document(doc_id, user))


@api.patch("/documents/{doc_id}")
async def patch_document(doc_id: str, request: Request, user: dict = Depends(current_user)):
    doc, body = _document(doc_id, user), await request.json()
    for key in ("title", "folder", "favorite", "brief"):
        if key in body:
            doc[key] = body[key]
    if (body.get("retry") or body.get("password")) and doc["status"]["stage"] == "failed":
        doc["status"] = {"stage": "uploading", "percent": 5, "error": None, "scanned_pages": False}
        db.put("document", doc_id, user["id"], doc)
        background(ingest.process(user["id"], doc_id, _store_path(doc_id).read_bytes(), doc["kind"],
                                  body.get("password") or ""))
    return _public_doc(db.put("document", doc_id, user["id"], doc))


@api.delete("/documents/{doc_id}", status_code=204)
async def delete_document(doc_id: str, user: dict = Depends(current_user)):
    _document(doc_id, user)
    _remove_files(doc_id, user["id"])
    db.delete_parent(user["id"], doc_id)
    db.delete("document", doc_id)
    return Response(status_code=204)


@api.get("/documents/{doc_id}/events")
async def document_events(doc_id: str, user: dict = Depends(current_user)):
    _document(doc_id, user)

    async def stream():
        last = None
        for _ in range(900):
            doc = db.get("document", doc_id, user["id"])
            if doc is None:
                return
            if doc["status"] != last:
                last = doc["status"]
                yield f"data: {json.dumps(last)}\n\n"
            if last["stage"] in ("ready", "failed"):
                return
            await asyncio.sleep(0.7)
    return StreamingResponse(stream(), media_type="text/event-stream", headers=SSE)


@api.get("/documents/{doc_id}/outline")
async def outline(doc_id: str, user: dict = Depends(current_user)):
    doc = _document(doc_id, user)
    lessons = {le["id"]: le for le in db.find("lesson", user["id"], parent=doc_id)}
    return {"document_id": doc_id, "chapters": [
        {"id": ch["id"], "title": ch["title"], "lessons": [
            {k: lessons[i][k] for k in ("id", "title", "minutes", "status")} for i in ch["lesson_ids"] if i in lessons]}
        for ch in doc["chapters"]]}


@api.get("/documents/{doc_id}/pages/{n}")
async def document_page(doc_id: str, n: int, user: dict = Depends(current_user)):
    _document(doc_id, user)
    row = db.get("pages", doc_id, user["id"])
    if not row or not 1 <= n <= len(row["pages"]):
        raise not_found()
    paragraphs = [" ".join(p.split()) for p in row["pages"][n - 1].split("\n\n") if p.strip()]
    return {"number": n, "total": len(row["pages"]), "heading": None, "paragraphs": paragraphs, "image_url": None}


# ─── recap: an animated, narrated explainer of the whole course ───

def _chapters(doc: dict, row: dict, user: dict) -> list[dict]:
    """The course as chapters of lessons, each lesson with how much text it holds."""
    lessons = {le["id"]: le for le in db.find("lesson", user["id"], parent=doc["id"])}
    out = []
    for chapter in doc["chapters"]:
        items = [{"title": lessons[i]["title"], "start_page": lessons[i]["start_page"], "end_page": lessons[i]["end_page"],
                  "chars": sum(len(t) for t in row["pages"][lessons[i]["start_page"] - 1:lessons[i]["end_page"]])}
                 for i in chapter["lesson_ids"] if i in lessons]
        if items:
            out.append({"title": chapter["title"], "lessons": items})
    return out


def _bounds(chapters: list[dict]) -> dict:
    return recap.video_bounds(sum(len(c["lessons"]) for c in chapters))


def _minutes(asked: float | None, limits: dict) -> float:
    """What the student asked for, kept inside what is sensible for this document."""
    return max(limits["min"], min(limits["max"], float(asked))) if asked else float(limits["default"])


def _spend_video(user: dict, minutes: float) -> None:
    if not growth.spend_video(user, minutes):
        allowed = config.GUEST_VIDEO_MINUTES if user.get("guest") else config.VIDEO_MINUTES
        raise ApiError(429, "video_limit", f"You can make {allowed} minutes of video a day. Choose a shorter one, or come back tomorrow.")
    growth.count("video", user.get("source"))


@api.get("/documents/{doc_id}/video-plan")
async def video_plan(doc_id: str, minutes: float | None = None, user: dict = Depends(current_user)):
    """What the length slider offers for this course, and (for the full video) how the chosen total would be split
    into videos. Nothing is made and nothing is spent."""
    doc = _document(doc_id, user)
    row = db.get("pages", doc_id, user["id"])
    if not row or doc["status"]["stage"] != "ready":
        raise ApiError(409, "not_ready", "This document is still being prepared.")
    chapters = _chapters(doc, row, user)
    bounds = _bounds(chapters)
    total = _minutes(minutes, bounds["full"])
    units = recap.plan_units(chapters, total * 60)
    return {"topics": sum(len(c["lessons"]) for c in chapters), "recap": bounds["recap"],
            "full": {**bounds["full"], "minutes": total,
                     "videos": [{"part": u["part"], "title": u["title"], "minutes": round(u["seconds"] / 60, 1),
                                 "topics": len(u["lessons"])} for u in units]}}


@api.get("/documents/{doc_id}/recap")
async def get_recap(doc_id: str, part: int | None = None, user: dict = Depends(current_user)):
    """The recap, or with part=N video N of the full video."""
    _document(doc_id, user)
    return recap.public(db.get("recap", recap.part_key(doc_id, part), user["id"]))


@api.post("/documents/{doc_id}/recap")
async def start_recap(doc_id: str, force: bool = False, part: int | None = None, minutes: float | None = None,
                      user: dict = Depends(current_user)):
    """Begin making the recap (or one video of the full video again) in the background, about `minutes` long."""
    doc = _document(doc_id, user)
    key = recap.part_key(doc_id, part)
    item = db.get("recap", key, user["id"])
    row = db.get("pages", doc_id, user["id"])
    if doc["status"]["stage"] == "ready" and row and row["pages"] and (force or recap.stale(item)):
        voice = voices.lesson(user["profile"]["lesson_voice_id"])["engine_voice"]
        if part is None:
            chapters = _chapters(doc, row, user)
            target = _minutes(minutes, _bounds(chapters)["recap"]) * 60
            _spend_video(user, target / 60)
            topics = [le["title"] for c in chapters for le in c["lessons"]]
            background(recap.make(user["id"], key, row["pages"], doc.get("brief") or "", voice,
                                  target_s=target, topics=topics))
        else:
            made = db.get("lecture", doc_id, user["id"]) or {"units": []}
            unit = next((u for u in made["units"] if u["part"] == part), None)
            if not unit:
                raise not_found()
            _spend_video(user, unit["seconds"] / 60)
            unit = {**unit, "pages": row["pages"][unit["pages"][0] - 1:unit["pages"][1]]}
            background(recap.make_lecture(user["id"], doc_id, [unit], doc.get("brief") or "", voice, force=True))
        item = {"status": "planning", "title": "", "scenes": [], "total": 0}
    return recap.public(item)


@api.get("/documents/{doc_id}/lecture")
async def get_lecture(doc_id: str, user: dict = Depends(current_user)):
    """The full video as it was planned: one entry per video, with how far each has got."""
    _document(doc_id, user)
    made = db.get("lecture", doc_id, user["id"])
    parts = []
    for u in (made or {"units": []})["units"]:
        item = db.get("recap", recap.part_key(doc_id, u["part"]), user["id"])
        shown = recap.public(item)
        parts.append({"part": u["part"], "title": u["title"], "status": shown["status"] if item else "none",
                      "ready": len(shown["scenes"]), "total": shown["total"], "planned_minutes": round(u["seconds"] / 60, 1),
                      "seconds": round(sum(s["seconds"] for s in shown["scenes"]))})
    return {"making": doc_id in recap.lecturing, "minutes": made and made["minutes"], "parts": parts}


@api.post("/documents/{doc_id}/lecture")
async def start_lecture(doc_id: str, force: bool = False, minutes: float | None = None, user: dict = Depends(current_user)):
    """Plan the full video for about `minutes` in all, split among its videos, and make them in the background."""
    doc = _document(doc_id, user)
    row = db.get("pages", doc_id, user["id"])
    if doc["status"]["stage"] == "ready" and row and row["pages"] and doc_id not in recap.lecturing:
        chapters = _chapters(doc, row, user)
        total = _minutes(minutes, _bounds(chapters)["full"])
        _spend_video(user, total)
        units = recap.plan_units(chapters, total * 60)
        db.put("lecture", doc_id, user["id"], {"minutes": total, "units": units}, parent=doc_id)
        for u in units:                                      # a new plan starts again; the old videos no longer match it
            if force:
                db.delete("recap", recap.part_key(doc_id, u["part"]))
        voice = voices.lesson(user["profile"]["lesson_voice_id"])["engine_voice"]
        made = [{**u, "pages": row["pages"][u["pages"][0] - 1:u["pages"][1]]} for u in units]
        background(recap.make_lecture(user["id"], doc_id, made, doc.get("brief") or "", voice, force=force))
    return {"making": True}


@api.get("/documents/{doc_id}/recap/audio/{index}")
async def recap_audio(doc_id: str, index: int, part: int | None = None, user: dict = Depends(current_user)):
    _document(doc_id, user)
    path = recap.audio_path(recap.part_key(doc_id, part), index)
    if not path.exists():
        raise not_found()
    return FileResponse(path, media_type="audio/wav", headers={"Cache-Control": "private, max-age=3600"})


@api.post("/documents/{doc_id}/share")
async def share_video(doc_id: str, part: int | None = None, user: dict = Depends(current_user)):
    """A public link to one finished video. Only the video is shared, never the document or the course."""
    _document(doc_id, user)
    video = db.get("recap", recap.part_key(doc_id, part), user["id"])
    if not video or video["status"] != "ready":
        raise ApiError(409, "not_ready", "Make the video first.")
    growth.count("share", user.get("source"))
    return {"path": f"/watch/{growth.share(user['id'], doc_id, part)['id']}"}


@api.delete("/documents/{doc_id}/share", status_code=204)
async def stop_sharing(doc_id: str, part: int | None = None, user: dict = Depends(current_user)):
    _document(doc_id, user)
    for item in db.find("share", user["id"], parent=doc_id):
        if item["part"] == part:
            db.delete("share", item["id"])
    return Response(status_code=204)


@api.get("/shared")
async def example_videos(response: Response):
    response.headers["X-Robots-Tag"] = "noindex"         # search engines may read this to draw a page, not list it
    return {"items": growth.listing()}


@api.get("/shared/{name}")
async def shared_video(name: str, response: Response):
    item = growth.find_share(name)
    video = item and growth.shared_video(item)
    if not video:
        raise not_found()
    response.headers["X-Robots-Tag"] = "noindex"
    return video


@api.get("/shared/{name}/{kind}/{index}")
async def shared_media(name: str, kind: str, index: int):
    item = growth.find_share(name)
    if not item or kind not in ("audio", "image"):
        raise not_found()
    key = recap.part_key(item["doc_id"], item["part"])
    path = recap.audio_path(key, index) if kind == "audio" else recap.image_path(key, index)
    if not path.exists():
        raise not_found()
    mime = "audio/wav" if kind == "audio" else "image/png" if path.read_bytes()[1:4] == b"PNG" else "image/jpeg"
    return FileResponse(path, media_type=mime, headers={"Cache-Control": f"{'public' if item['slug'] else 'private'}, max-age=3600",
                                                         "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex"})


@api.get("/documents/{doc_id}/recap/image/{index}")
async def recap_image(doc_id: str, index: int, part: int | None = None, user: dict = Depends(current_user)):
    _document(doc_id, user)
    path = recap.image_path(recap.part_key(doc_id, part), index)
    if not path.exists():
        raise not_found()
    mime = "image/png" if path.read_bytes()[1:4] == b"PNG" else "image/jpeg"
    return FileResponse(path, media_type=mime, headers={"Cache-Control": "private, max-age=3600",
                                                         "X-Content-Type-Options": "nosniff"})


# ─── lessons ───

def _lesson(lesson_id: str, user: dict) -> dict:
    lesson = db.get("lesson", lesson_id, user["id"])
    if not lesson:
        raise not_found()
    return lesson


async def _written(lesson_id: str, user: dict) -> dict:
    _lesson(lesson_id, user)
    async with locks.setdefault(lesson_id, asyncio.Lock()):
        lesson = _lesson(lesson_id, user)
        return lesson if lesson["sentences"] else await ingest.write_lesson(user["id"], lesson)


@api.get("/lessons/{lesson_id}")
async def get_lesson(lesson_id: str, user: dict = Depends(current_user)):
    item = await _written(lesson_id, user)
    doc = _document(item["document_id"], user)
    doc.update(current_lesson_id=item["id"], current_lesson_title=item["title"], last_opened_at=ingest.now())
    db.put("document", doc["id"], user["id"], doc)
    if usage.remaining(user["id"]) > 0:          # have the opening audio ready before "Hear lesson"
        background(_prefetch(item, 0, voices.lesson(user["profile"]["lesson_voice_id"])))
    return {k: v for k, v in item.items() if k not in ("start_page", "end_page")}


def _chunks(lesson: dict) -> list[list[dict]]:
    """A sentence or two per audio request, so playback starts quickly."""
    chunks, current = [], []
    for s in lesson["sentences"]:
        if current and sum(len(x["text"]) for x in current) + len(s["text"]) > 220:
            chunks.append(current)
            current = []
        current.append(s)
    return chunks + ([current] if current else [])


def _seconds(chunk: list[dict]) -> float:
    return max(1.0, sum(len(s["text"]) for s in chunk) / 15)


@api.get("/lessons/{lesson_id}/audio")
async def lesson_audio_list(lesson_id: str, user: dict = Depends(current_user)):
    if usage.remaining(user["id"]) <= 0:
        raise out_of_time()
    item = await _written(lesson_id, user)
    voice = voices.lesson(user["profile"]["lesson_voice_id"])
    return {"chunks": [{"url": f"/api/lessons/{lesson_id}/audio/{i}?voice={voice['id']}",
                        "sentence_ids": [s["id"] for s in c], "duration_ms": int(_seconds(c) * 1000)}
                       for i, c in enumerate(_chunks(item))]}


async def _chunk_file(lesson: dict, index: int, voice: dict):
    folder = config.DATA_DIR / "audio" / lesson["id"]
    path = folder / f"{voice['id']}_{index}.wav"
    async with locks.setdefault(str(path), asyncio.Lock()):
        if not path.exists():
            text = " ".join(s["text"] for s in _chunks(lesson)[index])
            audio = await providers.lesson_audio(text, voice["engine_voice"])
            folder.mkdir(parents=True, exist_ok=True)
            path.write_bytes(audio)
    return path


async def _prefetch(lesson: dict, start: int, voice: dict):
    for i in range(start, min(start + 2, len(_chunks(lesson)))):
        try:
            await _chunk_file(lesson, i, voice)
        except Exception:  # noqa: BLE001 — the real request will retry
            return


@api.get("/lessons/{lesson_id}/audio/{index}")
async def lesson_chunk(lesson_id: str, index: int, voice: str = "", user: dict = Depends(current_user)):
    item = _lesson(lesson_id, user)
    chunks = _chunks(item)
    if not 0 <= index < len(chunks):
        raise not_found()
    if usage.remaining(user["id"]) <= 0:
        raise out_of_time()
    chosen = voices.lesson(voice)
    path = await _chunk_file(item, index, chosen)
    usage.add(user["id"], _seconds(chunks[index]), once=f"{lesson_id}:{index}")
    background(_prefetch(item, index + 1, chosen))
    return FileResponse(path, media_type="audio/wav")


@api.put("/lessons/{lesson_id}/progress", status_code=204)
async def lesson_progress(lesson_id: str, request: Request, user: dict = Depends(current_user)):
    item, body = _lesson(lesson_id, user), await request.json()
    if body.get("sentence_id"):
        item["position_sentence_id"] = body["sentence_id"]
    if body.get("status") in ("not_started", "learned", "needs_revision"):
        if body["status"] == "learned" and item["status"] != "learned":
            log_activity(user["id"], "lesson", item["title"], "Lesson completed", item["document_id"], lesson_id)
        item["status"] = body["status"]
    for key in ("bookmarked_sentence_ids", "highlighted_sentence_ids"):
        if key in body:
            item[key] = list(body[key])
    db.put("lesson", lesson_id, user["id"], item, parent=item["document_id"])
    return Response(status_code=204)


# ─── typed tutor ───

def _event(name: str, data: dict) -> str:
    return f"event: {name}\ndata: {json.dumps(data)}\n\n"


@api.post("/tutor/messages")
async def tutor_message(request: Request, user: dict = Depends(current_user)):
    body = await request.json()
    doc = _document(str(body.get("document_id")), user)
    if doc["status"]["stage"] != "ready":
        raise ApiError(409, "not_ready", "This document is still being prepared.")
    item = db.get("lesson", str(body.get("lesson_id")), user["id"])
    text = str(body.get("text") or "")[:2000]
    selection = str(body.get("selection") or "")[:2000]
    kind = str(body.get("intent") or "ask")
    conv = db.get("conversation", str(body.get("conversation_id")), user["id"]) or {
        "id": db.new_id("conv"), "document_id": doc["id"], "lesson_id": item and item["id"],
        "title": (text or "Conversation")[:80], "updated_at": ingest.now(), "messages": []}
    excerpts, pages, here = study.context(user["id"], doc["id"], f"{text} {selection}", item, body.get("sentence_id"))
    if kind.startswith("summary_"):
        if kind == "summary_chapter" and item:
            excerpts, _ = study.scope_pages(user["id"], doc["id"], item["chapter_id"], None)
        else:
            excerpts, _ = study.scope_pages(user["id"], doc["id"], None, item and item["id"])
    history = [{"role": "user" if m["role"] == "student" else "assistant",
                "content": " ".join(p["text"] for p in m["parts"])} for m in conv["messages"][-6:]]
    question = "\n".join(x for x in (text, study.INTENTS.get(kind, ""),
                                     f'Selected text: "{selection}"' if selection else "") if x)
    messages = [{"role": "system", "content": f"{study.ANSWER_RULES}\n{here}\n\nMATERIAL:\n{excerpts}"},
                *history, {"role": "user", "content": question}]

    async def stream():
        parser = study.MarkParser(doc["id"], pages)
        parts: list[dict] = []
        citations: list[dict] = []

        def collect(events):
            for name, data in events:
                if name == "delta":
                    if parts and parts[-1]["source"] == data["source"]:
                        parts[-1]["text"] += data["text"]
                    else:
                        parts.append(dict(data))
                else:
                    citations.append(data)
                yield _event(name, data)
        try:
            async for piece in providers.chat_stream(messages, max_tokens=1400):
                for out in collect(parser.feed(piece)):
                    yield out
            for out in collect(parser.feed("", final=True)):
                yield out
        except Exception:  # noqa: BLE001
            log.exception("tutor stream failed")
            yield _event("error", {"code": "provider_error", "message": "The answer was cut short. Try again."})
            return
        reply_id = db.new_id("msg")
        conv["messages"] += [
            {"id": db.new_id("msg"), "role": "student", "parts": [{"source": "material", "text": text}],
             "citations": [], "not_covered": False, "created_at": ingest.now()},
            {"id": reply_id, "role": "tutor", "parts": parts, "citations": citations,
             "not_covered": parser.not_covered, "created_at": ingest.now()}]
        conv["updated_at"] = ingest.now()
        db.put("conversation", conv["id"], user["id"], conv, parent=doc["id"])
        if not kind.startswith("summary_"):
            log_activity(user["id"], "question", text[:60] or "Asked the tutor", "Asked the tutor", doc["id"],
                         item and item["id"])
        yield _event("done", {"message_id": reply_id, "conversation_id": conv["id"],
                              "not_covered": parser.not_covered})
    return StreamingResponse(stream(), media_type="text/event-stream", headers=SSE)


@api.post("/tutor/messages/{message_id}/report", status_code=204)
async def report(message_id: str, request: Request, user: dict = Depends(current_user)):
    body = await request.json()
    db.put("report", db.new_id("rep"), user["id"], {"message_id": message_id, "reason": str(body.get("reason"))[:1000],
                                                    "at": ingest.now()})
    return Response(status_code=204)


@api.get("/tutor/conversations")
async def conversations(user: dict = Depends(current_user)):
    items = sorted(db.find("conversation", user["id"]), key=lambda c: c["updated_at"], reverse=True)
    return {"items": [{k: v for k, v in c.items() if k != "messages"} for c in items], "next_cursor": None}


@api.get("/tutor/conversations/{conv_id}")
async def conversation(conv_id: str, user: dict = Depends(current_user)):
    item = db.get("conversation", conv_id, user["id"])
    if not item:
        raise not_found()
    return item


# ─── quizzes and flashcards ───

def _public_quiz(quiz: dict) -> dict:
    return {**{k: quiz[k] for k in ("id", "document_id", "title", "difficulty", "practice_test")},
            "questions": [{k: q[k] for k in ("id", "prompt", "choices", "topic")} for q in quiz["questions"]]}


@api.post("/quizzes")
async def create_quiz(request: Request, user: dict = Depends(current_user)):
    body = await request.json()
    doc = _document(str(body.get("document_id")), user)
    text, topic = study.scope_pages(user["id"], doc["id"], body.get("chapter_id"), body.get("lesson_id"))
    difficulty = body.get("difficulty") if body.get("difficulty") in ("easy", "medium", "hard") else "medium"
    questions = await study.make_quiz(text, difficulty, max(1, min(int(body.get("count") or 5), 20)))
    quiz = {"id": db.new_id("quiz"), "document_id": doc["id"], "title": f"{topic}: {doc['title']}"[:140],
            "difficulty": difficulty, "practice_test": bool(body.get("practice_test")), "questions": questions,
            "lesson_id": body.get("lesson_id"), "result": None}
    db.put("quiz", quiz["id"], user["id"], quiz, parent=doc["id"])
    return _public_quiz(quiz)


def _quiz(quiz_id: str, user: dict) -> dict:
    quiz = db.get("quiz", quiz_id, user["id"])
    if not quiz:
        raise not_found()
    return quiz


@api.get("/quizzes/{quiz_id}")
async def get_quiz(quiz_id: str, user: dict = Depends(current_user)):
    return _public_quiz(_quiz(quiz_id, user))


@api.post("/quizzes/{quiz_id}/answers")
async def answer_quiz(quiz_id: str, request: Request, user: dict = Depends(current_user)):
    quiz, body = _quiz(quiz_id, user), await request.json()
    chosen = {a["question_id"]: a["choice_index"] for a in body.get("answers", [])}
    results = [{"question_id": q["id"], "correct": chosen.get(q["id"]) == q["correct_index"],
                "correct_index": q["correct_index"], "explanation": q["explanation"],
                "citation": {"document_id": quiz["document_id"], "page": q["page"], "quote": q["explanation"]}}
               for q in quiz["questions"]]
    score = sum(r["correct"] for r in results)
    quiz["result"] = {"score": score, "total": len(results), "taken_at": ingest.now()}
    db.put("quiz", quiz_id, user["id"], quiz, parent=quiz["document_id"])
    if quiz.get("lesson_id") and (item := db.get("lesson", quiz["lesson_id"], user["id"])):
        item["status"] = "learned" if score >= 0.7 * len(results) else "needs_revision"
        db.put("lesson", item["id"], user["id"], item, parent=item["document_id"])
    log_activity(user["id"], "quiz", quiz["title"], f"Scored {score} of {len(results)}", quiz["document_id"])
    return {"results": results}


@api.post("/flashcards/generate")
async def generate_cards(request: Request, user: dict = Depends(current_user)):
    body = await request.json()
    doc = _document(str(body.get("document_id")), user)
    text, _ = study.scope_pages(user["id"], doc["id"], body.get("chapter_id"), None)
    items = []
    for c in await study.make_cards(text):
        card = {"id": db.new_id("card"), "document_id": doc["id"], "front": str(c["front"]), "back": str(c["back"]),
                "topic": str(c.get("topic") or ""), "due_at": ingest.now(), "page": c.get("page")}
        items.append(db.put("card", card["id"], user["id"], card, parent=doc["id"]))
    log_activity(user["id"], "flashcards", doc["title"], f"{len(items)} flashcards made", doc["id"])
    return {"items": items, "next_cursor": None}


@api.get("/flashcards")
async def flashcards(user: dict = Depends(current_user)):
    return {"items": sorted(db.find("card", user["id"]), key=lambda c: c["due_at"]), "next_cursor": None}


@api.post("/flashcards/{card_id}/review", status_code=204)
async def review(card_id: str, request: Request, user: dict = Depends(current_user)):
    card, body = db.get("card", card_id, user["id"]), await request.json()
    if not card:
        raise not_found()
    wait = timedelta(days=3) if body.get("grade") == "know" else timedelta(minutes=10)
    card["due_at"] = (datetime.now(timezone.utc) + wait).isoformat()
    db.put("card", card_id, user["id"], card, parent=card["document_id"])
    return Response(status_code=204)


# ─── progress, voices, plans ───

@api.get("/progress")
async def progress(user: dict = Depends(current_user)):
    lessons = db.find("lesson", user["id"])
    titles = {d["id"]: d["title"] for d in db.find("document", user["id"])}

    def topics(status: str):
        return [{"id": le["id"], "name": le["title"], "document_id": le["document_id"], "lesson_id": le["id"],
                 "document_title": titles.get(le["document_id"], "")} for le in lessons if le["status"] == status][:20]
    quizzes = sorted((q for q in db.find("quiz", user["id"]) if q["result"]),
                     key=lambda q: q["result"]["taken_at"], reverse=True)
    days = {a["at"][:10] for a in db.find("activity", user["id"])}
    day, streak = datetime.now(timezone.utc).date(), 0
    while day.isoformat() in days:
        streak, day = streak + 1, day - timedelta(days=1)
    return {"lessons_completed": sum(le["status"] == "learned" for le in lessons), "lessons_total": len(lessons),
            "tutor_seconds": usage.summary(user["id"])["used_seconds"],
            "quiz_average": sum(q["result"]["score"] / q["result"]["total"] for q in quizzes) / len(quizzes)
            if quizzes else None,
            "recent_quizzes": [{"id": q["id"], "title": q["title"], **q["result"]} for q in quizzes[:5]],
            "strong_topics": topics("learned"), "revise_topics": topics("needs_revision"), "streak_days": streak}


@api.get("/activity")
async def activity(user: dict = Depends(current_user)):
    return {"items": db.find("activity", user["id"])[:50], "next_cursor": None}


@api.get("/voices")
async def list_voices(user: dict = Depends(current_user)):
    return {"lesson": voices.ALL, "tutor": voices.ALL}  # one list: the same voices for lessons and live talk


@api.get("/voices/{voice_id}/preview")
async def preview(voice_id: str, user: dict = Depends(current_user)):
    if not voices.known(voice_id):
        raise not_found()
    voice = voices.lesson(voice_id)
    path = config.DATA_DIR / "audio" / "previews" / f"{voice_id}.wav"
    if not path.exists():
        line = f"Hi, I'm {voices.public(voice_id)['name']}. Let's work through your material together."
        audio = await providers.lesson_audio(line, voice["engine_voice"])
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(audio)
    return FileResponse(path, media_type="audio/wav")


@api.get("/plans")
async def plans():
    return {"items": [
        {"id": "free", "name": "Free", "price_cents": 0, "tutor_seconds_per_month": config.FREE_SECONDS, "extra": None},
        {"id": "student", "name": "Student", "price_cents": 999, "tutor_seconds_per_month": config.PLAN_SECONDS,
         "extra": {"seconds": 20 * 3600, "price_cents": 499}}],
        "next_cursor": None, "payments_enabled": config.PAYMENTS_ENABLED}


@api.get("/usage")
async def get_usage(user: dict = Depends(current_user)):
    return usage.summary(user["id"])


@api.post("/billing/checkout")
@api.post("/billing/portal")
async def billing(user: dict = Depends(current_user)):
    raise ApiError(409, "payments_disabled", "Payments are coming soon.")


# ─── live voice ───

@api.websocket("/voice")
async def voice_socket(ws: WebSocket, document_id: str = "", lesson_id: str = "", mode: str = "conversation",
                       watching: str = ""):
    user = user_for(ws.cookies)
    origin = ws.headers.get("origin")
    if not user or (origin and urlparse(origin).netloc != ws.headers.get("host")):
        await ws.close(code=1008)
        return
    await ws.accept()
    doc = db.get("document", document_id, user["id"])
    if not doc or doc["status"]["stage"] != "ready":
        await ws.send_text(json.dumps({"type": "error", "code": "not_found", "message": "That document is not ready."}))
        await ws.close()
        return
    if usage.remaining(user["id"]) <= 0:
        await ws.send_text(json.dumps({"type": "state", "state": "time_limit"}))
        await ws.close()
        return
    item = db.get("lesson", lesson_id or doc["current_lesson_id"] or "", user["id"])
    voice = voices.live(user["profile"]["lesson_voice_id"])["engine_voice"]
    session = Session(ws, user["id"], doc, item, mode if mode in ("oral_check", "video") else "conversation", voice,
                      on_activity=log_activity, watching=watching[:600])
    await session.run()


# ─── wake phrase ───

@api.get("/wake")
async def wake_status(user: dict = Depends(current_user)):
    return {"enrolled": db.get("wake", user["id"]) is not None}


@api.post("/wake/enroll")
async def wake_enroll(user: dict = Depends(current_user), takes: list[UploadFile] = File(...)):
    """Three recordings of "Hey Lysify": 16 kHz mono PCM16 from the browser."""
    from . import wake
    recordings = [await t.read(16000 * 2 * 6) for t in takes[:5]]
    try:
        profile = await asyncio.to_thread(wake.enroll, recordings)
    except ValueError as e:
        raise ApiError(422, "unclear", str(e))
    db.put("wake", user["id"], user["id"], profile)
    return {"enrolled": True}


@api.delete("/wake", status_code=204)
async def wake_forget(user: dict = Depends(current_user)):
    db.delete("wake", user["id"])
    return Response(status_code=204)


# ─── live class ───

@api.websocket("/class")
async def class_socket(ws: WebSocket, document_id: str = "", lesson_id: str = ""):
    user = user_for(ws.cookies)
    origin = ws.headers.get("origin")
    if not user or (origin and urlparse(origin).netloc != ws.headers.get("host")):
        await ws.close(code=1008)
        return
    await ws.accept()
    doc = db.get("document", document_id, user["id"])
    item = db.get("lesson", lesson_id, user["id"])
    if not doc or not item or item["document_id"] != doc["id"]:
        await ws.send_text(json.dumps({"type": "error", "message": "That lesson is not available."}))
        await ws.close()
        return
    if usage.remaining(user["id"]) <= 0:
        await ws.send_text(json.dumps({"type": "mode", "mode": "time_limit"}))
        await ws.close()
        return
    doc.update(current_lesson_id=item["id"], current_lesson_title=item["title"], last_opened_at=ingest.now())
    db.put("document", doc["id"], user["id"], doc)
    voice = voices.live(user["profile"]["lesson_voice_id"])["engine_voice"]
    growth.count("class", user.get("source"))
    room = Classroom(ws, user["id"], doc, item, voice, on_activity=log_activity)
    room.speed = float(user["profile"].get("playback_speed") or 1)   # the student's usual speed; changeable in class
    await room.run()


app.include_router(api)


_TYPES = {".wasm": "application/wasm", ".mjs": "text/javascript", ".onnx": "application/octet-stream"}


@app.get("/robots.txt")
async def robots():
    return PlainTextResponse(growth.robots(), headers={"Cache-Control": "public, max-age=600"})


@app.get("/sitemap.xml")
async def sitemap():
    return Response(growth.sitemap(), media_type="application/xml")


@app.get("/{path:path}")
async def spa(path: str):
    if path.startswith("api/"):
        return error(404, "not_found", "No such endpoint.")
    dist = config.DIST_DIR.resolve()
    target = (dist / path).resolve()
    if path and target.is_file() and target.is_relative_to(dist):
        if path.startswith(("models/", "ort/")):    # voice models: large, change only with a new file name
            return FileResponse(target, media_type=_TYPES.get(target.suffix),
                                headers={"Cache-Control": "public, max-age=604800"})
        return FileResponse(target, media_type=_TYPES.get(target.suffix))
    if not (dist / "index.html").exists():
        return error(503, "not_built", "Build the frontend first: npm run build")
    page, status = growth.render((dist / "index.html").read_text(encoding="utf-8"), path)
    return HTMLResponse(page, status_code=status, headers={"Cache-Control": "no-cache"})
