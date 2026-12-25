"""The recap: an animated, narrated explainer made from the student's material while they study.

Three steps, each as parallel as it can be:
  1. plan   - one model call reads the material and writes a scene list (which block, what is said).
  2. design - one call per scene fills that block's fields (all scenes at once).
  3. speak  - the narration for each scene is spoken (all scenes at once).
A scene is shown as soon as its own audio is ready. The browser plays it with the Remotion Player,
so nothing is rendered to a video file. The model never writes code: it picks from a catalogue of
animated blocks and fills in their fields. For an idea no block fits, it may draw a plain SVG picture,
which is cleaned of anything that could run before it is stored.
"""
import asyncio
import io
import logging
import math
import re
import wave
import xml.etree.ElementTree as ET

from . import config, db, images, providers

log = logging.getLogger("lysify.recap")

VERSION = 11                 # change when the catalogue or prompts change, so old recaps are made again
MATERIAL_CHARS = 40_000
MAX_SCENES = 40
ITEMS = ("document", "chunks", "vectors", "records", "image", "signal", "answer")
THINK_S = 5.0               # quiet time after a recall question
TALK_AT_ONCE = 4            # speech requests in flight together

# What each block is for and what it needs. The planner reads `use`; the designer reads `fields`.
CATALOGUE: dict[str, dict] = {
    "title": {"use": "the opening scene: what this whole recap is about",
              "fields": '{"title": "short", "subtitle": "one line"}'},
    "bullets": {"use": "3 to 5 parallel points that have no order (features, reasons, kinds of something)",
                "fields": '{"title": "", "items": [{"head": "2-4 words", "text": "one short line"}]}'},
    "definition": {"use": "one important term: what it means, with a concrete example",
                   "fields": '{"term": "", "meaning": "one sentence", "example": "one concrete example"}'},
    "flow": {"use": "a process or procedure: things that happen in order, step 1 then 2 then 3",
             "fields": '{"title": "", "steps": [{"label": "2-4 words", "detail": "under 12 words"}]}  (3 to 6 steps)'},
    "cycle": {"use": "something that repeats in a loop (a cycle, a feedback loop)",
              "fields": '{"title": "", "steps": [{"label": "2-4 words"}]}  (3 to 6 steps)'},
    "timeline": {"use": "events or stages along time (history, phases, development)",
                 "fields": '{"title": "", "events": [{"when": "year or stage", "label": "under 10 words"}]}  (3 to 6)'},
    "compare": {"use": "two things side by side, to show how they differ",
                "fields": '{"title": "", "left": {"name": "1-4 words", "points": ["under 14 words"]}, "right": {"name": "1-4 words", "points": ["under 14 words"]}}  (2 to 4 points each)'},
    "equation": {"use": "a real formula, or a calculation worked line by line (maths, physics, chemistry, finance). Not for ideas that are only words",
                 "fields": '{"title": "", "steps": [{"latex": "short, simple LaTeX with no $ signs and under 60 characters", "note": "what this line does"}]}  (2 to 5 lines)'},
    "chart": {"use": "numbers that are best seen as bars or a trend line",
              "fields": '{"title": "", "kind": "bar" or "line", "unit": "", "points": [{"label": "", "value": number}]}  (3 to 8 points; only numbers that are in the material)'},
    "hierarchy": {"use": "a classification or a thing made of parts (a tree: one top, several branches)",
                  "fields": '{"title": "", "root": "", "children": [{"label": "", "children": ["leaf"]}]}  (2 to 4 branches, 0 to 3 leaves each)'},
    "conceptmap": {"use": "one central idea with the several things connected to it",
                   "fields": '{"center": "", "nodes": [{"label": "1-3 words", "note": "under 8 words"}]}  (3 to 6 nodes)'},
    "beforeafter": {"use": "a change: how things were, and how they are after",
                    "fields": '{"title": "", "before": {"label": "", "text": ""}, "after": {"label": "", "text": ""}}'},
    "analogy": {"use": "explaining something hard by matching it to something familiar, part by part",
                "fields": '{"title": "", "left_name": "the familiar thing", "right_name": "the new idea", "pairs": [{"a": "part of the familiar thing, 1-6 words", "b": "its match in the new idea, 1-6 words"}]}  (2 to 4 pairs)'},
    "stat": {"use": "one striking number that is worth remembering",
             "fields": '{"value": number, "prefix": "", "suffix": "", "caption": "what the number means"}'},
    "recall": {"use": "a question for the student to answer in their head before the answer appears (use 2 or 3 per recap, spread out)",
               "fields": '{"question": "", "answer": "one short sentence, 25 words at most"}'},
    "takeaways": {"use": "the closing scene: the 3 to 5 things to remember",
                  "fields": '{"title": "", "items": ["short sentence"]}'},
    "pipeline": {"use": "a data or material pipeline where things flow in, are changed stage by stage, and come out "
                        "(document ingestion, ETL, a RAG pipeline, manufacturing, digestion, water treatment). The "
                        "viewer sees items flow through, then each stage opens up to show what happens inside it",
                 "fields": '{"title": "", "source": {"label": "what goes in, e.g. Thousands of PDFs", "item": "document"}, '
                           '"stages": [{"label": "2-3 words", "detail": "one sentence: what this stage does", "item": "what '
                           'leaves this stage", "inside": [{"label": "2-4 words", "detail": "10-16 words: what happens in this '
                           'step"}], "tools": ["a tool, library or method named in the material"]}], '
                           '"output": {"label": "what comes out", "item": "chunks"}}  (3 to 5 stages; 2 to 4 inside steps '
                           'each; up to 3 tools each; every item is one of: document, chunks, vectors, records, image, '
                           'signal, answer)'},
    "layers": {"use": "a system built in layers or tiers, with a controller or orchestrator coordinating the parts "
                      "(an architecture, a software stack, an organisation, a body system). The viewer sees the layers "
                      "build up, then messages travel between them",
               "fields": '{"title": "", "layers": [{"name": "2-3 words", "role": "one sentence: what this layer does", '
                         '"parts": ["component"]}], "flows": [{"from": 0, "to": 2, "label": "2-4 words"}]}  (3 to 5 layers '
                         'listed top to bottom, 2 to 4 parts each; 2 to 5 flows, where from and to are layer numbers '
                         'counted from 0, and the label says what travels)'},
    "cards": {"use": "the main points of a topic when each needs a short explanation of what it IS: a term with its meaning "
                     "(prefer this over bullets for a list of ideas, parts or concepts)",
              "fields": '{"title": "", "cards": [{"term": "1-4 words", "meaning": "what it is, one clear clause of 12-24 '
                        'words", "example": "optional: a tiny example or why it matters, under 14 words"}]}  (3 to 6 cards)'},
    "statement": {"use": "ONE big rule, claim or turning point that deserves to be shown as bold animated typography on a dark "
                         "screen, for emphasis",
                  "fields": '{"statement": "the one sentence, under 16 words", "emphasis": ["1 to 3 key words copied exactly '
                            'from the statement"], "caption": "one line on why it matters, under 20 words"}'},
    "code": {"use": "program code, a command, a query or a config that the students must understand, with the important "
                    "lines lit up one step at a time",
             "fields": '{"title": "", "language": "python", "code": "3 to 14 lines of correct code, lines separated by \\n", '
                       '"steps": [{"lines": [1, 2], "note": "what these lines do, under 18 words"}]}  (2 to 4 steps; lines '
                       'are numbered from 1)'},
    "table": {"use": "a comparison of several items across several attributes (types, options, formulas, drugs, tools)",
              "fields": '{"title": "", "columns": ["2 to 4 short headers"], "rows": [{"label": "item", "cells": ["short text '
                        'for each column"]}], "highlight": 0}  (2 to 5 rows; highlight is the row number, from 0, that '
                        'matters most, or -1)'},
    "steps": {"use": "a worked example, a calculation or a procedure solved line by line, each step building on the last",
              "fields": '{"title": "", "problem": "the problem or goal in one line", "steps": [{"line": "the working for '
                        'this step in plain text, e.g. 3x + 2 = 11", "why": "why we do it, under 16 words"}], "result": '
                        '"the final answer or outcome"}  (3 to 6 steps; plain text, no LaTeX)'},
    "venn": {"use": "what two or three ideas share and what is special to each",
             "fields": '{"title": "", "sets": [{"name": "1-3 words", "only": ["1 to 3 short items special to it"]}], '
                       '"shared": ["1 to 3 short items they all share"]}  (2 or 3 sets)'},
    "sketch": {"use": "a hand-drawn whiteboard diagram: a few labelled things drawn one after another and joined by arrows, "
                      "as a teacher would sketch while explaining (an architecture, a relationship, a small system)",
               "fields": '{"title": "", "nodes": [{"label": "1-3 words", "note": "under 12 words", "shape": "box"}], '
                         '"links": [{"from": 0, "to": 1, "label": "1-3 words"}]}  (3 to 6 nodes, shape is box, circle or '
                         'cylinder; links use node numbers from 0)'},
    "image": {"use": "a REAL picture (photo or labelled diagram from Wikimedia Commons) of something physical that words "
                     "cannot show well: an organ, a machine, a place, a specimen, a chart style, a device",
              "fields": '{"title": "", "query": "2-4 plain words to search for, as a Wikipedia editor would title the picture, '
                        'e.g. human heart anatomy", "points": [{"head": "1-3 words", "text": "what to notice in the '
                        'picture, one clause"}]}  (2 or 3 points)'},
    "custom": {"use": "ONLY when none of the blocks above shows this idea well: you draw the picture yourself",
               "fields": "see the drawing rules"},
}

