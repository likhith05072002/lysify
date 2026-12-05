"""Read-along: the student sees their material while the tutor teaches, with the passage
being explained highlighted.

The tutor explains in its own words rather than reading aloud, so instead of word-by-word
highlighting each spoken sentence is matched to the paragraph it is about (BM25 on content
words), preferring the page the current part of the lesson comes from.
"""
import math
import re
from collections import Counter

_STOP = set("""a an the and or but if of to in on at by for with from as is are was were be been being it its this that
these those there here then than so such not no do does did doing have has had having you your we our they their them
he she his her i me my can could will would should may might must just also very more most much many some any all
each other into over under about after before again once because while what which who whom when where why how""".split())


def _terms(text: str) -> list[str]:
    """Content words, lightly stemmed so 'caches' finds 'cache' and 'evicted' finds 'eviction'."""
    out = []
    for w in re.findall(r"[a-z0-9]+", text.lower()):
        if len(w) < 3 or w in _STOP:
            continue
        for suffix in ("ations", "ation", "ings", "ing", "ions", "ion", "ies", "ed", "es", "s"):
            if w.endswith(suffix) and len(w) - len(suffix) >= 4:
                w = w[: -len(suffix)]
                break
        out.append(w)
    return out


def _paragraphs(page: str) -> list[str]:
    """A page's paragraphs. PDF text often breaks every line, so short lines are joined
    into paragraphs of a few sentences; headings (short lines without a full stop) stay apart."""
    parts = [p.strip() for p in re.split(r"\n\s*\n", page) if p.strip()]
    if len(parts) > 1:
        return [" ".join(p.split()) for p in parts]
    out, current = [], []
    for line in (ln.strip() for ln in page.splitlines()):
        if not line:
            continue
        heading = len(line) < 70 and not re.search(r"[.!?:;,]$", line) and len(line.split()) <= 10
        if heading and current:
            out.append(" ".join(current))
            current = []
        current.append(line)
        # A line that ends a sentence closes the block (one point per line stays one block); a line
        # broken mid-sentence, as PDFs do, joins the next.
        if heading or (len(" ".join(current)) > 60 and re.search(r"[.!?]$", line)):
            out.append(" ".join(current))
            current = []
    if current:
        out.append(" ".join(current))
    return [" ".join(p.split()) for p in out]


CHUNK = 420  # characters: a paragraph longer than this is split at sentence ends, so it reads (and highlights) in steps


def _readable(para: str) -> list[str]:
    """PDF text often runs a whole page together ("... 2026 1. Purpose The Leadership ... 2. Background ...").
    Numbered sections start a new paragraph, and long ones are cut into a few sentences each."""
    parts = [p.strip() for p in re.split(r"(?<=[.:!?\d)])\s+(?=\d{1,2}\.\s+[A-Z])", para) if p.strip()]
    out = []
    for part in parts:
        if len(part) <= CHUNK:
            out.append(part)
            continue
        current = ""
        for sentence in re.split(r"(?<=[.!?])\s+(?=[A-Z0-9“\"(])", part):
            if current and len(current) + len(sentence) > CHUNK:
                out.append(current)
                current = sentence
            else:
                current = f"{current} {sentence}".strip()
        if current:
            out.append(current)
    return out


def build_blocks(pages: list[str], first_page: int, prefix: str = "b") -> list[dict]:
    """The lesson as paragraphs: [{"id", "page", "text", "heading"}]."""
    blocks = []
    for offset, page in enumerate(pages):
        for para in (piece for p in _paragraphs(page) for piece in _readable(p)):
            heading = len(para) < 70 and not re.search(r"[.!?]$", para)
            blocks.append({"id": f"{prefix}{len(blocks)}", "page": first_page + offset, "text": para, "heading": heading})
    return blocks


class Locator:
    """Which paragraph a spoken sentence is about."""

    def __init__(self, blocks: list[dict]):
        self.blocks: list[dict] = []
        self.docs: list[Counter] = []
        self.df: Counter = Counter()
        self.add(blocks)

    def add(self, blocks: list[dict]):
        for b in blocks:
            terms = Counter(_terms(b["text"]))
            self.blocks.append(b)
            self.docs.append(terms)
            self.df.update(terms.keys())

    def find(self, sentence: str, page: int | None = None, previous: str | None = None) -> str | None:
        terms = set(_terms(sentence))
        if not terms or not self.docs:
            return previous
        n = len(self.docs)
        avg = sum(sum(d.values()) for d in self.docs) / n or 1
        best, best_id, prev_score = 0.0, None, 0.0
        for b, d in zip(self.blocks, self.docs):
            if b.get("heading"):
                continue
            length, score = sum(d.values()), 0.0
            for t in terms:
                if t in d:
                    idf = math.log(1 + (n - self.df[t] + 0.5) / (self.df[t] + 0.5))
                    score += idf * d[t] * 2.2 / (d[t] + 1.2 * (0.25 + 0.75 * length / avg))
            if page is not None and abs(b["page"] - page) <= 0:
                score *= 1.3                    # the part being taught comes from this page
            if b["id"] == previous:
                prev_score = score
            if score > best:
                best, best_id = score, b["id"]
        # Sentences clearly about a paragraph scored 5.6-7.8 in tests (7-10 with the page boost); analogies
        # and small talk that merely share a word ("first time", "close") scored 1-3 (up to 4 boosted).
        # Below the bar, the highlight stays put.
        if best < 4.6:
            return previous
        if previous and best_id != previous:
            # Steady, so it can be read along: move only when another paragraph is clearly better,
            # and back to an earlier one only when it is much better (teaching mostly moves forward).
            backwards = self._order(best_id) < self._order(previous)
            if best < (2.0 if backwards else 1.4) * max(prev_score, 0.5):
                return previous
        return best_id

    def _order(self, block_id: str | None) -> int:
        return next((i for i, b in enumerate(self.blocks) if b["id"] == block_id), -1)
