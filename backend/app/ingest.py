"""Uploaded file -> pages of text -> chapters and lessons -> lesson sentences."""
import io
import re
from datetime import datetime, timezone

from . import db, providers, syllabus

PAGE_CHARS = 3000
KINDS = {"pdf": "pdf", "docx": "docx", "pptx": "pptx", "txt": "txt", "md": "md"}


class IngestError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code, self.message = code, message


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _split(text: str) -> list[str]:
    """Formats without real pages become pages of about PAGE_CHARS."""
    pages, current = [], ""
    for para in re.split(r"\n\s*\n", text):
        while len(para) > PAGE_CHARS:
            cut = para.rfind(" ", 0, PAGE_CHARS)
            cut = cut if cut > 0 else PAGE_CHARS
            pages, current, para = pages + ([current] if current else []) + [para[:cut]], "", para[cut:]
        if current and len(current) + len(para) > PAGE_CHARS:
            pages.append(current)
            current = ""
        current = f"{current}\n\n{para}".strip()
    return pages + ([current] if current else [])


def extract(data: bytes, kind: str, password: str = "") -> tuple[list[str], bool]:
    """(page texts, scanned_pages)."""
    try:
        if kind == "pdf":
            from pypdf import PdfReader
            reader = PdfReader(io.BytesIO(data))
            if reader.is_encrypted and not reader.decrypt(password or ""):
                raise IngestError("password_protected", "This PDF needs a password.")
            if len(reader.pages) > 600:
                raise IngestError("too_many_pages", "This PDF has more than 600 pages.")
            pages = [(p.extract_text() or "").strip() for p in reader.pages]
        elif kind == "docx":
            from docx import Document
            doc = Document(io.BytesIO(data))
            parts = [p.text for p in doc.paragraphs]
            parts += [" | ".join(c.text for c in row.cells) for t in doc.tables for row in t.rows]
            pages = _split("\n\n".join(p for p in parts if p.strip()))
        elif kind == "pptx":
            from pptx import Presentation
            pages = ["\n".join(s.text_frame.text for s in slide.shapes if s.has_text_frame).strip()
                     for slide in Presentation(io.BytesIO(data)).slides]
        else:
            pages = _split(data.decode("utf-8", errors="replace"))
    except IngestError:
        raise
    except Exception as e:  # noqa: BLE001 — any parser failure is one message to the student
        raise IngestError("processing_failed", "We could not read this file. It may be damaged.") from e
    empty = sum(len(p) < 40 for p in pages)
    if sum(len(p) for p in pages) < 200:
        raise IngestError("processing_failed",
                          "No readable text was found. Scanned pages are not supported yet.")
    return pages, kind == "pdf" and empty > len(pages) * 0.2


def _fallback_outline(pages: list[str]) -> list[dict]:
    lessons = [{"title": f"Pages {i + 1}-{min(i + 4, len(pages))}", "start_page": i + 1,
                "end_page": min(i + 4, len(pages))} for i in range(0, len(pages), 4)]
    return [{"title": "Your material", "lessons": lessons}]


_FURNITURE = re.compile(r"^(skip to (main )?content|read more( · optional)?|saved|saving|try again|back|dashboard|"
                        r"sign (in|out)|log (in|out)|menu|collapse|expand|continue:.*|©.*|copyright ©.*)$", re.I)


def clean_web_text(text: str) -> str:
    """A page pasted from a website brings its menus, buttons and footers. Drop the obvious ones, and
    keep only the first copy of short lines that keep coming back (sidebars and headers)."""
    lines = [ln.rstrip() for ln in text.replace("\r\n", "\n").replace("\r", "\n").split("\n")]
    counts: dict[str, int] = {}
    for ln in lines:
        counts[ln.strip()] = counts.get(ln.strip(), 0) + 1
    seen, out = set(), []
    for ln in lines:
        key = ln.strip()
        if _FURNITURE.match(key) or (key and len(key) < 60 and counts[key] >= 3 and key in seen):
            continue
        seen.add(key)
        out.append(ln)
    cleaned = re.sub(r"\n{3,}", "\n\n", "\n".join(out)).strip()
    return cleaned or text.strip()


