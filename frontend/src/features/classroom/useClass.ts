import { useCallback, useEffect, useRef, useState } from 'react'
import type { SessionSummary } from '@/api'
import { queryClient } from '@/app/session'
import { startCapture, type Capture } from '@/audio/capture'
import { createPlayback, type Playback } from '@/audio/playback'
import { header, loadModel, VAD_MODEL, VoiceGate, workerEmbedder, type Embedder, type Store } from '@/audio/voicegate'

export type Mode = 'setup' | 'connecting' | 'teaching' | 'your_turn' | 'listening' | 'thinking' | 'answering' | 'paused' | 'done' | 'time_limit'
export interface Board { index: number; title: string; points: string[]; page: number }
export interface Caption { id: string; role: 'tutor' | 'student'; text: string; block?: string | null }
/** A paragraph of the student's material, for reading along. */
export interface Block { id: string; page: number; text: string; heading: boolean; added?: boolean }
/** Something the student shared during the class, with any photos they took of it. */
export interface Added { ref: string; title: string; blocks: Block[]; images: string[] }

type ServerMessage =
  | { type: 'ready' }
  | { type: 'outline'; titles: string[] }
  | ({ type: 'board' } & Board)
  | ({ type: 'caption' } & Caption)
  | { type: 'mode'; mode: Mode }
  | { type: 'wake'; by_voice: boolean }
  | { type: 'heard'; text: string; woke: boolean }
  | { type: 'duck'; on: boolean }
  | { type: 'break'; seconds: number }
  | { type: 'clear_audio' }
  | { type: 'usage' }
  | { type: 'ended'; summary: SessionSummary }
  | { type: 'error'; message: string }
  | { type: 'hold' }
  | { type: 'release' }
  | { type: 'voice_sample' }
  | { type: 'noisy'; on: boolean }
  | { type: 'source'; blocks: Block[]; photos: number }
  | { type: 'source_add'; ref: string; title: string; blocks: Block[] }

function stored(key: string): Store {
  return {
    get: () => { try { return localStorage.getItem(key) } catch { return null } },
    set: (v) => { try { localStorage.setItem(key, v) } catch { /* private mode: profile lasts this class */ } },
    clear: () => { try { localStorage.removeItem(key) } catch { /* nothing saved */ } },
  }
}
const voiceStore = stored('lysifi.voice.v2') // v2: CAM++ fingerprints

/** Start downloading the voice models early (they're cached after the first time). */
let embedder: Embedder | null = null
export function prefetchVoiceModels() {
  loadModel(VAD_MODEL).catch(() => undefined)
  embedder ??= workerEmbedder() // starts loading the voice model in its thread
}

/** One second of silence on loop, so the earbuds' play/pause button reaches the page. */
function silentLoop(): HTMLAudioElement {
  const rate = 8000
  const bytes = new Uint8Array(44 + rate)
  const view = new DataView(bytes.buffer)
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF'); view.setUint32(4, 36 + rate, true); text(8, 'WAVEfmt '); view.setUint32(16, 16, true)
  view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate, true)
  view.setUint16(32, 1, true); view.setUint16(34, 8, true); text(36, 'data'); view.setUint32(40, rate, true)
  bytes.fill(128, 44)
  const audio = new Audio(URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' })))
  audio.loop = true
  audio.volume = 0.01
  return audio
}

