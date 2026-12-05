# Lysify — web frontend

"Upload anything. Understand everything." React frontend; the FastAPI backend is in ../backend.

## Run

Needs Node 20.19 or newer.

```bash
npm install
npm run dev            # http://localhost:5173, mock mode (demo data)
npm run typecheck
npm run build          # production build in dist/, talks to the real API
npm run build:demo     # production build with mock data
npm run build:preview  # one self-contained HTML file in dist-preview/ (needs python3)
```

## Mock mode and real API

- `VITE_USE_MOCKS` picks the client: `.env.development` is `true`, `.env.production` is `false`.
- To develop against FastAPI, set it to `false` and run the server on port 8000. Vite proxies `/api`, including the voice WebSocket.
- In production, serve `dist/` from the same origin as the API, and return `index.html` for any path that is not `/api/*` or a file (client-side routing).
- Auth is the server's HttpOnly cookie. No tokens are stored in the browser.

## Trying the demo

- Sign in (no Google account is contacted), then "Try the sample document".
- "View as a returning student" on the empty dashboard fills in history.
- Profile → Demo controls: 20% / 85% / 100% usage, expired session, reset.
- Upload states, by file name: contains `locked` (password), `scan` (scanned, beta), `fail` (failed, retry). Over 50 MB or an unlisted type is rejected.
- Voice screen → "Simulated session": mic blocked, reconnecting, time limit.
- Typing a question containing `fail` shows the answer error state.
- TXT, Markdown and pasted text build lessons from your own text. Other files show sample content with a notice.
- Demo speech uses the browser's built-in voice; without one, captions advance silently.

## Folder map

```
src/app/        routes, layouts, session queries, theme, preview shims
src/features/   marketing, auth, onboarding, dashboard, library, upload, workspace,
                tutor, voice, player, quiz, flashcards, progress, billing, settings
src/components/ shared UI
src/api/        types.ts, api.ts (interface), client.ts, mock.ts (all sample API data), index.ts
src/audio/      mic capture and playback (AudioWorklet), socket and mock voice sessions, lesson player
src/styles/     tokens.css (colors), index.css
```

The marketing page also contains a small scripted demo with its own sample text (`features/marketing`).

## For the backend engineer: please confirm

`src/api/types.ts` has every request and response shape. The written spec did not define most shapes, so treat that file as a proposal. These go **beyond** the spec:

| Addition | Where |
|---|---|
| `POST /tutor/messages/{id}/report` `{reason}` | "Report a wrong answer" |
| `GET /documents` also returns `limits {max_bytes, max_pages}` | upload limits |
| `GET /plans` also returns `payments_enabled`, and must be public | pricing, "Coming soon" |
| `POST /documents` field `sample=true` | sample document |
| `POST /documents` fields `password`, `rights_confirmed` | rights checkbox |
| `PATCH /documents/{id}` accepts `retry`, `password`, `folder`, `favorite` | retry, unlock, library |
| `Document.notice` | warning text on a document |
| Lesson progress: `bookmarked_sentence_ids`, `highlighted_sentence_ids` | bookmarks, highlights |
| Voice client messages `pause`, `resume`, `repeat` | voice controls |
| Transcript `verdict {right, missing, passed}` | oral check |
| Tutor `intent` values, including `summary_*` | actions and summaries (no separate endpoint) |

Formats assumed:

- Tutor SSE: `event: delta|citation|done|error`, with JSON `data` (a citation's data is the Citation object).
- Document events: `message` or `status` events carrying `ProcessingStatus`.
- `GET /voices/{id}/preview` returns audio. `GET /account/export` returns a file (the UI names it `.zip`).
- Google sign-in: `/auth/google/start?return_to=/path`; on failure redirect to `/signin?error=1`.

## Not finished or not verified

- **Nothing has run against a real backend.** The HTTP client, SSE parsing, voice WebSocket, microphone capture, PCM playback and server audio chunks are written but untested.
- Lists show only the first page; `next_cursor` is not followed yet (library, activity, conversations, flashcards).
- Folders exist only as a property of documents, so there are no empty folders.
- Highlighting is per sentence, not any text range. The cited passage is marked in Source only for text pages, not page images.
- Onboarding "how you like to learn" is saved but does not change the interface yet.
- Changing the lesson voice applies the next time a lesson is loaded into the player.
- No formal WCAG AA audit, screen-reader pass or real phone test (safe areas, keyboard, headphone and lock-screen controls).
- No automated tests are included.
- Privacy, Terms and Contact are marked placeholders. Payments show "Coming soon" until the API enables them.
