import type { VoiceClientMessage, VoiceServerMessage } from '@/api/types'

/** The small interface the UI sees. Real and mock sessions both implement it. */
export interface VoiceSession {
  start(): Promise<void>
  send(message: VoiceClientMessage): void
  subscribe(listener: (message: VoiceServerMessage) => void): () => void
  /** 0..1, safe to call every animation frame. Never goes through React state. */
  getLevel(): number
  close(): void
  /** Mock sessions only: jump to a state that is hard to reach on purpose. */
  demoForce?(state: 'mic_blocked' | 'reconnecting' | 'time_limit'): void
}

export function createEmitter() {
  const listeners = new Set<(m: VoiceServerMessage) => void>()
  return {
    emit: (m: VoiceServerMessage) => listeners.forEach((l) => l(m)),
    subscribe(l: (m: VoiceServerMessage) => void) {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
  }
}
