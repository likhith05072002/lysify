import { createSocketSession } from '@/audio/socketSession'
import { ApiError, type Api } from './api'
import type * as T from './types'

export type SessionEvent = 'unauthorized' | 'out_of_time'

const FALLBACK: Record<number, [string, string]> = {
  401: ['unauthorized', 'Your session has expired. Please sign in again.'],
  402: ['out_of_time', 'You have used all your tutor time for this month.'],
  413: ['too_large', 'That file is too large.'],
  429: ['rate_limited', 'Too many requests. Wait a moment and try again.'],
}

function toError(status: number, body: unknown): ApiError {
  const err = (body as Partial<T.ApiErrorBody> | null)?.error
  const [code, message] = FALLBACK[status] ?? ['server_error', 'Something went wrong on our side. Please try again.']
  const error = new ApiError(status, err?.code ?? code, err?.message ?? message)
  if (status === 401) window.dispatchEvent(new CustomEvent<SessionEvent>('lysify:session', { detail: 'unauthorized' }))
  if (status === 402) window.dispatchEvent(new CustomEvent<SessionEvent>('lysify:session', { detail: 'out_of_time' }))
  return error
}

async function send(path: string, init: RequestInit = {}): Promise<Response> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, { credentials: 'include', ...init })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError(0, 'network', 'Cannot reach Lysify. Check your connection and try again.')
  }
  if (!response.ok) throw toError(response.status, await response.json().catch(() => null))
  return response
}

async function request<R>(method: string, path: string, body?: unknown): Promise<R> {
  const response = await send(path, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return (response.status === 204 ? undefined : await response.json()) as R
}

const get = <R>(path: string) => request<R>('GET', path)
const post = <R>(path: string, body?: unknown) => request<R>('POST', path, body)
const e = encodeURIComponent

/** Upload with progress (fetch cannot report upload progress). */
function upload(form: FormData, onProgress?: (percent: number) => void): Promise<T.Document> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', '/api/documents')
    xhr.withCredentials = true
    xhr.upload.onprogress = (ev) => ev.lengthComputable && onProgress?.(Math.round((ev.loaded / ev.total) * 100))
    xhr.onerror = () => reject(new ApiError(0, 'network', 'The upload was interrupted. Try again.'))
    xhr.onload = () => {
      let body: unknown = null
      try {
        body = JSON.parse(xhr.responseText)
      } catch {
        /* non-JSON error page */
      }
      if (xhr.status >= 200 && xhr.status < 300 && body) resolve(body as T.Document)
      else reject(toError(xhr.status, body))
    }
    xhr.send(form)
  })
}

async function readEventStream(response: Response, onEvent: (event: T.TutorEvent) => void) {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  let finished = false
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer = (buffer + value).replace(/\r\n/g, '\n')
    let end: number
    while ((end = buffer.indexOf('\n\n')) >= 0) {
      const block = buffer.slice(0, end)
      buffer = buffer.slice(end + 2)
      let name = ''
      const data: string[] = []
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) name = line.slice(6).trim()
        else if (line.startsWith('data:')) data.push(line.slice(5).trimStart())
      }
      if (!name || !data.length) continue
      const payload = JSON.parse(data.join('\n'))
      if (name === 'done' || name === 'error') finished = true
      onEvent((name === 'citation' ? { type: name, citation: payload } : { type: name, ...payload }) as T.TutorEvent)
    }
  }
  if (!finished) onEvent({ type: 'error', code: 'stream_ended', message: 'The answer was cut short.' })
}

