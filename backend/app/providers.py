"""DeepInfra: the AI model, speech-to-text and both voices, over one kept-open client."""
import asyncio
import base64
import contextlib
import io
import json
import re
import wave

import httpx

from . import config

_client: httpx.AsyncClient | None = None


class ProviderError(Exception):
    pass


# What the paid APIs were asked for since the server started (read for cost checks).
SPENT = {"llm_in": 0, "llm_cached": 0, "llm_out": 0, "tts_chars": 0, "stt_seconds": 0.0}


def client() -> httpx.AsyncClient:
    global _client
    if _client is None or _client.is_closed:
        # Opening a new TLS connection costs ~1.5 s, so idle connections are kept for 5 minutes
        # (httpx's default is 5 seconds, which made most speech-to-text calls start cold).
        _client = httpx.AsyncClient(
            base_url="https://api.deepinfra.com/v1/openai",
            headers={"Authorization": f"Bearer {config.DEEPINFRA_API_KEY}"},
            timeout=httpx.Timeout(120, connect=10),
            limits=httpx.Limits(max_connections=50, max_keepalive_connections=20, keepalive_expiry=300))
    return _client


async def warm(connections: int = 2) -> None:
    """Open connections ahead of time (an empty HEAD request), so the next real calls start at once.
    Called when the student starts speaking: by the time they finish, speech-to-text has a ready line."""
    async def one():
        with contextlib.suppress(httpx.HTTPError):
            await client().head("/models")
    await asyncio.gather(*(one() for _ in range(connections)))


async def close() -> None:
    if _client is not None:
        await _client.aclose()


def _chat_body(messages: list[dict], max_tokens: int, **extra) -> dict:
    return {"model": config.LLM_MODEL, "messages": messages, "max_tokens": max_tokens,
            "reasoning_effort": "none", **extra}


async def chat(messages: list[dict], max_tokens: int = 2000, json_mode: bool = False) -> str:
    extra = {"response_format": {"type": "json_object"}} if json_mode else {}
    r = await client().post("/chat/completions", json=_chat_body(messages, max_tokens, **extra))
    if r.status_code != 200:
        raise ProviderError(f"AI request failed ({r.status_code})")
    body = r.json()
    usage = body.get("usage") or {}
    SPENT["llm_in"] += int(usage.get("prompt_tokens") or 0)
    SPENT["llm_cached"] += int((usage.get("prompt_tokens_details") or {}).get("cached_tokens") or 0)
    SPENT["llm_out"] += int(usage.get("completion_tokens") or 0)
    return body["choices"][0]["message"]["content"] or ""


async def chat_json(messages: list[dict], max_tokens: int = 4000) -> dict:
    last = ""
    for _ in range(2):
        last = await chat(messages, max_tokens, json_mode=True)
        match = re.search(r"\{.*\}", last, re.S)
        try:
            return json.loads(match.group(0) if match else last)
        except (ValueError, AttributeError):
            continue
    raise ProviderError("The AI returned an unreadable reply")


async def web_json(messages: list[dict], max_tokens: int = 2500) -> tuple[dict, list[dict]]:
    """Like chat_json, but the model can search the web first. Returns the reply and the pages it drew on."""
    text, sources = await web_text(messages, max_tokens)
    match = re.search(r"\{.*\}", text, re.S)
    try:
        return json.loads(match.group(0) if match else text), sources
    except ValueError as error:
        raise ProviderError("The web reply was unreadable") from error


