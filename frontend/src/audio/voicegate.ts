/**
 * Telling the student's voice apart from everything else, on the student's own device.
 *
 *  - Silero VAD: is this sound human speech at all? (whistles, traffic, music, wind: no)
 *  - WeSpeaker CAM++: is it this student's voice? (other people nearby: no). It runs in its own
 *    worker thread (speaker.worker.ts) so the speech detector never waits behind it.
 *
 * The voice profile is learned without a setup step: when the server accepts something the
 * student said, it asks for a "voice sample" and the last stretch of speech is added.
 * Pure TypeScript and onnxruntime, no DOM, so the same code runs in Node for tests.
 */
import * as ort from 'onnxruntime-web/wasm'

export const RATE = 16000
const VAD_CHUNK = 512 // Silero v5 at 16 kHz: 512 new samples per step, plus 64 of context
const VAD_CONTEXT = 64

export const VAD_MODEL = 'models/silero_vad.onnx'
export const SPEAKER_MODEL = 'models/speaker-campplus.onnx'

type Read = (path: string) => Promise<Uint8Array>
const sessions: Record<string, Promise<ort.InferenceSession>> = {}

/** Load a model once. `read` fetches a file; in the browser, from /models (engine from /ort). */
export function loadModel(path: string, read?: Read): Promise<ort.InferenceSession> {
  if (!(path in sessions)) {
    ort.env.wasm.numThreads = 1 // no cross-origin isolation, so no threads
    ort.env.logLevel = 'error'
    if (!read) ort.env.wasm.wasmPaths = '/ort/'
    const get = read ?? (async (p: string) => new Uint8Array(await (await fetch(`/${p}`)).arrayBuffer()))
    const loading = get(path).then((bytes) => ort.InferenceSession.create(bytes))
    loading.catch(() => delete sessions[path]) // allow a retry
    sessions[path] = loading
  }
  return sessions[path]!
}

/** Turns audio into a voice fingerprint (in a worker in the browser, directly in tests). */
export type Embedder = (audio: Float32Array) => Promise<Float32Array>

export function directEmbedder(session: ort.InferenceSession): Embedder {
  return (audio) => embed(session, audio)
}

/** Probability of speech, frame by frame. Keeps the model's memory between calls. */
export class Vad {
  private state: ort.Tensor = new ort.Tensor('float32', new Float32Array(2 * 128), [2, 1, 128])
  private readonly sr = new ort.Tensor('int64', BigInt64Array.from([BigInt(RATE)]), [])
  private context = new Float32Array(VAD_CONTEXT)
  private pending = new Float32Array(0)
  private last = 0

  constructor(private readonly session: ort.InferenceSession) {}

  /** Feed any number of samples; returns the highest speech probability among the steps run. */
  async push(samples: Float32Array): Promise<number> {
    const joined = new Float32Array(this.pending.length + samples.length)
    joined.set(this.pending)
    joined.set(samples, this.pending.length)
    let offset = 0
    let best = -1
    while (joined.length - offset >= VAD_CHUNK) {
      const chunk = joined.subarray(offset, offset + VAD_CHUNK)
      const input = new Float32Array(VAD_CONTEXT + VAD_CHUNK)
      input.set(this.context)
      input.set(chunk, VAD_CONTEXT)
      const out = await this.session.run({ input: new ort.Tensor('float32', input, [1, input.length]), state: this.state, sr: this.sr })
      this.state = out.stateN!
      this.last = (out.output!.data as Float32Array)[0]!
      best = Math.max(best, this.last)
      this.context = chunk.slice(VAD_CHUNK - VAD_CONTEXT)
      offset += VAD_CHUNK
    }
    this.pending = joined.slice(offset)
    return best < 0 ? this.last : best
  }
}

// ── Kaldi-style log mel filterbank (what WeSpeaker was trained on) ──

const FRAME = 400 // 25 ms
const SHIFT = 160 // 10 ms
const NFFT = 512
const MELS = 80
const EPS = 1.1920928955078125e-7

