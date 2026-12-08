"""Real pictures for the recap, from Wikimedia Commons: openly licensed photos and diagrams, free to search, no key.

The model only says what it wants a picture of. This code searches, lets the model pick the best match from the
titles and descriptions, downloads the picture to our own disk (links to other sites break), and keeps the credit
line the licences ask for. Only Wikimedia's own image host is ever fetched, only JPEG or PNG is accepted (a
vector file is delivered by Wikimedia as a PNG), and a size cap applies. Nothing found means no picture: the scene
then falls back to a plain one.
"""
import html
import logging
import re

import httpx

from . import providers

log = logging.getLogger("lysify.images")

API = "https://commons.wikimedia.org/w/api.php"
HOST = "https://upload.wikimedia.org/"
HEADERS = {"User-Agent": "LysifyStudyApp/1.0 (https://lysify.online; educational study app) python-httpx"}
MAX_BYTES = 6 * 1024 * 1024
MIN_WIDTH = 500


def _text(value: object, limit: int) -> str:
    plain = re.sub(r"<[^>]*>", "", html.unescape(str(value or "")))
    return re.sub(r"\s+", " ", plain).strip()[:limit]


def _kind(data: bytes) -> str | None:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    return None


async def _candidates(web: httpx.AsyncClient, query: str) -> list[dict]:
    r = await web.get(API, params={
        "action": "query", "format": "json", "generator": "search", "gsrnamespace": 6, "gsrlimit": 8,
        "gsrsearch": query, "prop": "imageinfo", "iiprop": "url|mime|size|extmetadata", "iiurlwidth": 1100})
    if r.status_code != 200:
        return []
    found = []
    for page in (r.json().get("query") or {}).get("pages", {}).values():
        info = (page.get("imageinfo") or [{}])[0]
        thumb = str(info.get("thumburl") or "")
        if not thumb.startswith(HOST) or int(info.get("thumbwidth") or 0) < MIN_WIDTH:
            continue
        meta = info.get("extmetadata") or {}
        found.append({
            "title": _text(page.get("title", "").removeprefix("File:"), 120),
            "about": _text((meta.get("ImageDescription") or {}).get("value"), 220),
            "author": _text((meta.get("Artist") or {}).get("value"), 60) or "Wikimedia Commons",
            "license": _text((meta.get("LicenseShortName") or {}).get("value"), 30),
            "page": str(info.get("descriptionurl") or ""),
            "url": thumb, "index": page.get("index", 99)})
    found.sort(key=lambda c: c["index"])      # the search's own ranking
    return found


async def _choose(candidates: list[dict], want: str) -> dict | None:
    """The model picks the picture that best shows `want`, or none of them."""
    if len(candidates) == 1:
        return candidates[0]
    listing = "\n".join(f"{i}: {c['title']} | {c['about']}" for i, c in enumerate(candidates))
    try:
        reply = await providers.chat_json([{"role": "user", "content":
            f"A recap video needs ONE picture that shows: {want}\nCandidates (number: file title | description):\n"
            f"{listing}\nPick the one that most clearly and directly shows it (a clear labelled diagram or a clean "
            'photo is best; avoid maps, logos, screenshots, people who are not the subject). If none fits well, pick '
            'none. Reply as JSON: {"pick": 0} or {"pick": null}'}], max_tokens=60)
        pick = reply.get("pick")
        return candidates[pick] if isinstance(pick, int) and 0 <= pick < len(candidates) else None
    except Exception as error:  # noqa: BLE001
        log.info("picture choice failed: %s", error)
        return candidates[0]


async def find(query: str, want: str) -> dict | None:
    """{"bytes", "mime", "credit", "page"} for the best picture of `query`, or None. A long phrase often matches
    nothing on Commons, so shorter versions of it are tried too."""
    words = _text(query, 100).replace(",", " ").split()
    tries = [" ".join(words[:n]) for n in (len(words), 4, 3, 2) if 0 < n <= len(words)]
    seen: set[str] = set()
    try:
        async with httpx.AsyncClient(headers=HEADERS, timeout=httpx.Timeout(20, connect=8), follow_redirects=False) as web:
            for attempt in tries:
                if attempt in seen:
                    continue
                seen.add(attempt)
                candidates = await _candidates(web, attempt)
                best = await _choose(candidates, want) if candidates else None
                if not best:
                    continue
                r = await web.get(best["url"])
                mime = _kind(r.content) if r.status_code == 200 and len(r.content) <= MAX_BYTES else None
                if mime:
                    credit = f"{best['title']} · {best['author']}" + (f" · {best['license']}" if best["license"] else "")
                    return {"bytes": r.content, "mime": mime, "credit": credit[:200], "page": best["page"]}
    except Exception as error:  # noqa: BLE001
        log.info("no picture for %r: %s", query, error)
    return None