async def web_text(messages: list[dict], max_tokens: int = 2500) -> tuple[str, list[dict]]:
    """A reply from a model that can search the web first (OpenRouter's ":online"), with the pages it drew on as
    [{"title", "url"}]. Raises ProviderError when there is no key or the call fails."""
    if not config.OPENROUTER_API_KEY:
        raise ProviderError("No web access is set up")
    async with httpx.AsyncClient(timeout=httpx.Timeout(60, connect=10)) as web:
        r = await web.post("https://openrouter.ai/api/v1/chat/completions",
                           headers={"Authorization": f"Bearer {config.OPENROUTER_API_KEY}"},
                           json={"model": f"{config.WEB_MODEL}:online", "messages": messages, "max_tokens": max_tokens,
                                 "plugins": [{"id": "web", "max_results": 4}]})
    if r.status_code != 200:
        raise ProviderError(f"Web request failed ({r.status_code})")
    message = r.json()["choices"][0]["message"]
    text = message.get("content") or ""
    sources, seen = [], set()
    for note in message.get("annotations") or []:
        cite = note.get("url_citation") or {}
        url = str(cite.get("url") or "")
        if url.startswith("https://") and url not in seen:
            seen.add(url)
            sources.append({"title": str(cite.get("title") or "")[:120], "url": url})
    return text, sources[:3]


async def read_image(data: bytes, mime: str) -> str:
    """The text in a photo of a page, a whiteboard or an article, plus a short note on any figure."""
    url = f"data:{mime};base64,{base64.b64encode(data).decode()}"
    r = await client().post("/chat/completions", json=_chat_body([{"role": "user", "content": [
        {"type": "text", "text": "Transcribe all the text in this image in reading order, as plain text. Keep "
                                 "equations, lists and headings. For a diagram, chart or drawing, add one line like "
                                 "[Figure: what it shows]. If it's a photo of a whiteboard or screen, read what's "
                                 "written on it. Reply with the transcription only."},
        {"type": "image_url", "image_url": {"url": url}}]}], 4000))
    if r.status_code != 200:
        raise ProviderError(f"Reading the image failed ({r.status_code})")
    body = r.json()
    usage = body.get("usage") or {}
    SPENT["llm_in"] += int(usage.get("prompt_tokens") or 0)
    SPENT["llm_out"] += int(usage.get("completion_tokens") or 0)
    return (body["choices"][0]["message"]["content"] or "").strip()


async def chat_sentences(messages: list[dict], max_tokens: int = 900):
    """The reply one sentence at a time, as soon as each is written, so speaking can start
    while the rest is still being generated."""
    buffer = ""
    async for token in chat_stream(messages, max_tokens):
        buffer += token
        while (match := re.search(r"[.!?](?:[\"')\]]*)\s+", buffer)) and match.end() > 12:
            sentence, buffer = buffer[:match.end()].strip(), buffer[match.end():]
            yield sentence
    if buffer.strip():
        yield buffer.strip()


async def chat_stream(messages: list[dict], max_tokens: int = 900):
    body = _chat_body(messages, max_tokens, stream=True, stream_options={"include_usage": True})
    async with client().stream("POST", "/chat/completions", json=body) as r:
        if r.status_code != 200:
            raise ProviderError(f"AI request failed ({r.status_code})")
        async for line in r.aiter_lines():
            if not line.startswith("data: {"):
                continue
            event = json.loads(line[6:])
            if usage := event.get("usage"):
                SPENT["llm_in"] += int(usage.get("prompt_tokens") or 0)
                SPENT["llm_cached"] += int((usage.get("prompt_tokens_details") or {}).get("cached_tokens") or 0)
                SPENT["llm_out"] += int(usage.get("completion_tokens") or 0)
            choices = event.get("choices") or []
            if choices and (text := (choices[0].get("delta") or {}).get("content")):
                yield text


async def _first_of(make, after: float):
    """Run `make()`; if it hasn't answered after `after` seconds, run a second one and take
    whichever succeeds first. Cuts the provider's occasional multi-second stalls."""
    tasks = [asyncio.create_task(make())]
    try:
        done, _ = await asyncio.wait(tasks, timeout=after)
        if not done:
            tasks.append(asyncio.create_task(make()))
        waiting = set(tasks)
        while waiting:
            done, waiting = await asyncio.wait(waiting, return_when=asyncio.FIRST_COMPLETED)
            for task in done:
                if task.exception() is None:
                    return task.result()
        return tasks[0].result()                # both failed: raise the first error
    finally:
        for task in tasks:
            task.cancel()