export function createClient(): Api {
  return {
    isMock: false,
    async signIn(returnTo) {
      // A full-page navigation: the server sets the HttpOnly cookie and redirects back.
      location.assign(`/api/auth/google/start?return_to=${e(returnTo)}`)
    },
    signInOptions: () => get('/auth/options'),
    startAsGuest: (source) => post('/auth/guest', { agreed: true, source }),
    tally: (name, source) => post('/event', { name, source }),
    contact: (message, email) => post('/contact', { message, email }),
    me: () => get('/auth/me'),
    logout: () => post('/auth/logout'),
    updateProfile: (patch) => request('PATCH', '/profile', patch),
    deleteAccount: () => request('DELETE', '/account'),
    exportAccount: async () => (await send('/account/export')).blob(),

    documents: (cursor) => get(`/documents${cursor ? `?cursor=${e(cursor)}` : ''}`),
    document: (id) => get(`/documents/${e(id)}`),
    createDocument(input, onProgress, password) {
      const form = new FormData()
      if ('file' in input) form.append('file', input.file)
      else if ('text' in input) {
        form.append('text', input.text)
        if (input.fromPlan) form.append('from_plan', 'true')
        form.append('title', input.title)
        for (const photo of input.photos ?? []) form.append('photos', photo)
      } else form.append('sample', 'true')
      if (password) form.append('password', password)
      if (input.brief) form.append('brief', input.brief)
      form.append('rights_confirmed', 'true')
      return upload(form, onProgress)
    },
    updateDocument: (id, patch) => request('PATCH', `/documents/${e(id)}`, patch),
    deleteDocument: (id) => request('DELETE', `/documents/${e(id)}`),
    documentEvents(id, onStatus) {
      const source = new EventSource(`/api/documents/${e(id)}/events`, { withCredentials: true })
      const handle = (ev: MessageEvent<string>) => {
        const status = JSON.parse(ev.data) as T.ProcessingStatus
        onStatus(status)
        if (status.stage === 'ready' || status.stage === 'failed') source.close()
      }
      source.onmessage = handle
      source.addEventListener('status', handle as EventListener)
      return () => source.close()
    },
    recap: (id, part) => get(`/documents/${e(id)}/recap${part === undefined ? '' : `?part=${part}`}`),
    startRecap: (id, force, part, minutes) => post(`/documents/${e(id)}/recap?${new URLSearchParams({ ...(force ? { force: 'true' } : {}), ...(part === undefined ? {} : { part: String(part) }), ...(minutes === undefined ? {} : { minutes: String(minutes) }) })}`),
    videoPlan: (id, minutes) => get(`/documents/${e(id)}/video-plan${minutes === undefined ? '' : `?minutes=${minutes}`}`),
    lecture: (id) => get(`/documents/${e(id)}/lecture`),
    startLecture: (id, force, minutes) => post(`/documents/${e(id)}/lecture?${new URLSearchParams({ ...(force ? { force: 'true' } : {}), ...(minutes === undefined ? {} : { minutes: String(minutes) }) })}`),
    shareVideo: (id, part) => post(`/documents/${e(id)}/share${part === undefined ? '' : `?part=${part}`}`),
    stopSharing: (id, part) => request('DELETE', `/documents/${e(id)}/share${part === undefined ? '' : `?part=${part}`}`),
    exampleVideos: () => get('/shared'),
    sharedVideo: (name) => get(`/shared/${e(name)}`),
    outline: (id) => get(`/documents/${e(id)}/outline`),
    documentPage: (id, n) => get(`/documents/${e(id)}/pages/${n}`),
    lesson: (id) => get(`/lessons/${e(id)}`),
    lessonAudio: (id) => get(`/lessons/${e(id)}/audio`),
    saveLessonProgress: (id, progress) => request('PUT', `/lessons/${e(id)}/progress`, progress),

    async tutorMessage(body, onEvent, signal) {
      const response = await send('/tutor/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify(body),
        signal,
      })
      await readEventStream(response, onEvent)
    },
    reportMessage: (id, reason) => post(`/tutor/messages/${e(id)}/report`, { reason }),
    conversations: () => get('/tutor/conversations'),
    conversation: (id) => get(`/tutor/conversations/${e(id)}`),

    createQuiz: (body) => post('/quizzes', body),
    quiz: (id) => get(`/quizzes/${e(id)}`),
    answerQuiz: (id, answers) => post(`/quizzes/${e(id)}/answers`, { answers }),
    generateFlashcards: (document_id, chapter_id) => post('/flashcards/generate', { document_id, chapter_id }),
    flashcards: () => get('/flashcards'),
    reviewFlashcard: (id, grade) => post(`/flashcards/${e(id)}/review`, { grade }),

    progress: () => get('/progress'),
    activity: () => get('/activity'),
    voices: () => get('/voices'),
    async previewVoice(id) {
      const audio = new Audio(`/api/voices/${e(id)}/preview`)
      return { play: () => audio.play(), stop: () => audio.pause() }
    },
    plans: () => get('/plans'),
    usage: () => get('/usage'),
    checkout: (body) => post('/billing/checkout', body),
    billingPortal: () => post('/billing/portal'),

    voiceSession: createSocketSession,
  }
}
