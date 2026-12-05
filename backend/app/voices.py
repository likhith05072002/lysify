"""The voices a student chooses from: one list for lessons and for live conversation.

Each voice has two engine voices behind it: a prepared-lesson voice and a live voice, because
the two use different engines. Engine names never leave the server.
"""
from . import config

# id, name, gender, description, live engine voice, lesson engine voice
_VOICES = [
    ("mia", "Mia", "female", "Natural storyteller", "af_heart", "Mia"),
    ("chloe", "Chloe", "female", "Clear and upbeat", "af_bella", "Chloe"),
    ("milo", "Milo", "male", "Calm and warm", "am_michael", "Milo"),
    ("dean", "Dean", "male", "Confident and measured", "am_fenrir", "Dean"),
]
# Chatterbox speaks with one voice whatever it is asked for, so only one is offered with it.
if "chatterbox" in config.LIVE_TTS_MODEL.lower():
    _VOICES = [("ava", "Ava", "female", "Expressive and lively", "default", "default")]
_BY_ID = {v[0]: v for v in _VOICES}
DEFAULT = _VOICES[0][0]


def public(voice_id: str) -> dict:
    vid, name, gender, description, _, _ = _BY_ID[voice_id]
    return {"id": vid, "name": name, "gender": gender, "description": description,
            "available": True, "is_default": vid == DEFAULT}


ALL = [public(v[0]) for v in _VOICES]


def _chosen(voice_id: str | None) -> tuple:
    return _BY_ID.get(voice_id or "", _BY_ID[DEFAULT])


def lesson(voice_id: str | None) -> dict:
    """The voice for prepared lessons: {"id", "engine_voice"}. Their own engine when one is configured."""
    vid = _chosen(voice_id)
    engine = vid[5] if config.LESSON_TTS_MODEL != config.LIVE_TTS_MODEL else vid[4]
    return {"id": vid[0], "engine_voice": engine}


def live(voice_id: str | None) -> dict:
    """The voice for live conversation: {"id", "engine_voice"}."""
    vid = _chosen(voice_id)
    return {"id": vid[0], "engine_voice": vid[4]}


def known(voice_id: str) -> bool:
    return voice_id in _BY_ID