def depth(words: int, lecture: bool) -> str:
    """What each scene's narration should be like, from how many words it has: every topic is always covered, a short
    video explains each one briefly and a long one in more depth."""
    if words < 45:
        how = ("2 or 3 short sentences. Name each point and say what it is in one plain clause. No examples, no side "
               "remarks.")
    elif words < 80:
        how = "3 to 5 sentences: what each point is, and why it matters."
    elif words < 120:
        how = "4 to 6 sentences: what each point is, how it works or why it matters, and one tiny example."
    else:
        how = ("6 to 9 sentences, taught in depth: the definition, how it works step by step, a concrete example, and "
               "a common mistake or a link to the neighbouring idea.")
    kind = ("This is a lesson, so never call it a recap or a summary. Cover every idea, definition, example and step "
            "the material gives for these topics, in order. ") if lecture else ""
    return (f"Each narration must be AT LEAST {round(words * 0.85)} words, aiming for {words}; shorter ones make the video too short "
            f"for the length asked. {how} {kind}")


PLAN_PROMPT = """You turn a student's study material into an animated, narrated recap video made of scenes.
Each scene shows one animated block while a voice explains it. The recap is watched after the student has
studied, to fix it in memory, so it must teach the whole thing clearly, not just list it.

Blocks you can choose from (name: when to use it):
{catalogue}

Rules:
- The video lasts about {minutes} minutes and has {count} scenes in total (counting the title and the closing one). The first is "title". The last is "takeaways". Include {recalls} "recall" scenes, spread out, each
  right after the part it tests. Everything else uses the block that fits that idea best. Mix blocks; do not use one
  block more than three times. Prefer a picture-like block (pipeline, layers, flow, cycle, compare, hierarchy,
  conceptmap, analogy, timeline, chart, equation) over "bullets" whenever the idea has that shape. If the material
  describes a pipeline, a process that transforms things, or a system with layers, USE "pipeline" or "layers" for it:
  that is the best way to make it clear, so do not squeeze it into a plain list.
- Use "image" (a real picture found online) for at most two scenes, when the topic is about something physical or
  visual (anatomy, a machine, a structure, an instrument, a place, a specimen) and a real picture beats a drawing.
  Never use it for abstract ideas or software.
- Use "custom" (a picture you draw) for at most two scenes, and only when the idea is physical or spatial (a system, a
  device, a place, messages passing between two parties) and no other block can show it.
- Cover EVERY one of these topics, whatever the length (a short video says less about each, a long one says more, but none is skipped): {topics}
- "narration" is what the voice says over the scene, friendly, like a good teacher at a whiteboard. {style}
  Speak in plain words. No lists, no markdown, no stage directions, no emoji. It also appears on screen as a paragraph
  under the picture, so it must read well and go through the picture in the order the viewer sees it.
- NEVER just name a term or a point. The first time a term appears, say in a plain clause what it is ("X is ..."),
  then why it matters or how it works, then a tiny example if the material has one. A viewer who has never seen the
  material must be able to follow what each point belongs to and what it means.
- Do not make every scene look alike. Use the whole catalogue: "cards" for a list of ideas with their meanings,
  "statement" for the one rule that matters most, "table" for comparisons, "steps" for worked examples, "code" for code,
  "venn" for overlap, "sketch" for a small system drawn by hand. Avoid plain "bullets" unless nothing else fits.
- Use the student's material for facts. Never invent numbers, names or dates that are not in it.
- A "recall" scene's narration is ONLY the spoken question ("Pause and think. ..."), one or two short sentences, and
  never the answer: the voice goes quiet so the student can think, and the answer is spoken after.
- "idea" is a short note to the designer: exactly what this scene should show.
- If the student gave instructions, follow them: {brief}
First decide two things about the material and report them: "has_pipeline" is true if it describes a process or
pipeline where something flows through several stages, each with its own inner steps; "has_layers" is true if it
describes a system built in layers or tiers with something coordinating them. If has_pipeline is true, one scene MUST
use the "pipeline" block; if has_layers is true, one scene MUST use the "layers" block. "has_picture" is true if the
material is about, or has a main part about, something physical that a real photo or labelled diagram would show far
better than boxes and arrows: any body part, organ or organism, any machine, engine, device or circuit, a structure,
an instrument, a place, a rock or specimen. Answer true for every anatomy, biology, medicine, engineering and
physical-science topic. If true, one scene MUST use the "image" block, usually early, right after the title.
Reply as JSON: {{"has_pipeline": false, "has_layers": false, "has_picture": false, "title": "recap title under 8 words", "scenes": [{{"block": "...", "idea": "...", "narration": "...", "extra": false}}]}}"""