const WINDOW = Float32Array.from({ length: FRAME }, (_, n) => Math.pow(0.5 - 0.5 * Math.cos((2 * Math.PI * n) / (FRAME - 1)), 0.85))
const MEL_BANK: Float32Array[] = (() => {
  const mel = (f: number) => 1127 * Math.log(1 + f / 700)
  const low = mel(20), high = mel(RATE / 2), delta = (high - low) / (MELS + 1)
  return Array.from({ length: MELS }, (_, b) => {
    const left = low + b * delta, center = left + delta, right = center + delta
    const row = new Float32Array(NFFT / 2)
    for (let i = 0; i < NFFT / 2; i++) {
      const m = mel((i * RATE) / NFFT)
      row[i] = Math.max(0, Math.min((m - left) / (center - left), (right - m) / (right - center)))
    }
    return row
  })
})()
const TWIDDLE_RE = Float64Array.from({ length: NFFT / 2 }, (_, k) => Math.cos((-2 * Math.PI * k) / NFFT))
const TWIDDLE_IM = Float64Array.from({ length: NFFT / 2 }, (_, k) => Math.sin((-2 * Math.PI * k) / NFFT))
const BIT_REVERSE = Uint16Array.from({ length: NFFT }, (_, i) => {
  let r = 0
  for (let b = 0, x = i; b < 9; b++, x >>= 1) r = (r << 1) | (x & 1)
  return r
})

/** In place radix-2 FFT of length 512. */
function fft(re: Float64Array, im: Float64Array) {
  for (let i = 0; i < NFFT; i++) {
    const j = BIT_REVERSE[i]!
    if (j > i) {
      ;[re[i], re[j]] = [re[j]!, re[i]!]
      ;[im[i], im[j]] = [im[j]!, im[i]!]
    }
  }
  for (let size = 2; size <= NFFT; size *= 2) {
    const half = size / 2, stride = NFFT / size
    for (let start = 0; start < NFFT; start += size) {
      for (let k = 0; k < half; k++) {
        const wr = TWIDDLE_RE[k * stride]!, wi = TWIDDLE_IM[k * stride]!
        const a = start + k, b = a + half
        const tr = wr * re[b]! - wi * im[b]!, ti = wr * im[b]! + wi * re[b]!
        re[b] = re[a]! - tr
        im[b] = im[a]! - ti
        re[a] = re[a]! + tr
        im[a] = im[a]! + ti
      }
    }
  }
}

/** (frames x 80) log mel energies, mean-normalized over time. Input in -1..1. */
export function fbank(x: Float32Array): { data: Float32Array; frames: number } {
  const frames = x.length < FRAME ? 0 : 1 + Math.floor((x.length - FRAME) / SHIFT)
  const data = new Float32Array(frames * MELS)
  const re = new Float64Array(NFFT), im = new Float64Array(NFFT), frame = new Float64Array(FRAME)
  for (let t = 0; t < frames; t++) {
    let mean = 0
    for (let n = 0; n < FRAME; n++) mean += (frame[n] = x[t * SHIFT + n]! * 32768)
    mean /= FRAME
    for (let n = 0; n < FRAME; n++) frame[n]! -= mean
    re.fill(0)
    im.fill(0)
    for (let n = FRAME - 1; n >= 0; n--) re[n] = (frame[n]! - 0.97 * frame[Math.max(0, n - 1)]!) * WINDOW[n]!
    fft(re, im)
    for (let m = 0; m < MELS; m++) {
      const row = MEL_BANK[m]!
      let energy = 0
      for (let i = 0; i < NFFT / 2; i++) if (row[i]) energy += row[i]! * (re[i]! * re[i]! + im[i]! * im[i]!)
      data[t * MELS + m] = Math.log(Math.max(energy, EPS))
    }
  }
  for (let m = 0; m < MELS && frames; m++) {
    let mean = 0
    for (let t = 0; t < frames; t++) mean += data[t * MELS + m]!
    mean /= frames
    for (let t = 0; t < frames; t++) data[t * MELS + m]! -= mean
  }
  return { data, frames }
}

/** Voice fingerprint: 256 numbers, unit length. Two recordings of one person point the same way. */
export async function embed(session: ort.InferenceSession, samples: Float32Array): Promise<Float32Array> {
  const { data, frames } = fbank(samples)
  const out = await session.run({ feats: new ort.Tensor('float32', data, [1, frames, MELS]) })
  return normalize(Float32Array.from(out.embs!.data as Float32Array))
}

export function normalize(v: Float32Array): Float32Array {
  let n = 0
  for (const x of v) n += x * x
  n = Math.sqrt(n) || 1
  return v.map((x) => x / n)
}

