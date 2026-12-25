"""Letting people in and learning what works: guest limits, shared videos, anonymous counts, pages that search
engines and link previews can read, and a small command line for the person running the site.

    python -m app.growth report [days]                        the funnel, by day and by where people came from
    python -m app.growth messages                             what people sent through the contact page
    python -m app.growth make MINUTES plan.txt                make an example video from topics or notes, as a draft
    python -m app.growth read SHARE                           everything it says and shows: read it before publishing
    python -m app.growth feature SHARE SLUG "Summary"         publish it: listed on the site and for search engines
    python -m app.growth list | hide SLUG
"""
import asyncio
import html
import json
import re
import secrets
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

from . import config, db, recap

PUBLIC = ("This video is for the public. The viewer has no notes or document, so never mention them, and never call it a "
          "recap. Open with the question it answers. Numbers in an example are invented: say so out loud (\"let's say\", "
          "\"for example\"), and never call them real or measured. Never state a statistic or a study's result as fact.")
NOTES = 1500                          # a longer file holds the facts to teach; a shorter one only lists topics
HOUSE = "usr_lysify"                  # owns the example videos made from the command line
SITE = "https://lysify.online"
TITLE = "Lysify: an AI tutor you can interrupt"
SUMMARY = ("Upload your notes or list what you want to learn. Lysify teaches it out loud, stops the moment you speak, "
           "and has you explain it back.")


# ─── counts: totals per day, never who ───

PUBLIC_EVENTS = {"visit", "share_view", "share_cta"}         # the only ones a browser may report


def _table():
    conn = db._db()
    conn.execute("CREATE TABLE IF NOT EXISTS counts (day TEXT, name TEXT, source TEXT, n INTEGER,"
                 " PRIMARY KEY (day, name, source))")
    return conn


def clean_source(value) -> str:
    return re.sub(r"[^a-z0-9_.-]", "", str(value or "").lower())[:40] or "direct"


def count(name: str, source: str = "") -> None:
    with db._lock:
        conn = _table()
        conn.execute("INSERT INTO counts VALUES (?,?,?,1) ON CONFLICT(day,name,source) DO UPDATE SET n=n+1",
                     (f"{datetime.now(timezone.utc):%Y-%m-%d}", name, clean_source(source)))
        conn.commit()


def seen(user: dict) -> None:
    """Once a day per person: were they here, and had they been here on an earlier day?"""
    today = f"{datetime.now(timezone.utc):%Y-%m-%d}"
    if user.get("last_day") == today:
        return
    count("active", user.get("source"))
    if user.get("last_day"):
        count("returned", user.get("source"))
    user["last_day"] = today
    db.put("user", user["id"], user["id"], user)


def expired_guests() -> list[dict]:
    limit = f"{datetime.now(timezone.utc) - timedelta(days=config.GUEST_DAYS):%Y-%m-%d}"
    return [u for u in db.find("user") if u.get("guest") and u.get("last_day", "") < limit]


# ─── limits: what one visitor, one account and one day may cost ───

_hits: dict[str, list[float]] = {}


def too_often(key: str, limit: int, window_s: float) -> bool:
    """Counts this call. In memory: the app is one process, and a restart forgiving people is fine."""
    now = time.monotonic()
    if len(_hits) > 20_000:
        _hits.clear()
    recent = [t for t in _hits.get(key, []) if now - t < window_s]
    if len(recent) >= limit:
        _hits[key] = recent
        return True
    _hits[key] = [*recent, now]
    return False


def guests_today() -> int:
    with db._lock:
        row = _table().execute("SELECT SUM(n) FROM counts WHERE day=? AND name='guest'",
                               (f"{datetime.now(timezone.utc):%Y-%m-%d}",)).fetchone()
    return int(row[0] or 0)


def spend_video(user: dict, minutes: float) -> bool:
    """Take `minutes` from today's video allowance; False if there is not enough left."""
    key = f"{user['id']}:video:{datetime.now(timezone.utc):%Y-%m-%d}"
    row = db.get("usage", key) or {"minutes": 0.0}
    allowed = config.GUEST_VIDEO_MINUTES if user.get("guest") else config.VIDEO_MINUTES
    if row["minutes"] + minutes > allowed + 0.01:
        return False
    row["minutes"] += minutes
    db.put("usage", key, user["id"], row)
    return True


# ─── shared videos ───

def share(user_id: str, doc_id: str, part: int | None) -> dict:
    """The public link for one video. Asking twice gives the same link."""
    for item in db.find("share", user_id, parent=doc_id):
        if item["part"] == part:
            return item
    item = {"id": secrets.token_urlsafe(9), "doc_id": doc_id, "part": part, "user_id": user_id, "slug": None,
            "summary": "", "created_at": datetime.now(timezone.utc).isoformat()}
    return db.put("share", item["id"], user_id, item, parent=doc_id)