EXTRA_PROMPT = """A student has just studied the material below, and will watch a short recap video. Write ONE extra scene for
the end of it that goes a little beyond the material: something well known and true from general knowledge that deepens
it (a real-world example, a common mistake or misconception, or a connection to something else they know). It must NOT
repeat what the material already says. Keep it safe and widely accepted; no figures or names you are unsure of.
Choose the block that shows it best: bullets, definition, analogy, beforeafter, flow or conceptmap.
"idea" is a note to the designer on exactly what the scene shows. "narration" is 2 to 4 short spoken sentences (25 to 55
words), friendly, plain words, no lists or markdown, and it should begin by saying this goes beyond their notes.
Reply as JSON: {"block": "...", "idea": "...", "narration": "..."}"""

WEB_RULE = """
You can search the web. Search for the topic, and base the scene ONLY on what the pages you find say; prefer
reputable sources (universities, government, standards bodies, encyclopaedias, textbooks). Do not mention the search
in the narration."""

DESIGN_PROMPT = """You fill in one animated block for a recap scene.
Block: {block}
Fields (reply as JSON with exactly this shape): {fields}
What the scene must show: {idea}
What the voice says over it: {narration}

Texts appear on screen next to the voice: labels are short, but every "detail", "meaning", "text" or "note" is a real
explanation in a full clause (10 to 22 words), never a bare keyword. They should match what the voice says. Use only facts from the material below (or what the voice already says). Never make up
numbers, dates or names: for a timeline without real dates in the material, use stage names ("First", "Then",
"Later") or the names of the stages instead.
Material excerpt:
{material}"""

CUSTOM_PROMPT = """You draw one illustration for a recap scene, as a single SVG.
What the picture must show: {idea}
What the voice says over it: {narration}

Drawing rules:
- Reply as JSON: {{"title": "", "svg": "<svg viewBox=\\"0 0 800 450\\">...</svg>"}}
- Use only: g, rect, circle, ellipse, line, polyline, polygon, path, text, defs, marker. No scripts, images or styles.
- Group the picture into 3 to 7 parts in the order the voice mentions them. Make each part a <g class="step">...</g>.
  Parts appear one after another. Anything outside a step group is always visible (background, axes).
- Draw with fill and stroke attributes. Use these colours only: #1c1b19 (ink), #4f3fc4 (accent), #e8e4f8 (light accent),
  #faf9f6 (paper), #b02a22 (warning), #2e7d5b (good). Text: font-size 22 to 30, text-anchor="middle" when centred,
  at most 4 words per label. Leave margins of 40. Keep it clear and simple, like a teacher's whiteboard sketch.
- Nothing may overlap: put every label inside its shape or clear of other shapes, spread the picture across the whole
  800 by 450 area, and make shapes at least 110 wide so their words fit. Use arrows (a line plus a small triangle path)
  to show direction. Keep to 12 labels at most.
Material excerpt:
{material}"""


# ─── cleaning what the model wrote ───

def _s(value, limit: int = 160) -> str:
    """Tidy text of at most `limit` characters. A longer one is cut at a word and marked with an ellipsis, never mid-word."""
    text = " ".join(str(value if value is not None else "").split())
    if len(text) <= limit:
        return text
    cut = text[:max(1, limit - 1)]
    if " " in cut and text[len(cut)] != " ":
        cut = cut.rsplit(" ", 1)[0]
    return cut.rstrip(" ,;:-") + "…"


def _list(value, count: int) -> list:
    return value[:count] if isinstance(value, list) else []


def _num(value, default: float = 0.0) -> float:
    try:
        return float(str(value).replace(",", ""))
    except ValueError:
        return default


_SVG_TAGS = {"svg", "g", "rect", "circle", "ellipse", "line", "polyline", "polygon", "path", "text", "tspan", "defs",
             "marker"}
_SVG_ATTRS = {"viewBox", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "width", "height", "d", "points",
              "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "opacity",
              "font-size", "font-weight", "text-anchor", "dominant-baseline", "transform", "class", "id", "markerWidth",
              "markerHeight", "refX", "refY", "orient", "marker-end", "marker-start", "fill-opacity", "stroke-opacity"}
