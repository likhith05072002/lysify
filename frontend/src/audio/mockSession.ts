import type { Citation, SessionSummary, VoiceMode, VoiceState } from '@/api/types'
import { createEmitter, type VoiceSession } from './types'

/** Walks through every voice state without a server or a microphone. Script text comes from api/mock.ts. */
export interface ScriptTurn {
  tutor: string
  citation?: Citation
  /** What the simulated student says next. */
  student?: string
  /** The student cuts in partway through this tutor turn. */
  interrupts?: boolean
  verdict?: { right: string; missing: string; passed: boolean }
}

export interface MockScript {
  turns: ScriptTurn[]
  typedReply: string
  summary: SessionSummary
}

export interface MockHooks {
  /** Add seconds of tutor time; returns the new totals. */
  tick(seconds: number): { used_seconds: number; limit_seconds: number }
  ended(): void
}

export function createMockSession(mode: VoiceMode, script: MockScript, hooks: MockHooks): VoiceSession {
  const bus = createEmitter()
  let state: VoiceState = 'connecting'
  let turn = 0
  let seq = 0
  let muted = false
  let paused = false
  let closed = false
  let lastTutor = ''
  let outOfTime = false
  let generation = 0
  let queue: { at: number; run: () => void }[] = []
  let clock = 0
  let interval: number | undefined
  let ticks = 0

  const speech = () => ('speechSynthesis' in window && window.speechSynthesis.getVoices().length ? window.speechSynthesis : null)
  const setState = (next: VoiceState) => {
    state = next
    bus.emit({ type: 'state', state: next })
  }
  const after = (ms: number, run: () => void) => {
    const g = generation
    queue.push({ at: clock + ms, run: () => g === generation && run() })
  }
  const cancel = () => {
    generation++
    queue = []
    speech()?.cancel()
  }

  /** Stream words into the transcript, then call done. */
  function say(role: 'student' | 'tutor', text: string, done: () => void, extra?: ScriptTurn, cutAt?: () => void) {
    const id = `t${++seq}`
    const words = text.split(' ')
    const perWord = role === 'tutor' ? 290 : 240
    if (role === 'tutor') {
      lastTutor = text
      const synth = speech()
      if (synth) {
        const u = new SpeechSynthesisUtterance(text)
        u.lang = 'en-US'
        synth.cancel()
        synth.speak(u)
      }
    }
    const stopAt = cutAt ? Math.ceil(words.length * 0.55) : words.length
    for (let i = 1; i <= stopAt; i++) {
      after(i * perWord, () => {
        const final = i === words.length
        bus.emit({ type: 'transcript', id, role, text: words.slice(0, i).join(' ') + (i === stopAt && !final ? ' —' : ''), final: final || i === stopAt, verdict: final ? extra?.verdict : undefined })
      })
    }
    after(stopAt * perWord + 300, cutAt ?? done)
  }

  function listen(reply?: string) {
    if (outOfTime) return limitReached()
    setState('listening')
    if (!reply || muted) return
    after(1800, () => say('student', reply, () => think(nextTutor)))
  }

  function think(then: () => void) {
    setState('thinking')
    after(1900, then)
  }

  function nextTutor() {
    const current = script.turns[turn]
    if (!current) return listen()
    turn++
    setState('speaking')
    if (current.citation) bus.emit({ type: 'citation', citation: current.citation })
    const interrupted = () => {
      bus.emit({ type: 'clear_audio' })
      speech()?.cancel()
      setState('interrupted')
      after(500, () => say('student', current.student!, () => think(nextTutor)))
    }
    say('tutor', current.tutor, () => listen(current.student), current, current.interrupts && current.student ? interrupted : undefined)
  }

  function limitReached() {
    cancel()
    setState('time_limit')
  }

  function end() {
    if (closed) return
    cancel()
    window.clearInterval(interval)
    setState('ended')
    hooks.ended()
    bus.emit({ type: 'ended', summary: script.summary })
  }

  return {
    async start() {
      setState('connecting')
      interval = window.setInterval(() => {
        if (paused || closed) return
        clock += 100
        if (++ticks % 100 === 0 && state !== 'connecting' && state !== 'time_limit') {
          const usage = hooks.tick(10)
          bus.emit({ type: 'usage', ...usage })
          // Let the current turn finish before stopping.
          if (usage.used_seconds >= usage.limit_seconds) outOfTime = true
        }
        const due = queue.filter((q) => q.at <= clock)
        queue = queue.filter((q) => q.at > clock)
        due.forEach((q) => q.run())
      }, 100)
      after(1200, () => {
        bus.emit({ type: 'ready' })
        nextTutor()
      })
    },
    send(message) {
      if (closed) return
      switch (message.type) {
        case 'end':
          return end()
        case 'mute':
          muted = message.muted
          if (!muted && state === 'listening') listen(script.turns[turn - 1]?.student)
          return
        case 'pause':
          paused = true
          speech()?.pause()
          return setState('paused')
        case 'resume': {
          paused = false
          speech()?.resume()
          return setState(queue.length ? 'speaking' : 'listening')
        }
        case 'interrupt':
          if (state !== 'speaking') return
          cancel()
          bus.emit({ type: 'clear_audio' })
          setState('interrupted')
          return after(600, () => listen(script.turns[turn - 1]?.student))
        case 'repeat':
          if (!lastTutor) return
          cancel()
          setState('speaking')
          return say('tutor', lastTutor, () => listen(script.turns[turn - 1]?.student))
        case 'text':
          cancel()
          bus.emit({ type: 'transcript', id: `t${++seq}`, role: 'student', text: message.text, final: true })
          return think(() => {
            setState('speaking')
            say('tutor', script.typedReply, () => listen())
          })
      }
    },
    subscribe: bus.subscribe,
    getLevel() {
      if (paused || (state !== 'speaking' && state !== 'listening')) return 0
      if (state === 'listening' && (muted || !queue.length)) return 0.04
      const t = performance.now() / 1000
      return 0.35 + 0.25 * Math.sin(t * 9) * Math.sin(t * 2.3) + 0.15 * Math.sin(t * 17)
    },
    close() {
      closed = true
      cancel()
      window.clearInterval(interval)
    },
    demoForce(next) {
      if (next === 'time_limit') return limitReached()
      cancel()
      setState(next)
      if (next === 'reconnecting') {
        after(2500, () => {
          bus.emit({ type: 'ready' })
          listen(mode === 'oral_check' ? script.turns[turn - 1]?.student : undefined)
        })
      }
    },
  }
}