export function useClass(documentId: string, lessonId: string) {
  const [mode, setMode] = useState<Mode>('setup')
  const [titles, setTitles] = useState<string[]>([])
  const [board, setBoard] = useState<Board | null>(null)
  const [captions, setCaptions] = useState<Caption[]>([])
  const [summary, setSummary] = useState<SessionSummary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [micOn, setMicOn] = useState(false)
  const [muted, setMuted] = useState(false)
  const [speed, setSpeedState] = useState(1) // how fast the tutor talks
  const [heard, setHeard] = useState('')
  const [breakEnds, setBreakEnds] = useState<number | null>(null) // when a timed break ends (ms epoch)
  const [noisy, setNoisy] = useState(false) // a noisy place, detected by the server: stricter interruptions
  const [voiceKnown, setVoiceKnown] = useState(false)
  const [source, setSource] = useState<{ blocks: Block[]; photos: number }>({ blocks: [], photos: 0 })
  const [added, setAdded] = useState<Added[]>([])
  const [current, setCurrent] = useState<string | null>(null) // the paragraph being taught
  const photosOf = useRef(new Map<string, string[]>()) // shared photos, shown with what was read from them
  const gate = useRef<VoiceGate | null>(null)
  const media = useRef<HTMLAudioElement | null>(null)
  const socket = useRef<WebSocket | null>(null)
  const capture = useRef<Capture | null>(null)
  const playback = useRef<Playback | null>(null)
  const modeRef = useRef<Mode>('setup')
  modeRef.current = mode

  const send = useCallback((message: object) => {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(message))
  }, [])

  const close = useCallback(() => {
    socket.current?.close()
    socket.current = null
    capture.current?.stop()
    capture.current = null
    playback.current?.close()
    playback.current = null
    media.current?.pause()
    media.current = null
    if ('mediaSession' in navigator) {
      navigator.mediaSession.setActionHandler('pause', null)
      navigator.mediaSession.setActionHandler('play', null)
    }
  }, [])

  useEffect(() => close, [close])

  /** Must be called from a click: browsers only allow audio after a user gesture. */
  const start = useCallback(async (goal: string, level: string, brief = '', pace = 1) => {
    setSpeedState(pace)
    close()
    setError(null)
    setMode('connecting')
    playback.current = await createPlayback()
    playback.current.setRate(pace)
    // Speech detector and voice match run here, on the student's device; each frame goes out
    // with a 4-byte header the server decides with. Until the models load, frames go without it.
    prefetchVoiceModels()
    loadModel(VAD_MODEL).then((vad) => {
      gate.current = new VoiceGate(vad, embedder!, voiceStore)
      setVoiceKnown(gate.current.ready)
    }).catch(() => undefined)
    let chain = Promise.resolve()
    let queued = 0
    try {
      capture.current = await startCapture((pcm) => {
        if (socket.current?.readyState !== WebSocket.OPEN) return
        queued++
        chain = chain.then(async () => {
          const g = queued < 8 ? gate.current : null // a slow device falls behind: skip the models for a moment
          const info = g ? await g.frame(new Int16Array(pcm)).catch(() => null) : null
          const frame = new Uint8Array(4 + pcm.byteLength)
          frame.set(header(info))
          frame.set(new Uint8Array(pcm), 4)
          if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(frame)
        }).finally(() => { queued-- })
      })
      setMicOn(true)
    } catch {
      setMicOn(false) // class still works: typing and the Ask button
    }
    const query = new URLSearchParams({ document_id: documentId, lesson_id: lessonId })
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/class?${query}`)
    ws.binaryType = 'arraybuffer'
    socket.current = ws
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'hello', mic: 2 }))
    }
    // Earbuds: a tap on play/pause interrupts the tutor (or continues it).
    if ('mediaSession' in navigator) {
      media.current = silentLoop()
      void media.current.play().catch(() => undefined)
      navigator.mediaSession.metadata = new MediaMetadata({ title: 'Lysify class' })
      const tap = (kind: 'ask' | 'continue') => () => {
        const busy = ['teaching', 'answering', 'thinking'].includes(modeRef.current)
        ws.send(JSON.stringify({ type: busy ? 'ask' : kind === 'continue' || modeRef.current !== 'listening' ? 'continue' : 'ask' }))
        void media.current?.play().catch(() => undefined)
      }
      navigator.mediaSession.setActionHandler('pause', tap('ask'))
      navigator.mediaSession.setActionHandler('play', tap('continue'))
    }
    ws.onmessage = (event: MessageEvent<ArrayBuffer | string>) => {
      if (typeof event.data !== 'string') {
        const g = gate.current
        if (g) void g.hearTutor(Float32Array.from(new Int16Array(event.data.slice(0)), (s) => s / 32768))
        return playback.current?.push(event.data)
      }
      const m = JSON.parse(event.data) as ServerMessage
      if (m.type === 'ready') ws.send(JSON.stringify({ type: 'start', goal, level, brief, speed: pace }))
      else if (m.type === 'outline') setTitles(m.titles)
      else if (m.type === 'board') setBoard(m)
      else if (m.type === 'heard') setHeard(m.text)
      else if (m.type === 'duck') playback.current?.duck(m.on)
      else if (m.type === 'break') setBreakEnds(m.seconds ? Date.now() + m.seconds * 1000 : null)
      else if (m.type === 'caption') {
        setCaptions((all) => [...all, m])
        if (m.role === 'tutor' && m.block) setCurrent(m.block)
      } else if (m.type === 'source') setSource({ blocks: m.blocks, photos: m.photos })
      else if (m.type === 'source_add') {
        setAdded((all) => [...all, { ref: m.ref, title: m.title, blocks: m.blocks, images: photosOf.current.get(m.ref) ?? [] }])
      }
      else if (m.type === 'mode') {
        setMode(m.mode)
        if (m.mode !== 'paused') {
          setError(null)
          setBreakEnds(null)
        }
      } else if (m.type === 'clear_audio') {
        playback.current?.clear()
        playback.current?.duck(false)
        playback.current?.resume()
      } else if (m.type === 'hold') playback.current?.pause() // paused in place: nothing is lost
      else if (m.type === 'release') {
        playback.current?.duck(false)
        playback.current?.resume()
      } else if (m.type === 'voice_sample') {
        void gate.current?.learn().then(() => setVoiceKnown(!!gate.current?.ready))
          .catch((e: unknown) => console.error('could not learn the voice', e))
      } else if (m.type === 'noisy') setNoisy(m.on)
      else if (m.type === 'error') setError(m.message)
      else if (m.type === 'ended') {
        setSummary(m.summary)
        setMode('done')
        close()
        void queryClient.invalidateQueries()
      }
    }
    ws.onclose = () => {
      if (socket.current !== ws) return
      capture.current?.stop()
      capture.current = null
      if (!['done', 'time_limit'].includes(modeRef.current)) {
        setError('The class was disconnected.')
        setMode('setup')
      }
    }
  }, [close, documentId, lessonId])

  const getLevel = useCallback(() => {
    const speaking = modeRef.current === 'teaching' || modeRef.current === 'answering'
    return (speaking ? playback.current?.getLevel() : capture.current?.getLevel()) ?? 0
  }, [])

  return {
    mode, titles, board, captions, summary, error, micOn, muted, heard, breakEnds, getLevel, start,
    noisy, voiceKnown,
    forgetVoice: () => {
      gate.current?.forget()
      voiceStore.clear()
      setVoiceKnown(false)
    },
    ask: () => send({ type: 'ask' }),
    speed,
    setSpeed: (value: number) => {
      setSpeedState(value)
      playback.current?.setRate(value) // heard at once
      send({ type: 'speed', value }) // the server keeps its timing in step
    },
    resume: () => send({ type: 'continue' }),
    pause: () => send({ type: 'pause' }),
    goto: (index: number) => send({ type: 'goto', index }),
    type: (text: string) => send({ type: 'text', text }),
    source, added, current,
    share: (name: string, text: string, question: string, photos: File[] = []) => {
      const ref = Math.random().toString(36).slice(2, 10)
      if (photos.length) photosOf.current.set(ref, photos.map((p) => URL.createObjectURL(p)))
      send({ type: 'material', name, text, question, ref })
    },
    end: () => send({ type: 'end' }),
    toggleMute: () => {
      capture.current?.setMuted(!muted)
      send({ type: 'mute', muted: !muted })
      setMuted(!muted)
    },
  }
}