_SAFE_VALUE = re.compile(r"^[\w\s.,#%()\-+:'/]*$")


def clean_svg(markup: str) -> str | None:
    """Keep only plain shapes and text. Anything that could run, load or restyle the page is dropped."""
    markup = re.sub(r'\sxmlns(:\w+)?="[^"]*"', "", markup or "")
    try:
        root = ET.fromstring(markup)
    except ET.ParseError:
        return None
    if root.tag != "svg":
        return None

    def walk(node: ET.Element, depth: int = 0) -> None:
        if depth > 8:
            node.clear()
            return
        for child in list(node):
            if child.tag not in _SVG_TAGS:
                node.remove(child)
                continue
            walk(child, depth + 1)
        for name in list(node.attrib):
            value = node.attrib[name]
            if name not in _SVG_ATTRS or not _SAFE_VALUE.match(value) or "url(" in value.lower().replace("url(#", ""):
                del node.attrib[name]
            elif name == "class" and value != "step":
                del node.attrib[name]
        if node.tag in ("text", "tspan"):
            node.text = (node.text or "")[:60]
            for child in node:
                child.tail = (child.tail or "")[:60]

    walk(root)
    if not root.attrib.get("viewBox"):
        root.set("viewBox", "0 0 800 450")
    if len(root.findall(".//*")) > 160:
        return None
    return ET.tostring(root, encoding="unicode")