def featured() -> list[dict]:
    """The example videos we made ourselves. Only these are listed or offered to search engines."""
    return sorted((s for s in db.find("share", HOUSE) if s.get("slug")), key=lambda s: s.get("order", 0))


def find_share(name: str) -> dict | None:
    return db.get("share", name) or next((s for s in featured() if s["slug"] == name), None)


def shared_video(item: dict) -> dict | None:
    video = db.get("recap", recap.part_key(item["doc_id"], item["part"]))
    if not video or video["status"] != "ready":
        return None
    shown = recap.public(video)
    return {"title": shown["title"], "scenes": shown["scenes"], "summary": item["summary"], "listed": bool(item["slug"]),
            "seconds": round(sum(s["seconds"] for s in shown["scenes"]))}


def listing() -> list[dict]:
    out = []
    for item in featured():
        video = shared_video(item)
        if video:
            out.append({"slug": item["slug"], "title": video["title"], "summary": item["summary"], "seconds": video["seconds"]})
    return out


# ─── pages for readers without JavaScript: search engines and link previews ───

def _head(page: str, title: str, summary: str, path: str, index: bool, body: str = "", video: dict | None = None) -> str:
    t, s = html.escape(title, quote=True), html.escape(summary, quote=True)
    url = SITE + path
    tags = [f'<link rel="canonical" href="{html.escape(url, quote=True)}" />',
            f'<meta property="og:title" content="{t}" />', f'<meta property="og:description" content="{s}" />',
            f'<meta property="og:url" content="{html.escape(url, quote=True)}" />',
            f'<meta property="og:type" content="website" />', '<meta property="og:site_name" content="Lysify" />',
            f'<meta property="og:image" content="{SITE}/og.png" />', '<meta name="twitter:card" content="summary_large_image" />']
    if not index:
        tags.append('<meta name="robots" content="noindex" />')
    page = re.sub(r"<title>.*?</title>", lambda _: f"<title>{t}</title>", page, count=1, flags=re.S)
    page = re.sub(r'<meta name="description"[^>]*>', lambda _: f'<meta name="description" content="{s}" />', page, count=1)
    page = page.replace("</head>", "\n    ".join(tags) + "\n  </head>", 1)
    return page.replace('<div id="root"></div>', f'<div id="root">{body}</div>', 1) if body else page


def _links(besides: str | None = None) -> str:
    return "<ul>" + "".join(f'<li><a href="/watch/{v["slug"]}">{html.escape(v["title"])}</a></li>'
                            for v in listing() if v["slug"] != besides) + "</ul>"


def render(page: str, path: str) -> tuple[str, int]:
    """index.html for this address, with its own title, summary and (for videos) its transcript. The app then draws
    over it with the same content."""
    path = "/" + path.strip("/")
    if path.startswith("/watch/"):
        item = find_share(path.removeprefix("/watch/"))
        video = item and shared_video(item)
        if not video:
            return _head(page, "Video not found · Lysify", SUMMARY, path, False), 404
        words = " ".join(s["narration"] for s in video["scenes"])
        summary = video["summary"] or (words[:150].rsplit(" ", 1)[0] + "…")
        body = (f"<main><h1>{html.escape(video['title'])}</h1><p>{html.escape(summary)}</p>"
                + "".join(f"<p>{html.escape(s['narration'])}</p>" for s in video["scenes"])
                + '<p><a href="/">Learn your own material with Lysify</a></p>' + _links(item["slug"]) + "</main>")
        shown = f"/watch/{item['slug']}" if item["slug"] else path
        return _head(page, f"{video['title']} · Lysify", summary, shown, bool(item["slug"]), body), 200
    if path == "/":
        body = f"<main><h1>{html.escape(TITLE)}</h1><p>{html.escape(SUMMARY)}</p>{_links()}</main>"
        return _head(page, TITLE, SUMMARY, "/", True, body), 200
    if path in ("/privacy", "/terms", "/contact", "/signin"):
        return _head(page, f"{path[1:].replace('signin', 'start learning').capitalize()} · Lysify", SUMMARY, path, path != "/signin"), 200
    return _head(page, TITLE, SUMMARY, path, False), 200


def robots() -> str:
    """Lesson pages load their words from /api/shared, and the home page its prices from /api/plans, so a search
    engine has to be let in there: while they were shut, it saw "Cannot reach Lysify" instead."""
    return f"User-agent: *\nAllow: /api/shared\nAllow: /api/plans\nDisallow: /api/\nDisallow: /app\nSitemap: {SITE}/sitemap.xml\n"