export function cosine(a: Float32Array, b: Float32Array): number {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!
  return s
}

// ── per-class live use ──

export interface Store { get(): string | null; set(value: string): void; clear(): void }

export interface FrameInfo {
  vad: number // 0..1 speech probability for this 40 ms frame
  speaker: number | null // similarity to the student's voice for the current stretch of speech, once known
  profile: boolean // a voice profile exists, so `speaker` will become known
  tutor: number | null // similarity to the tutor's own voice (its echo through the speakers), once known
  tutorKnown: boolean // the tutor's voice has been learned, so `tutor` will become known
}

const SPEECH_ON = 0.5
const SPEECH_OFF = 0.35
const RUN_ENDS = 15 // frames (0.6 s) without speech end a stretch of speech
const SCORE_AFTER = 1.0 // seconds of speech before the voice can be judged
const SCORE_WINDOW = 1.5 // seconds of the latest speech the voice is judged on
const SCORE_EVERY = 8 // frames (320 ms) between judgements
const MAX_SAMPLES = 10
const READY_AT = 2 // samples before the profile is used
const SAMPLE_MIN = 1.0 // seconds of speech in a sample
const SAMPLE_AGREE = 0.3 // a new sample this unlike the profile is someone else: not added
const NEAR_FLOOR = 0.01 // speech quieter than this (rms) is far away
const NEAR_OVER = 1.6 // ... or than 1.6x the steady chatter around: someone else's voice, not judged

/** Runs on every microphone frame: speech probability, and once known, whether it's the student. */
export class VoiceGate {
  private readonly vad: Vad
  private samples: Float32Array[] = []
  private mean: Float32Array | null = null
  private run: Float32Array[] = [] // speech frames of the current stretch
  private quiet = 0
  private speaking = false
  private score: number | null = null
  private scoring = false
  private sinceScore = 0
  private lastRun: { audio: Float32Array; ended: number } | null = null
  private clock = 0 // frames seen
  private tutorVoice: Float32Array | null = null
  private tutorAudio: Float32Array[] = []
  private tutorScore: number | null = null
  private voicesHere: number[] = [] // level of speech heard, last 10 s

  /** Speech clearly louder than the steady chatter around: the nearby voice. Only this is judged,
   *  so in a café the fingerprint is the student's, not the room's. */
  private near(vad: number, x: Float32Array): boolean {
    if (vad < SPEECH_OFF) return false
    let e = 0
    for (const s of x) e += s * s
    const rms = Math.sqrt(e / x.length)
    if (vad >= SPEECH_ON) {
      this.voicesHere.push(rms)
      if (this.voicesHere.length > 250) this.voicesHere.shift()
    }
    const chatter = this.voicesHere.length >= 100 ? [...this.voicesHere].sort((a, b) => a - b)[Math.floor(this.voicesHere.length * 0.3)]! : 0
    return rms > Math.max(NEAR_FLOOR, NEAR_OVER * chatter)
  }

  constructor(vad: ort.InferenceSession, private readonly embedder: Embedder, private readonly store: Store) {
    this.vad = new Vad(vad)
    try {
      const saved = JSON.parse(store.get() ?? '[]') as number[][]
      this.samples = saved.map((s) => Float32Array.from(s))
      this.refresh()
    } catch {
      this.samples = []
    }
  }

  get ready() {
    return this.mean !== null
  }

  async frame(pcm: Int16Array): Promise<FrameInfo> {
    this.clock++
    const x = Float32Array.from(pcm, (s) => s / 32768)
    const vad = await this.vad.push(x)
    const near = this.near(vad, x)
    if (near && (vad >= SPEECH_ON || (this.speaking && vad >= SPEECH_OFF))) {
      if (!this.speaking) {
        this.speaking = true
        this.run = []
        this.score = null
        this.tutorScore = null
        this.sinceScore = 0
      }
      this.quiet = 0
      this.run.push(x)
    } else if (this.speaking && ++this.quiet >= RUN_ENDS) {
      this.speaking = false
      this.lastRun = { audio: concat(this.run), ended: this.clock }
      this.score = null
      this.tutorScore = null
    }
    if (this.speaking && (this.mean || this.tutorVoice) && !this.scoring && ++this.sinceScore >= SCORE_EVERY && seconds(this.run) >= SCORE_AFTER) {
      this.sinceScore = 0
      void this.judge(concat(this.run.slice(-Math.round((SCORE_WINDOW * RATE) / x.length))))
    }
    return {
      vad,
      speaker: this.speaking ? this.score : null,
      profile: this.ready,
      tutor: this.speaking ? this.tutorScore : null,
      tutorKnown: this.tutorVoice !== null,
    }
  }