def clean(block: str, raw: dict) -> dict | None:
    """The fields of one block, trimmed and made safe. None if too little is there to show."""
    d = raw if isinstance(raw, dict) else {}
    if block == "title":
        return {"title": _s(d.get("title"), 90), "subtitle": _s(d.get("subtitle"), 140)} if d.get("title") else None
    if block == "bullets":
        items = [{"head": _s(i.get("head"), 50), "text": _s(i.get("text"), 170)} for i in _list(d.get("items"), 5)
                 if isinstance(i, dict) and (i.get("head") or i.get("text"))]
        return {"title": _s(d.get("title"), 80), "items": items} if len(items) >= 2 else None
    if block == "definition":
        return {"term": _s(d.get("term"), 60), "meaning": _s(d.get("meaning"), 280), "example": _s(d.get("example"), 260)} \
            if d.get("term") and d.get("meaning") else None
    if block in ("flow", "cycle"):
        steps = [{"label": _s(i.get("label"), 40), "detail": _s(i.get("detail"), 130)} for i in _list(d.get("steps"), 6)
                 if isinstance(i, dict) and i.get("label")]
        return {"title": _s(d.get("title"), 80), "steps": steps} if len(steps) >= 3 else None
    if block == "timeline":
        events = [{"when": _s(i.get("when"), 24), "label": _s(i.get("label"), 110)} for i in _list(d.get("events"), 6)
                  if isinstance(i, dict) and i.get("label")]
        return {"title": _s(d.get("title"), 80), "events": events} if len(events) >= 3 else None
    if block == "compare":
        sides = []
        for key in ("left", "right"):
            side = d.get(key) if isinstance(d.get(key), dict) else {}
            points = [_s(p, 120) for p in _list(side.get("points"), 4) if p]
            sides.append({"name": _s(side.get("name"), 40), "points": points})
        return {"title": _s(d.get("title"), 80), "left": sides[0], "right": sides[1]} \
            if all(s["name"] and s["points"] for s in sides) else None
    if block == "equation":
        steps = [{"latex": str(i.get("latex") or "")[:160].replace("$", ""), "note": _s(i.get("note"), 90)}
                 for i in _list(d.get("steps"), 5) if isinstance(i, dict) and i.get("latex")]
        return {"title": _s(d.get("title"), 80), "steps": steps} if steps else None
    if block == "chart":
        points = [{"label": _s(i.get("label"), 20), "value": _num(i.get("value"))} for i in _list(d.get("points"), 8)
                  if isinstance(i, dict) and i.get("label") and re.search(r"\d", str(i.get("value", "")))]
        return {"title": _s(d.get("title"), 80), "kind": "line" if d.get("kind") == "line" else "bar",
                "unit": _s(d.get("unit"), 20), "points": points}             if len(points) >= 3 and len({p["value"] for p in points}) >= 2 else None       # equal bars show nothing
    if block == "hierarchy":
        kids = [{"label": _s(c.get("label"), 36), "children": [_s(x, 30) for x in _list(c.get("children"), 3) if x]}
                for c in _list(d.get("children"), 4) if isinstance(c, dict) and c.get("label")]
        return {"title": _s(d.get("title"), 80), "root": _s(d.get("root"), 40), "children": kids} \
            if d.get("root") and len(kids) >= 2 else None
    if block == "conceptmap":
        nodes = [{"label": _s(i.get("label"), 28), "note": _s(i.get("note"), 60)} for i in _list(d.get("nodes"), 6)
                 if isinstance(i, dict) and i.get("label")]
        return {"center": _s(d.get("center"), 40), "nodes": nodes} if d.get("center") and len(nodes) >= 3 else None
    if block == "beforeafter":
        sides = []
        for key in ("before", "after"):
            side = d.get(key) if isinstance(d.get(key), dict) else {}
            sides.append({"label": _s(side.get("label"), 40), "text": _s(side.get("text"), 160)})
        return {"title": _s(d.get("title"), 80), "before": sides[0], "after": sides[1]} \
            if all(s["label"] for s in sides) else None
    if block == "analogy":
        pairs = [{"a": _s(i.get("a"), 64), "b": _s(i.get("b"), 64)} for i in _list(d.get("pairs"), 4)
                 if isinstance(i, dict) and i.get("a") and i.get("b")]
        return {"title": _s(d.get("title"), 80), "left_name": _s(d.get("left_name"), 40),
                "right_name": _s(d.get("right_name"), 40), "pairs": pairs} if len(pairs) >= 2 else None
    if block == "stat":
        if not re.search(r"\d", str(d.get("value", ""))):
            return None
        return {"value": _num(d.get("value")), "prefix": _s(d.get("prefix"), 6), "suffix": _s(d.get("suffix"), 12),
                "caption": _s(d.get("caption"), 120)}
    if block == "recall":
        # the answer is read aloud, so cutting it would stop the voice in mid-sentence
        return {"question": _s(d.get("question"), 240), "answer": _s(d.get("answer"), 400)} \
            if d.get("question") and d.get("answer") else None
    if block == "takeaways":
        items = [_s(i, 150) for i in _list(d.get("items"), 5) if i]
        return {"title": _s(d.get("title"), 60) or "Remember this", "items": items} if len(items) >= 2 else None
    if block == "pipeline":
        def item(value) -> str:
            return value if value in ITEMS else "document"
        stages = []
        for st in _list(d.get("stages"), 5):
            if not isinstance(st, dict) or not st.get("label"):
                continue
            inside = [{"label": _s(x.get("label"), 36), "detail": _s(x.get("detail"), 120)} for x in _list(st.get("inside"), 4)
                      if isinstance(x, dict) and x.get("label")]
            stages.append({"label": _s(st.get("label"), 30), "detail": _s(st.get("detail"), 150), "item": item(st.get("item")),
                           "inside": inside, "tools": [_s(t, 28) for t in _list(st.get("tools"), 3) if t]})
        src = d.get("source") if isinstance(d.get("source"), dict) else {}
        out = d.get("output") if isinstance(d.get("output"), dict) else {}
        return {"title": _s(d.get("title"), 80), "source": {"label": _s(src.get("label"), 50) or "Input", "item": item(src.get("item"))},
                "stages": stages, "output": {"label": _s(out.get("label"), 50) or "Result", "item": item(out.get("item"))}} \
            if len(stages) >= 3 and sum(1 for st in stages if st["inside"]) >= 1 else None
    if block == "layers":
        layers = [{"name": _s(i.get("name"), 30), "role": _s(i.get("role"), 140),
                   "parts": [_s(x, 30) for x in _list(i.get("parts"), 4) if x]}
                  for i in _list(d.get("layers"), 5) if isinstance(i, dict) and i.get("name")]
        flows = []
        for f in _list(d.get("flows"), 5):
            try:
                a, b = int(f["from"]), int(f["to"])
            except (KeyError, TypeError, ValueError):
                continue
            if a != b and 0 <= a < len(layers) and 0 <= b < len(layers) and f.get("label"):
                flows.append({"from": a, "to": b, "label": _s(f.get("label"), 30)})
        return {"title": _s(d.get("title"), 80), "layers": layers, "flows": flows} if len(layers) >= 3 and flows else None
    if block == "cards":
        cards = [{"term": _s(i.get("term"), 36), "meaning": _s(i.get("meaning"), 230), "example": _s(i.get("example"), 120)}
                 for i in _list(d.get("cards"), 6) if isinstance(i, dict) and i.get("term") and i.get("meaning")]
        return {"title": _s(d.get("title"), 80), "cards": cards} if len(cards) >= 3 else None
    if block == "statement":
        text = _s(d.get("statement"), 170)
        words = [w for w in (_s(x, 30) for x in _list(d.get("emphasis"), 3)) if w and w.lower() in text.lower()]
        return {"statement": text, "emphasis": words, "caption": _s(d.get("caption"), 170)} if len(text) > 8 else None
    if block == "code":
        lines = [ln.rstrip()[:90] for ln in str(d.get("code") or "").replace("\t", "    ").split("\n")][:14]
        while lines and not lines[-1]:
            lines.pop()
        steps = []
        for st in _list(d.get("steps"), 4):
            if not isinstance(st, dict):
                continue
            picked = sorted({int(n) for n in _list(st.get("lines"), 14) if str(n).isdigit() and 1 <= int(n) <= len(lines)})
            if picked and st.get("note"):
                steps.append({"lines": picked, "note": _s(st.get("note"), 130)})
        return {"title": _s(d.get("title"), 80), "language": _s(d.get("language"), 16) or "code", "code": "\n".join(lines),
                "steps": steps} if len(lines) >= 2 else None
    if block == "table":
        columns = [_s(c, 26) for c in _list(d.get("columns"), 4) if c]
        rows = []
        for r in _list(d.get("rows"), 5):
            if isinstance(r, dict) and r.get("label"):
                cells = [_s(c, 70) for c in _list(r.get("cells"), len(columns))]
                rows.append({"label": _s(r.get("label"), 34), "cells": cells + [""] * (len(columns) - len(cells))})
        try:
            mark = int(d.get("highlight", -1))
        except (TypeError, ValueError):
            mark = -1
        return {"title": _s(d.get("title"), 80), "columns": columns, "rows": rows,
                "highlight": mark if 0 <= mark < len(rows) else -1} if len(columns) >= 2 and len(rows) >= 2 else None
    if block == "steps":
        steps = [{"line": _s(i.get("line"), 110), "why": _s(i.get("why"), 120)}
                 for i in _list(d.get("steps"), 6) if isinstance(i, dict) and i.get("line")]
        return {"title": _s(d.get("title"), 80), "problem": _s(d.get("problem"), 170), "steps": steps,
                "result": _s(d.get("result"), 110)} if len(steps) >= 3 else None
    if block == "venn":
        sets = [{"name": _s(i.get("name"), 26), "only": [_s(x, 30) for x in _list(i.get("only"), 3) if x]}
                for i in _list(d.get("sets"), 3) if isinstance(i, dict) and i.get("name")]
        return {"title": _s(d.get("title"), 80), "sets": sets, "shared": [_s(x, 30) for x in _list(d.get("shared"), 3) if x]} \
            if len(sets) >= 2 and all(x["only"] for x in sets) else None
    if block == "sketch":
        nodes = [{"label": _s(i.get("label"), 26), "note": _s(i.get("note"), 80),
                  "shape": i.get("shape") if i.get("shape") in ("box", "circle", "cylinder") else "box"}
                 for i in _list(d.get("nodes"), 6) if isinstance(i, dict) and i.get("label")]
        links = []
        for ln in _list(d.get("links"), 8):
            try:
                a, b = int(ln["from"]), int(ln["to"])
            except (KeyError, TypeError, ValueError):
                continue
            if a != b and 0 <= a < len(nodes) and 0 <= b < len(nodes):
                links.append({"from": a, "to": b, "label": _s(ln.get("label"), 26)})
        return {"title": _s(d.get("title"), 80), "nodes": nodes, "links": links} if len(nodes) >= 3 and len(links) >= 2 else None
    if block == "image":
        query = _s(d.get("query"), 100)
        points = [{"head": _s(i.get("head"), 30), "text": _s(i.get("text"), 120)}
                  for i in _list(d.get("points"), 3) if isinstance(i, dict) and i.get("text")]
        return {"title": _s(d.get("title"), 80), "query": query, "points": points} if query and len(points) >= 2 else None
    if block == "custom":
        svg = clean_svg(str(d.get("svg") or ""))
        return {"title": _s(d.get("title"), 80), "svg": svg} if svg else None
    return None


