"""Settings from the environment, falling back to lysify/.env."""
import os
import secrets
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]          # lysify/
_env_file = ROOT / ".env"
if _env_file.exists():
    for _line in _env_file.read_text(encoding="utf-8").splitlines():
        if "=" in _line and not _line.lstrip().startswith("#"):
            _k, _v = _line.split("=", 1)
            os.environ.setdefault(_k.strip(), _v.strip())

env = os.environ.get

DEEPINFRA_API_KEY = env("DEEPINFRA_API_KEY", "")
LLM_MODEL = env("LLM_MODEL", "deepseek-ai/DeepSeek-V4.1-Flash")
STT_MODEL = env("STT_MODEL", "openai/whisper-large-v3")   # measured faster than -turbo on DeepInfra, and more accurate
LIVE_TTS_MODEL = env("LIVE_TTS_MODEL", "ResembleAI/chatterbox-turbo")
# Chatterbox Turbo for both: expressive (it can laugh and chuckle), one voice, about Kokoro's price.
# Set both to hexgrad/Kokoro-82M for faster starts and more voices, less expressive.
LESSON_TTS_MODEL = env("LESSON_TTS_MODEL", "ResembleAI/chatterbox-turbo")

# Web access for the recap's "beyond your notes" scene: a model with search switched on, through OpenRouter.
OPENROUTER_API_KEY = env("OPENROUTER_API_KEY", "")
WEB_MODEL = env("WEB_MODEL", "google/gemini-3.8-flash")

DATA_DIR = Path(env("LYSIFY_DATA", str(ROOT / "backend" / "data")))
DIST_DIR = ROOT / "frontend" / "dist"

GOOGLE_CLIENT_ID = env("GOOGLE_CLIENT_ID", "")
GOOGLE_CLIENT_SECRET = env("GOOGLE_CLIENT_SECRET", "")
PUBLIC_URL = env("PUBLIC_URL", "")
# Local testing only: sign in without Google. Honoured only for loopback clients.
DEV_LOGIN = env("DEV_LOGIN", "1") == "1"
# Testing online before Google sign-in is set up: people enter their name and this shared code.
TEST_ACCESS_CODE = env("TEST_ACCESS_CODE", "")
SESSION_SECRET = env("SESSION_SECRET", "") or secrets.token_urlsafe(32)

MAX_BYTES = 50 * 1024 * 1024
MAX_PAGES = 600
FREE_SECONDS = int(env("FREE_SECONDS", "3600"))
PLAN_SECONDS = 40 * 3600
PAYMENTS_ENABLED = False