async def speak_fast(text: str, voice: str):
    """speak_stream, with a backup request if the first audio is slow to arrive."""
    async def start():
        stream = speak_stream(text, voice)
        return await anext(stream, b""), stream
    first, stream = await _first_of(start, 2.8)
    yield first
    async for chunk in stream:
        yield chunk


async def speak_stream(text: str, voice: str):
    """Live voice: 24 kHz mono PCM16, in whole samples."""
    body = {"model": config.LIVE_TTS_MODEL, "input": text, "voice": voice,
            "response_format": "pcm", "stream": True}
    SPENT["tts_chars"] += len(text)
    async with client().stream("POST", "/audio/speech", json=body) as r:
        if r.status_code != 200:
            raise ProviderError(f"Voice request failed ({r.status_code})")
        rest = b""
        async for chunk in r.aiter_bytes():
            rest += chunk
            even = len(rest) - len(rest) % 2
            if even:
                yield rest[:even]
                rest = rest[even:]


def wav(pcm: bytes, rate: int) -> bytes:
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(pcm)
    return out.getvalue()


async def lesson_audio(text: str, voice: str, fallback_voice: str = "af_heart") -> bytes:
    """A WAV for prepared lessons. Falls back to the live voice if the lesson
    engine refuses (for example when its free period ends)."""
    if config.LESSON_TTS_MODEL != config.LIVE_TTS_MODEL:
        r = await client().post("/audio/speech", json={
            "model": config.LESSON_TTS_MODEL, "input": text, "voice": voice, "response_format": "wav"})
        if r.status_code == 200 and r.content[:4] == b"RIFF":
            return r.content
        voice = fallback_voice
    return wav(b"".join([c async for c in speak_stream(text, voice)]), 24000)


# Shows speech-to-text that sentences may be left hanging. Without it, a cut-off "it depends on the"
# comes back finished off ("depends on them."). Only for judging that, never for what was said.
_HANGING = "So, um, I think it depends on the... Well, because the... Can you explain why the..."


async def trails_off(pcm16k: bytes) -> bool:
    """Does this audio stop in the middle of a sentence?"""
    SPENT["stt_seconds"] += len(pcm16k) / 32000
    r = await client().post("/audio/transcriptions",
                            data={"model": config.STT_MODEL, "language": "en", "prompt": _HANGING},
                            files={"file": ("speech.wav", wav(pcm16k, 16000), "audio/wav")})
    if r.status_code != 200:
        raise ProviderError(f"Transcription failed ({r.status_code})")
    return (r.json().get("text") or "").rstrip().endswith(("...", "…", "..", ",", "-"))


async def transcribe(pcm16k: bytes) -> str:
    return (await transcribe_scored(pcm16k))[0]


_SOUNDS = re.compile(r"\*[^*]*\*|\[[^\]]*\]|\([^)]*\)")   # "*thud*", "[cough]", "(music)"


async def transcribe_scored(pcm16k: bytes) -> tuple[str, float]:
    """Text, and the model's confidence (mean log-probability; real speech is near -0.2,
    words invented from a cough or noise are below -0.9)."""
    async def ask():
        SPENT["stt_seconds"] += len(pcm16k) / 32000
        r = await client().post("/audio/transcriptions",
                                data={"model": config.STT_MODEL, "language": "en", "response_format": "verbose_json"},
                                files={"file": ("speech.wav", wav(pcm16k, 16000), "audio/wav")})
        if r.status_code != 200:
            raise ProviderError(f"Transcription failed ({r.status_code})")
        return r.json()
    body = await _first_of(ask, 1.1)
    segments = [s for s in body.get("segments") or [] if isinstance(s, dict)]
    score = (sum(float(s.get("avg_logprob", 0)) for s in segments) / len(segments)) if segments else 0.0
    return " ".join(_SOUNDS.sub(" ", body.get("text") or "").split()), score