  private async judge(audio: Float32Array) {
    this.scoring = true
    try {
      const v = await this.embedder(audio)
      if (!this.speaking) return
      if (this.mean) this.score = cosine(v, this.mean)
      if (this.tutorVoice) this.tutorScore = cosine(v, this.tutorVoice)
    } finally {
      this.scoring = false
    }
  }

  /** The tutor's own audio (24 kHz), as it is played: its first seconds teach us its voice, so its
   *  echo through the student's speakers is never mistaken for the student. */
  async hearTutor(pcm24k: Float32Array) {
    if (this.tutorVoice) return
    const n = Math.floor((pcm24k.length * 2) / 3)
    this.tutorAudio.push(Float32Array.from({ length: n }, (_, i) => pcm24k[Math.floor((i * 3) / 2)]!))
    if (this.tutorAudio.reduce((s, a) => s + a.length, 0) >= 4 * RATE) {
      const audio = concat(this.tutorAudio)
      this.tutorAudio = []
      this.tutorVoice = await this.embedder(audio)
    }
  }

  /** The server accepted what the student just said: learn their voice from it. */
  async learn(): Promise<boolean> {
    const recent = this.speaking ? concat(this.run) : this.lastRun && this.clock - this.lastRun.ended < 150 ? this.lastRun.audio : null
    if (!recent || recent.length < SAMPLE_MIN * RATE) return false
    const v = await this.embedder(recent.subarray(-Math.round(4 * RATE)))
    if (this.mean && this.samples.length >= READY_AT && cosine(v, this.mean) < SAMPLE_AGREE) return false
    this.samples = [...this.samples, v].slice(-MAX_SAMPLES)
    this.refresh()
    this.store.set(JSON.stringify(this.samples.map((s) => Array.from(s, (n) => Math.round(n * 1e4) / 1e4))))
    return true
  }

  forget() {
    this.samples = []
    this.mean = null
    this.store.clear()
  }

  private refresh() {
    if (this.samples.length < READY_AT) {
      this.mean = null
      return
    }
    const sum = new Float32Array(this.samples[0]!.length)
    for (const s of this.samples) s.forEach((n, i) => (sum[i]! += n))
    this.mean = normalize(sum)
  }
}

function concat(parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}

function seconds(parts: Float32Array[]) {
  return parts.reduce((n, p) => n + p.length, 0) / RATE
}

/** 4-byte header sent before each microphone frame: speech probability, voice match, flags. */
export function header(info: FrameInfo | null): Uint8Array {
  if (!info) return new Uint8Array([0, 255, 0, 255])
  const score = (s: number | null) => (s === null ? 255 : Math.max(0, Math.min(254, Math.round((s + 1) * 127))))
  const flags = 1 | (info.profile ? 2 : 0) | (info.tutorKnown ? 4 : 0)
  return new Uint8Array([Math.round(info.vad * 255), score(info.speaker), flags, score(info.tutor)])
}

/** The browser's embedder: the voice model in a worker. One request at a time is enough. */
export function workerEmbedder(): Embedder {
  const worker = new Worker(new URL('./speaker.worker.ts', import.meta.url), { type: 'module' })
  const waiting = new Map<number, { resolve: (v: Float32Array) => void; reject: (e: Error) => void }>()
  let next = 0
  worker.onmessage = (e: MessageEvent<{ id: number; v?: Float32Array; error?: string }>) => {
    const job = waiting.get(e.data.id)
    waiting.delete(e.data.id)
    if (e.data.v) job?.resolve(e.data.v)
    else job?.reject(new Error(e.data.error ?? 'voice model failed'))
  }
  return (audio) => new Promise((resolve, reject) => {
    const id = next++
    waiting.set(id, { resolve, reject })
    const copy = audio.slice()
    worker.postMessage({ id, audio: copy }, [copy.buffer])
  })
}