async def plan(title: str, pages: list[str]) -> tuple[list[dict], str]:
    per_page = max(80, min(600, 90_000 // len(pages)))
    digest = "\n".join(f"[page {i + 1}] {' '.join(p.split())[:per_page]}" for i, p in enumerate(pages))
    prompt = (
        "Build a study plan for this document. Group its pages into chapters and short lessons "
        "(each lesson covers 1-6 consecutive pages, in order, with no gaps in the teaching content; "
        "skip covers, indexes and reference lists). Use the document's own headings where possible. "
        "Ignore website menus, buttons and footers. Also give course_title: what this material is about, in 2 to "
        "7 words, from its main heading or subject (never a menu item or button). "
        'Reply as JSON: {"course_title":str,"chapters":[{"title":str,"lessons":[{"title":str,"start_page":int,"end_page":int}]}]}')
    result = await providers.chat_json(
        [{"role": "system", "content": prompt},
         {"role": "user", "content": f"Document: {title}\nPages: {len(pages)}\n\n{digest}"}], max_tokens=8000)
    chapters = []
    for ch in result.get("chapters") or []:
        lessons = []
        for le in ch.get("lessons") or []:
            try:
                start = max(1, min(int(le["start_page"]), len(pages)))
                end = max(start, min(int(le["end_page"]), len(pages), start + 7))
                lessons.append({"title": str(le["title"])[:120], "start_page": start, "end_page": end})
            except (KeyError, TypeError, ValueError):
                continue
        if lessons:
            chapters.append({"title": str(ch.get("title") or "Chapter")[:120], "lessons": lessons})
    return chapters or _fallback_outline(pages), str(result.get("course_title") or "").strip()[:80]


async def process(user_id: str, doc_id: str, data: bytes, kind: str, password: str = "") -> None:
    """Runs in the background; the document's status records progress."""
    def update(stage: str, percent: int, error: dict | None = None, scanned: bool | None = None):
        doc = db.get("document", doc_id, user_id)
        if doc is None:                       # deleted while processing
            raise IngestError("processing_failed", "deleted")
        doc["status"].update(stage=stage, percent=percent, error=error)
        if scanned is not None:
            doc["status"]["scanned_pages"] = scanned
        db.put("document", doc_id, user_id, doc)
        return doc

    try:
        doc = update("reading", 15)
        import asyncio
        if doc.get("from_plan"):                  # a study plan or topics: the pages are written, not read
            name, pages, chapters, sources = await syllabus.build(
                data.decode("utf-8", errors="replace"), doc.get("brief") or "", update)
            if not pages:
                raise IngestError("processing_failed", "I couldn't find topics to teach in that. List what you want to learn.")
            db.put("pages", doc_id, user_id, {"pages": pages}, parent=doc_id)
            doc = update("lesson_plan", 96)
            doc.update(pages=len(pages), sources=sources)
            db.put("document", doc_id, user_id, doc)
        else:
            pages, scanned = await asyncio.to_thread(extract, data, kind, password)
            db.put("pages", doc_id, user_id, {"pages": pages}, parent=doc_id)
            doc = update("chapters", 45, scanned=scanned)
            doc["pages"] = len(pages)
            db.put("document", doc_id, user_id, doc)
            chapters, name = await plan(doc["title"], pages)
            update("lesson_plan", 80)
        outline = []
        for ch in chapters:
            lessons = []
            for le in ch["lessons"]:
                lesson_id = db.new_id("les")
                chars = sum(len(pages[i]) for i in range(le["start_page"] - 1, le["end_page"]))
                minutes = max(3, min(20, round(chars / 1400)))
                db.put("lesson", lesson_id, user_id, {
                    "id": lesson_id, "document_id": doc_id, "chapter_id": f"ch{len(outline) + 1}",
                    "chapter_title": ch["title"], "title": le["title"], "minutes": minutes,
                    "status": "not_started", "start_page": le["start_page"], "end_page": le["end_page"],
                    "sentences": [], "position_sentence_id": None,
                    "bookmarked_sentence_ids": [], "highlighted_sentence_ids": []}, parent=doc_id)
                lessons.append(lesson_id)
            outline.append({"id": f"ch{len(outline) + 1}", "title": ch["title"], "lesson_ids": lessons})
        doc = update("ready", 100)
        if name and doc.get("auto_title"):           # pasted or photographed: no file name to go by
            doc["title"] = name
        doc["chapters"] = outline
        first = db.get("lesson", outline[0]["lesson_ids"][0])
        doc.update(current_lesson_id=first["id"], current_lesson_title=first["title"])
        db.put("document", doc_id, user_id, doc)
    except IngestError as e:
        if e.message != "deleted":
            update("failed", 35, {"code": e.code, "message": e.message})
    except Exception:  # noqa: BLE001
        import logging
        logging.getLogger("lysify").exception("processing failed for %s", doc_id)
        update("failed", 60, {"code": "processing_failed", "message": "Something went wrong. Try again."})


def page_text(pages: list[str], start: int, end: int, limit: int = 24_000) -> str:
    return "\n\n".join(f"[page {i}]\n{pages[i - 1]}" for i in range(start, end + 1))[:limit]


async def write_lesson(user_id: str, lesson: dict) -> dict:
    """The tutor's spoken lesson, written on first open and kept."""
    pages = db.get("pages", lesson["document_id"], user_id)["pages"]
    prompt = (
        "You are a patient tutor. Teach the pages below as a spoken lesson to one student. Explain, do not "
        "just read out: plain words, short sentences, an example where it helps, and one or two questions to "
        "make the student think. Teach only what the pages say; do not invent facts. 25-70 sentences. "
        'Reply as JSON: {"sentences":[{"text":str,"page":int,"paragraph":int,"kind":"text"|"heading"|"equation",'
        '"latex":str}]}. "text" is exactly what is spoken aloud (say equations in words); "latex" only for '
        'equations; "page" is the source page number; "paragraph" groups sentences.')
    result = await providers.chat_json(
        [{"role": "system", "content": prompt},
         {"role": "user", "content": f"Lesson: {lesson['title']}\n\n"
          + page_text(pages, lesson["start_page"], lesson["end_page"])}], max_tokens=7000)
    sentences = []
    for s in result.get("sentences") or []:
        text = str(s.get("text") or "").strip()
        if not text:
            continue
        item = {"id": f"{lesson['id']}_s{len(sentences)}", "text": text[:600],
                "page": int(s.get("page") or lesson["start_page"]),
                "paragraph": int(s.get("paragraph") or 0),
                "kind": s.get("kind") if s.get("kind") in ("text", "heading", "equation") else "text"}
        if item["kind"] == "equation" and s.get("latex"):
            item["latex"] = str(s["latex"])
        sentences.append(item)
    if not sentences:
        raise providers.ProviderError("The lesson could not be written. Try again.")
    lesson = db.get("lesson", lesson["id"], user_id)
    lesson["sentences"] = sentences
    db.put("lesson", lesson["id"], user_id, lesson, parent=lesson["document_id"])
    return lesson
