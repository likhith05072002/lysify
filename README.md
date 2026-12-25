# Lysify

**An AI tutor you can interrupt.** Try it without an account: [lysify.online](https://lysify.online/?src=github)

[![A real class on Lysify](frontend/public/real-class.jpg)](https://lysify.online/?src=github#class)

Give it a PDF, your notes, or just a list of topics. Lysify turns them into a course and teaches it out loud. Say
"wait, why?" in the middle of a sentence and it stops, answers you, and carries on. At the end of a topic it asks you
to explain it back, and tells you what you missed.

It can also turn a course into a narrated video lesson. These were made from a few lines of text:

- [What a cache forgets](https://lysify.online/watch/what-a-cache-forgets?src=github)
- [How a rate limiter works](https://lysify.online/watch/how-a-rate-limiter-works?src=github)
- [Why queues exist](https://lysify.online/watch/why-queues-exist?src=github)
- [Why a database index is fast](https://lysify.online/watch/why-a-database-index-is-fast?src=github)
- [RAG in plain words](https://lysify.online/watch/rag-in-plain-words?src=github)
- [How a voice AI knows you stopped talking](https://lysify.online/watch/how-a-voice-ai-knows-you-stopped?src=github)

Lysify is early, and the AI can be wrong. If something breaks or it teaches you something false, please open an issue.

## How it is built

| Part | What it uses |
|---|---|
| Server | FastAPI, with SQLite for all the data |
| Web app | React 19, TypeScript, Vite, Tailwind |
| Speech and language models | DeepInfra (language model, Whisper for listening, Chatterbox for the voice) |
| Video lessons | Remotion Player, drawn in the browser |
| Hosting | One Raspberry Pi 5 behind a Cloudflare tunnel |

## Run it yourself

You need Python, Node and a DeepInfra key in `.env`. The steps and settings are in
[backend/README.md](backend/README.md). To put it on a Raspberry Pi, see [deploy/DEPLOY.md](deploy/DEPLOY.md).
