import type { AudioChunk } from '@/api/types'

/**
 * Plays a lesson as a list of chunks. Chunks with a real URL use <audio>.
 * Demo chunks ("speech:...") use the browser's speech synthesis; if the browser
 * has none, the player advances silently and reports `silent: true`.
 */
export interface PlayerSnapshot {
  playing: boolean
  positionMs: number
  durationMs: number
  sentenceId: string | null
  speed: number
  silent: boolean
  ended: boolean
}

export class LessonPlayer {
  private chunks: AudioChunk[] = []
  private starts: number[] = []
  private texts = new Map<string, string>()
  private index = 0
  private offsetMs = 0
  private playing = false
  private speed = 1
  private ended = false
  private silent = false
  private audio: HTMLAudioElement | null = null
  private timer: number | undefined
  private startedAt = 0
  private generation = 0
  private stopAfterSentence = false
  private listeners = new Set<() => void>()
  private snapshot: PlayerSnapshot = this.build()

  subscribe = (l: () => void) => {
    this.listeners.add(l)
    return () => void this.listeners.delete(l)
  }
  getSnapshot = () => this.snapshot

  load(chunks: AudioChunk[], texts: Map<string, string>, startSentenceId: string | null) {
    this.halt()
    this.chunks = chunks
    this.texts = texts
    let total = 0
    this.starts = chunks.map((c) => {
      const start = total
      total += c.duration_ms
      return start
    })
    const found = startSentenceId ? chunks.findIndex((c) => c.sentence_ids.includes(startSentenceId)) : -1
    this.index = Math.max(0, found)
    this.offsetMs = 0
    this.playing = false
    this.ended = false
    this.emit()
  }

  play() {
    if (!this.chunks.length) return
    if (this.ended) {
      this.index = 0
      this.offsetMs = 0
      this.ended = false
    }
    this.stopAfterSentence = false
    this.playing = true
    this.run()
  }

  pause() {
    if (!this.playing) return
    this.offsetMs = this.currentOffset()
    this.playing = false
    this.halt()
    this.emit()
  }

  /** Used by the sleep timer and the usage limit: never cuts a sentence off. */
  pauseAfterSentence() {
    if (this.playing) this.stopAfterSentence = true
  }

  toggle() {
    if (this.playing) this.pause()
    else this.play()
  }

  setSpeed(speed: number) {
    const offset = this.playing ? this.currentOffset() : this.offsetMs
    this.speed = speed
    this.offsetMs = offset
    if (this.audio) this.audio.playbackRate = speed
    else if (this.playing) this.run()
    this.emit()
  }

  seek(ms: number) {
    const total = this.build().durationMs
    const target = Math.max(0, Math.min(ms, total - 1))
    let i = 0
    while (i + 1 < this.chunks.length && this.starts[i + 1]! <= target) i++
    this.index = i
    this.offsetMs = target - (this.starts[i] ?? 0)
    this.ended = false
    if (this.playing) this.run()
    else this.emit()
  }

  skip(deltaMs: number) {
    this.seek((this.starts[this.index] ?? 0) + (this.playing ? this.currentOffset() : this.offsetMs) + deltaMs)
  }

  seekSentence(sentenceId: string) {
    const i = this.chunks.findIndex((c) => c.sentence_ids.includes(sentenceId))
    if (i >= 0) this.seek(this.starts[i]!)
  }

  destroy() {
    this.playing = false
    this.halt()
    this.chunks = []
    this.emit()
  }

  private currentOffset() {
    if (this.audio) return this.audio.currentTime * 1000
    return this.offsetMs + (performance.now() - this.startedAt) * this.speed
  }

  private halt() {
    this.generation++
    window.clearInterval(this.timer)
    if (this.audio) {
      this.audio.pause()
      this.audio = null
    }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()
  }

  private run() {
    this.halt()
    const chunk = this.chunks[this.index]
    if (!chunk) return
    const generation = this.generation
    const advance = () => {
      if (generation !== this.generation) return
      this.offsetMs = 0
      if (this.index + 1 >= this.chunks.length) {
        this.playing = false
        this.ended = true
        this.halt()
        this.emit()
        return
      }
      this.index++
      if (this.stopAfterSentence) {
        this.playing = false
        this.stopAfterSentence = false
        this.halt()
        this.emit()
      } else this.run()
    }

    this.startedAt = performance.now()
    let spoken = false
    if (chunk.url.startsWith('speech:')) {
      const text = chunk.sentence_ids.map((id) => this.texts.get(id) ?? '').join(' ')
      const synth = 'speechSynthesis' in window ? window.speechSynthesis : null
      this.silent = !synth || synth.getVoices().length === 0
      if (!this.silent && synth) {
        const utterance = new SpeechSynthesisUtterance(text)
        utterance.lang = 'en-US'
        utterance.rate = this.speed
        utterance.onend = advance
        synth.speak(utterance)
        spoken = true
      }
    } else {
      const audio = new Audio(chunk.url)
      audio.playbackRate = this.speed
      audio.currentTime = this.offsetMs / 1000
      audio.onended = advance
      audio.onerror = () => {
        if (generation !== this.generation) return
        this.playing = false
        this.halt()
        this.emit()
      }
      this.audio = audio
      this.silent = false
      void audio.play().catch(() => {
        if (generation !== this.generation) return
        this.playing = false
        this.emit()
      })
    }

    this.timer = window.setInterval(() => {
      if (!spoken && !this.audio && this.currentOffset() >= chunk.duration_ms) advance()
      else this.emit()
    }, 200)
    this.emit()
  }

  private build(): PlayerSnapshot {
    const chunks = this.chunks ?? []
    const chunk = chunks[this.index ?? 0]
    const offset = this.playing ? Math.min(this.currentOffset(), chunk?.duration_ms ?? 0) : (this.offsetMs ?? 0)
    let sentenceId: string | null = chunk?.sentence_ids[0] ?? null
    if (chunk && chunk.sentence_ids.length > 1) {
      const lengths = chunk.sentence_ids.map((id) => this.texts.get(id)?.length ?? 1)
      const total = lengths.reduce((a, b) => a + b, 0)
      let acc = 0
      for (let i = 0; i < lengths.length; i++) {
        acc += (lengths[i]! / total) * chunk.duration_ms
        sentenceId = chunk.sentence_ids[i]!
        if (offset < acc) break
      }
    }
    const last = chunks.length - 1
    return {
      playing: this.playing ?? false,
      positionMs: this.ended ? (this.starts[last] ?? 0) + (chunks[last]?.duration_ms ?? 0) : (this.starts?.[this.index] ?? 0) + offset,
      durationMs: last >= 0 ? this.starts[last]! + chunks[last]!.duration_ms : 0,
      sentenceId,
      speed: this.speed ?? 1,
      silent: this.silent ?? false,
      ended: this.ended ?? false,
    }
  }

  private emit() {
    this.snapshot = this.build()
    this.listeners.forEach((l) => l())
  }
}
