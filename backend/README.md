# Lysifi backend

FastAPI server for the API and the built frontend, on one origin.

## Run locally

    cd lysifi/frontend && npm ci && npm run build
    cd ../backend && pip install -r requirements.txt
    python -m uvicorn app.main:app --host 127.0.0.1 --port 8000

Open http://localhost:8000. Tests: `python -m pytest tests`.

## Settings (lysifi/.env)

| Name | Purpose |
|---|---|
| DEEPINFRA_API_KEY | AI model, speech-to-text and voices |
| LESSON_TTS_MODEL | Lesson voice. Chatterbox Turbo, like LIVE_TTS_MODEL; set both to `hexgrad/Kokoro-82M` for faster, less expressive speech |
| GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET | Google sign-in (redirect: `<url>/api/auth/google/callback`) |
| TEST_ACCESS_CODE | Shared code for testing online without Google sign-in |
| PUBLIC_URL | Set when deployed. Turns off the local sign-in shortcut and marks cookies secure |
| SESSION_SECRET | Set when deployed |
| FREE_SECONDS | Free tutor time per month (3600) |

Without Google keys, "Continue with Google" signs in a local test student, on this computer only.
Before putting it online, set PUBLIC_URL or DEV_LOGIN=0.

## Not built yet

Payments, photos of notes and scanned pages (OCR), page images in the Source view,
Google sign-in against real keys, rate limiting, list pagination.