def fallback(scene: dict) -> dict:
    """When a block could not be filled in: the narration, shown as a few lines."""
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", scene["narration"]) if s.strip()][:4]
    return {"block": "bullets", "data": {"title": "", "items": [{"head": "", "text": _s(s, 110)} for s in sentences]}}


# ─── the pipeline ───

def material_for(pages: list[str]) -> str:
    """The text the model reads: all of it if short, otherwise an even share of every page."""
    text = "\n\n".join(p.strip() for p in pages if p.strip())
    if len(text) <= MATERIAL_CHARS:
        return text
    share = max(300, MATERIAL_CHARS // max(1, len(pages)))
    return "\n\n".join(p.strip()[:share] for p in pages if p.strip())[:MATERIAL_CHARS]


def wav_seconds(audio: bytes) -> float:
    with wave.open(io.BytesIO(audio)) as w:
        return w.getnframes() / float(w.getframerate())


def plain_words(text: str) -> str:
    """Narration for the voice: the web model sometimes adds [name](link) citations; the sources are shown on screen."""
    lead = r"(?:,?\s*\b(?:as\s+\w+\s+(?:on|in|by|at)|according\s+to|see|source:)\s+)?"        # "as detailed on [name](link)"
    text = re.sub(lead + r"\[([^\]]*)\]\([^)]*\)", "", text, flags=re.I)
    text = re.sub(r"\s+\(\s*\)", "", re.sub(r"https?://[^\s)]+", "", text))
    return re.sub(r"\s+([,.;:!?])", lambda m: m.group(1), re.sub(r"\s{2,}", " ", text)).strip()


WORDS_PER_SECOND = 2.5
MAX_UNIT_MIN = 10           # a video of the full lecture is never longer than this; bigger chapters are split
MIN_UNIT_S = 120            # and tiny chapters are joined to a neighbour


def video_shape(target_s: float, lecture: bool) -> tuple[int, int]:
    """(scenes, words per scene) for a video of about `target_s` seconds."""
    scenes = max(4 if lecture else 5, min(MAX_SCENES, round(target_s / (32 if lecture else 30))))
    words = max(25, min(190, round(target_s * WORDS_PER_SECOND * 0.85 / scenes)))
    return scenes, words


def video_bounds(lessons: int) -> dict:
    """The shortest video that can still cover every topic (so many seconds a topic), the usual length, and the longest."""
    shortest_recap = max(2, min(25, math.ceil(lessons * 12 / 60)))
    shortest_full = max(3, min(25, math.ceil(lessons * 30 / 60)))
    return {"recap": {"min": shortest_recap, "default": max(shortest_recap, 4), "max": 30},
            "full": {"min": shortest_full, "default": max(shortest_full, 12), "max": 30}}


def plan_units(chapters: list[dict], total_s: float) -> list[dict]:
    """Split the full video's total time among its videos. `chapters` is [{"title", "lessons": [{"title", "start_page",
    "end_page", "chars"}]}]. Time goes by how much each chapter holds; a chapter that would run past MAX_UNIT_MIN is split
    into consecutive groups of lessons, and ones under MIN_UNIT_S are joined to a neighbour."""
    weights = [sum(le["chars"] for le in ch["lessons"]) or 1 for ch in chapters]
    whole = sum(weights) or 1
    units: list[dict] = []
    for ch, weight in zip(chapters, weights):
        lessons = ch["lessons"]
        if not lessons:
            continue
        k = min(len(lessons), max(1, math.ceil(total_s * weight / whole / (MAX_UNIT_MIN * 60))))
        goal, groups, group, have = weight / k, [], [], 0
        for i, le in enumerate(lessons):
            group.append(le)
            have += le["chars"] or 1
            if have >= goal and len(groups) < k - 1 and len(lessons) - i - 1 >= k - len(groups) - 1:
                groups.append(group)
                group, have = [], 0
        if group:
            groups.append(group)
        for j, g in enumerate(groups):
            w = sum(le["chars"] or 1 for le in g)
            units.append({"title": ch["title"] + (f" (part {j + 1} of {len(groups)})" if len(groups) > 1 else ""),
                          "lessons": [le["title"] for le in g], "weight": w,
                          "pages": [min(le["start_page"] for le in g), max(le["end_page"] for le in g)]})
    merged: list[dict] = []
    for u in units:
        u["seconds"] = total_s * u["weight"] / whole
        if merged and merged[-1]["seconds"] < MIN_UNIT_S:
            last = merged[-1]
            last.update(title=f"{last['title']} and {u['title']}"[:110], lessons=last["lessons"] + u["lessons"],
                        weight=last["weight"] + u["weight"], seconds=last["seconds"] + u["seconds"],
                        pages=[min(last["pages"][0], u["pages"][0]), max(last["pages"][1], u["pages"][1])])
        else:
            merged.append(u)
    if len(merged) > 1 and merged[-1]["seconds"] < MIN_UNIT_S:
        tail = merged.pop()
        last = merged[-1]
        last.update(title=f"{last['title']} and {tail['title']}"[:110], lessons=last["lessons"] + tail["lessons"],
                    weight=last["weight"] + tail["weight"], seconds=last["seconds"] + tail["seconds"],
                    pages=[min(last["pages"][0], tail["pages"][0]), max(last["pages"][1], tail["pages"][1])])
    for n, u in enumerate(merged):
        u["part"] = n
        u["seconds"] = round(u["seconds"])
    return merged


async def beyond(material: str) -> dict | None:
    """One scene that goes past the student's own material (marked so on screen). With web access the model searches
    first and writes only what the pages support, and the pages are named on screen; without it, it uses what it
    knows. It is optional: if the call fails the recap is made without it."""
    try:
        messages = [{"role": "system", "content": EXTRA_PROMPT}, {"role": "user", "content": f"Material:" + chr(10) + material[:8000]}]
        sources: list[dict] = []
        raw = None
        if config.OPENROUTER_API_KEY:
            try:
                raw, sources = await asyncio.wait_for(providers.web_json(
                    [{"role": "system", "content": EXTRA_PROMPT + WEB_RULE}, messages[1]], max_tokens=3000), 60)
            except Exception as error:  # noqa: BLE001
                log.info("web search for the extra scene failed, using what the model knows: %s", error)
        if raw is None:
            raw = await asyncio.wait_for(providers.chat_json(messages, max_tokens=500), 40)
        block = _s(raw.get("block"), 20).lower()
        narration = plain_words(_s(raw.get("narration"), 800))[:600]
        if block not in ("bullets", "definition", "analogy", "beforeafter", "flow", "conceptmap") or not narration:
            return None
        return {"block": block, "idea": plain_words(_s(raw.get("idea"), 500))[:300], "narration": narration, "extra": True,
                "sources": sources}
    except Exception as error:  # noqa: BLE001
        log.info("no extra scene: %s", error)
        return None


async def plan(material: str, brief: str, mode: str = "recap", target_s: float = 240, topics: list[str] | None = None,
               extra: bool = True) -> dict:
    """mode "recap": the main points of the whole course, with a scene that goes beyond it (unless `extra` is off). mode
    "lecture": one part of the course taught in full. The video lasts about `target_s` seconds and covers every one of `topics`."""
    lecture = mode == "lecture"
    catalogue = "\n".join(f"- {name}: {info['use']}" for name, info in CATALOGUE.items())
    total, words = video_shape(target_s, lecture)
    extra = extra and not lecture
    count = total - 1 if extra else total                    # the recap's extra "beyond your notes" scene is one more
    listed = "; ".join(dict.fromkeys(t for t in (topics or []) if t))[:1800] or "all of the material"
    prompt = PLAN_PROMPT.format(catalogue=catalogue, count=count, brief=brief or "none", style=depth(words, lecture),
                                minutes=max(1, round(target_s / 60)), recalls=min(6, count // 7 + 1), topics=listed)
    result, more = await asyncio.gather(asyncio.wait_for(providers.chat_json([
        {"role": "system", "content": prompt}, {"role": "user", "content": f"Material:\n{material}"}],
        max_tokens=min(16000, 2500 + count * round(words * 1.7 + 90))), 240),
        beyond(material) if extra else asyncio.sleep(0))
    more = more if isinstance(more, dict) else None
    scenes = []
    for raw in _list(result.get("scenes"), MAX_SCENES):
        if not isinstance(raw, dict) or not _s(raw.get("narration"), 1200):
            continue
        block = _s(raw.get("block"), 20).lower()
        scenes.append({"block": block if block in CATALOGUE else "bullets", "idea": _s(raw.get("idea"), 300),
                       "narration": _s(raw.get("narration"), 1200), "extra": False})          # only the "beyond" scene is marked
    if len(scenes) < 3:
        raise providers.ProviderError("The plan was too short")
    log.info("plan flags: pipeline=%s layers=%s picture=%s", result.get("has_pipeline"), result.get("has_layers"), result.get("has_picture"))
    # a pipeline or a layered system must get its own animated scene; if the model only drew a plainer one, upgrade it
    for flag, block, plain in (("has_pipeline", "pipeline", ("flow", "cycle", "bullets")),
                               ("has_layers", "layers", ("hierarchy", "conceptmap", "bullets")),
                               ("has_picture", "image", ("definition", "bullets", "conceptmap", "analogy"))):
        if result.get(flag) is True and not any(sc["block"] == block for sc in scenes):
            pick = next((sc for sc in scenes if sc["block"] in plain), None)
            if pick:
                pick["block"] = block
                pick["idea"] = f"Show this as a {block} scene: {pick['idea']}"
    # the opening scene first and the closing one last, whatever order the model wrote them in
    opening = [sc for sc in scenes if sc["block"] == "title"][:1]
    closing = [sc for sc in scenes if sc["block"] == "takeaways"][-1:]
    middle = [sc for sc in scenes if sc not in opening and sc not in closing]
    if more and len(middle) >= 2:
        middle.append(more)                                  # just before the closing "takeaways"
    scenes = (opening + middle + closing)[:MAX_SCENES]
    return {"title": _s(result.get("title"), 80) or "Recap", "scenes": scenes}


async def design(scene: dict, material: str, doc_id: str = "", index: int = 0) -> dict:
    """The block and its fields. Falls back to plain lines rather than leaving a scene empty."""
    block = scene["block"]
    prompt = (CUSTOM_PROMPT if block == "custom" else DESIGN_PROMPT).format(
        block=block, fields=CATALOGUE[block]["fields"], idea=scene["idea"], narration=scene["narration"],
        material=material[:6000])
    for attempt in range(2):
        try:
            raw = await asyncio.wait_for(providers.chat_json(
                [{"role": "user", "content": prompt}], max_tokens=2500 if block == "custom" else 900), 60)
            data = clean(block, raw)
            if data and block == "image":
                found = await images.find(data["query"], scene["idea"] or data["title"])
                if not found:
                    break                            # no good picture: use a plain scene instead
                image_path(doc_id, index).write_bytes(found["bytes"])
                data.update(mime=found["mime"], credit=found["credit"])
            if data:
                return {"block": block, "data": data}
        except Exception as error:  # noqa: BLE001
            log.warning("designing a %s scene failed (try %d): %s", block, attempt + 1, error)
    log.info("scene fell back to plain lines: %s", block)
    return fallback(scene)


def audio_path(doc_id: str, index: int):
    folder = config.DATA_DIR / "audio" / "recap" / doc_id
    folder.mkdir(parents=True, exist_ok=True)
    return folder / f"{index}.wav"


def image_path(doc_id: str, index: int):
    return audio_path(doc_id, index).with_suffix(".img")


def with_gap(first: bytes, gap_s: float, second: bytes) -> tuple[bytes, float]:
    """Two spoken parts with a stretch of silence between them (time to think). Returns the audio and when the
    quiet starts, in seconds."""
    parts = []
    for audio in (first, second):
        with wave.open(io.BytesIO(audio)) as w:
            parts.append((w.getparams(), w.readframes(w.getnframes())))
    params = parts[0][0]
    silence = bytes(1) * (int(params.framerate * gap_s) * params.sampwidth * params.nchannels)
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setparams(params)
        w.writeframes(parts[0][1] + silence + parts[1][1])
    return out.getvalue(), wav_seconds(first)


async def speak(doc_id: str, index: int, text: str, voice: str) -> float:
    audio = await providers.lesson_audio(text, voice)
    audio_path(doc_id, index).write_bytes(audio)
    return round(wav_seconds(audio), 2)


async def speak_recall(doc_id: str, index: int, question: str, answer: str, voice: str) -> tuple[float, float, float]:
    """A pause-and-think scene: the question, a quiet gap, then the answer. Returns the length and the gap's start
    and end in seconds."""
    asked, told = await asyncio.gather(providers.lesson_audio(question, voice),
                                       providers.lesson_audio(f"Here's the answer. {answer}", voice))
    audio, gap_from = with_gap(asked, THINK_S, told)
    audio_path(doc_id, index).write_bytes(audio)
    return round(wav_seconds(audio), 2), round(gap_from, 2), round(gap_from + THINK_S, 2)


running: set[str] = set()
lecturing: set[str] = set()         # documents whose full video is being made


async def make_lecture(user_id: str, doc_id: str, units: list[dict], brief: str, voice: str, force: bool = False) -> None:
    """The full video: every unit (a chapter, or part of a big one) made as its own video, two at a time. Each unit is
    {"part", "title", "pages": [text], "seconds", "lessons": [titles]}. One already made is left alone unless `force`."""
    if doc_id in lecturing:
        return
    lecturing.add(doc_id)
    gate = asyncio.Semaphore(2)

    async def one(u: dict) -> None:
        key = part_key(doc_id, u["part"])
        async with gate:
            if force or stale(db.get("recap", key, user_id)):
                await make(user_id, key, u["pages"], f"{brief}\nThis video covers: {u['title']}.".strip(), voice,
                           mode="lecture", parent=doc_id, target_s=u["seconds"], topics=u["lessons"])
    try:
        await asyncio.gather(*(one(u) for u in units), return_exceptions=True)
    finally:
        lecturing.discard(doc_id)


def part_key(doc_id: str, part: int | None) -> str:
    """Where the recap (part None) or one chapter of the full video is stored."""
    return doc_id if part is None else f"{doc_id}-p{part}"


def public(item: dict | None) -> dict:
    if not item:
        return {"status": "none", "title": "", "scenes": [], "total": 0}
    return {"status": item["status"], "title": item["title"], "total": item["total"], "minutes": item.get("minutes"),
            "scenes": [s for s in item["scenes"] if s.get("seconds")]}


def stale(item: dict | None) -> bool:
    """Needs making (again): never made, made by an older catalogue, or cut short by a restart."""
    if not item or item.get("version") != VERSION:
        return True
    return item["status"] in ("working", "planning") and item["doc_id"] not in running or item["status"] == "failed"


def chapter_pages(pages: list[str], lessons: list[dict]) -> list[str]:
    """The pages a chapter's lessons cover."""
    if not lessons:
        return []
    first = min(le["start_page"] for le in lessons)
    last = max(le["end_page"] for le in lessons)
    return pages[first - 1:last]


async def make(user_id: str, doc_id: str, pages: list[str], brief: str, voice: str, mode: str = "recap",
               parent: str = "", target_s: float = 240, topics: list[str] | None = None, extra: bool = True) -> None:
    """Make the whole recap (or, with mode "lecture", one part of the full video; doc_id is then that part's own key).
    Progress is stored after every scene so the page can show it."""
    if doc_id in running:
        return
    running.add(doc_id)
    item = {"doc_id": doc_id, "version": VERSION, "status": "planning", "title": "", "total": 0, "scenes": [],
            "minutes": round(target_s / 60, 1)}
    db.put("recap", doc_id, user_id, item, parent=parent)
    try:
        material = material_for(pages)
        planned = await plan(material, brief, mode, target_s, topics, extra)
        item.update(status="working", title=planned["title"], total=len(planned["scenes"]),
                    scenes=[{"index": i, **s} for i, s in enumerate(planned["scenes"])])
        db.put("recap", doc_id, user_id, item, parent=parent)
        gate = asyncio.Semaphore(TALK_AT_ONCE)

        async def one(i: int, scene: dict) -> None:
            if scene["block"] == "recall":          # the answer is spoken after the pause, so draw first
                shown = await design(scene, material, doc_id, i)
                if shown["block"] != "recall":      # a question with no answer is no use: leave the scene out
                    return
                async with gate:
                    seconds, shown["data"]["think_from"], shown["data"]["think_to"] = await speak_recall(
                        doc_id, i, scene["narration"], shown["data"]["answer"], voice)
            else:
                async def talk():
                    async with gate:
                        return await speak(doc_id, i, scene["narration"], voice)
                seconds, shown = await asyncio.gather(talk(), design(scene, material, doc_id, i))
            item["scenes"][i].update(shown, seconds=seconds)
            db.put("recap", doc_id, user_id, item, parent=parent)

        results = await asyncio.gather(*(one(i, s) for i, s in enumerate(item["scenes"])), return_exceptions=True)
        for i, outcome in enumerate(results):
            if isinstance(outcome, Exception):
                log.warning("recap scene %d failed: %s", i, outcome)
        item["scenes"] = ready = [s for s in item["scenes"] if s.get("seconds")]   # each keeps its own audio number
        item.update(status="ready" if len(ready) >= 3 else "failed", total=len(ready))
    except Exception as error:  # noqa: BLE001
        log.warning("recap failed: %s", error)
        item["status"] = "failed"
    finally:
        running.discard(doc_id)
        db.put("recap", doc_id, user_id, item, parent=parent)