def sitemap() -> str:
    paths = ["/", *(f"/watch/{v['slug']}" for v in listing()), "/privacy", "/terms", "/contact"]
    urls = "".join(f"<url><loc>{SITE}{html.escape(p)}</loc></url>" for p in paths)
    return f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>'


# ─── command line ───

STEPS = ["visit", "guest", "signup", "course", "class", "video", "share", "share_view", "share_cta", "active", "returned"]


def report(days: int) -> str:
    since = f"{datetime.now(timezone.utc) - timedelta(days=days - 1):%Y-%m-%d}"
    with db._lock:
        rows = _table().execute("SELECT day, source, name, n FROM counts WHERE day>=?", (since,)).fetchall()
    out = [f"Since {since}"]
    for column, label in ((0, "day"), (1, "source")):
        table: dict[str, dict[str, int]] = {}
        for row in rows:
            cell = table.setdefault(row[column], {})
            cell[row[2]] = cell.get(row[2], 0) + row[3]
        out.append(f"\n{label:<18}" + "".join(f"{s:>11}" for s in STEPS))
        out += [f"{k:<18}" + "".join(f"{table[k].get(s, 0):>11}" for s in STEPS) for k in sorted(table)]
    return "\n".join(out)


async def make_example(minutes: float, topics: str) -> None:
    """A draft: it has a link, but nothing lists it until someone has read it and run `feature`."""
    from . import ingest, providers, voices
    doc_id = db.new_id("doc")
    db.put("document", doc_id, HOUSE, {
        "id": doc_id, "user_id": HOUSE, "title": topics.splitlines()[0][:150], "kind": "text", "pages": 0, "chapters": [],
        "size_bytes": len(topics), "folder": None, "favorite": False, "created_at": ingest.now(), "last_opened_at": None,
        "progress": 0, "current_lesson_id": None, "current_lesson_title": None, "notice": None, "auto_title": True,
        "from_plan": len(topics) < NOTES, "brief": "", "goal": None, "level": None,
        "status": {"stage": "uploading", "percent": 5, "error": None, "scanned_pages": False}})
    await ingest.process(HOUSE, doc_id, topics.encode(), "text")
    doc = db.get("document", doc_id)
    if doc["status"]["stage"] != "ready":
        sys.exit(f"Not made: {doc['status']['error']}")
    lessons = [db.get("lesson", i)["title"] for ch in doc["chapters"] for i in ch["lesson_ids"]]
    await recap.make(HOUSE, doc_id, db.get("pages", doc_id)["pages"], PUBLIC, voices.lesson(None)["engine_voice"],
                     target_s=minutes * 60, topics=lessons, extra=False)
    await providers.close()
    item = share(HOUSE, doc_id, None)
    if not shared_video(item):
        sys.exit("The video could not be made.")
    print(words(item))


def words(item: dict) -> str:
    """All that a video says and shows, for checking it."""
    video = shared_video(item)
    out = [f"{SITE}/watch/{item['id']}  {video['title']}  {video['seconds']} s"]
    for s in video["scenes"]:
        out.append(f"\n[{s['index']} {s['block']}] {s['narration']}\n    {json.dumps(s['data'], ensure_ascii=False)}")
    return "\n".join(out)


def _feature(item: dict, slug: str, summary: str) -> None:
    if not re.fullmatch(r"[a-z0-9-]{3,80}", slug) or any(s["slug"] == slug and s["id"] != item["id"] for s in featured()):
        sys.exit("The slug must be new, and only a-z, 0-9 and dashes.")
    db.put("share", item["id"], item["user_id"], {**item, "slug": slug, "summary": summary[:200], "order": time.time()},
           parent=item["doc_id"])


def main(args: list[str]) -> None:
    command = args[0] if args else "report"
    if command == "report":
        print(report(int(args[1]) if len(args) > 1 else 7))
    elif command == "messages":
        for m in db.find("message"):
            print(json.dumps(m, ensure_ascii=False))
    elif command == "make" and len(args) == 3:
        asyncio.run(make_example(float(args[1]), Path(args[2]).read_text(encoding="utf-8")))
    elif command == "list":
        for item in featured():
            print(item["id"], item["slug"], item["summary"], sep=" | ")
    elif command in ("feature", "hide", "read"):
        item = find_share(args[1]) if len(args) > 1 else None
        if not item or item["user_id"] != HOUSE:       # a student's video is never listed for them
            sys.exit("No example video by that name.")
        if command == "read":
            print(words(item))
        elif command == "feature":
            _feature(item, args[2], args[3])
        else:
            db.put("share", item["id"], item["user_id"], {**item, "slug": None}, parent=item["doc_id"])
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
