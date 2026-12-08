import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, type Citation, type SessionSummary, type VoiceParams, type VoiceServerMessage, type VoiceState } from '@/api'
import type { VoiceSession } from '@/audio/types'
import { queryClient } from '@/app/session'

export type Line = Extract<VoiceServerMessage, { type: 'transcript' }>

export function useVoiceSession({ document_id, lesson_id, mode, watching }: VoiceParams) {
  const session = useRef<VoiceSession | null>(null)
  const [state, setState] = useState<VoiceState>('connecting')
  const [lines, setLines] = useState<Line[]>([])
  const [citation, setCitation] = useState<Citation | null>(null)
  const [summary, setSummary] = useState<SessionSummary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [muted, setMuted] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    setState('connecting')
    setLines([])
    setSummary(null)
    setError(null)
    setCitation(null)
    setMuted(false)
    let s: VoiceSession
    try {
      s = api.voiceSession({ document_id, lesson_id, mode, watching })
    } catch (e) {
      if (e instanceof ApiError && e.status === 402) setState('time_limit')
      else setError(e instanceof Error ? e.message : 'The session could not start.')
      return
    }
    session.current = s
    const unsubscribe = s.subscribe((m) => {
      if (m.type === 'state') setState(m.state)
      else if (m.type === 'transcript')
        setLines((all) => (all.some((l) => l.id === m.id) ? all.map((l) => (l.id === m.id ? m : l)) : [...all, m]))
      else if (m.type === 'citation') setCitation(m.citation)
      else if (m.type === 'error') setError(m.message)
      else if (m.type === 'usage') queryClient.setQueryData(['usage'], (u: object | undefined) => u && { ...u, used_seconds: m.used_seconds })
      else if (m.type === 'ended') {
        setSummary(m.summary)
        setState('ended')
        void queryClient.invalidateQueries()
      }
    })
    void s.start()
    return () => {
      unsubscribe()
      s.close()
      session.current = null
    }
  }, [document_id, lesson_id, mode, attempt])

  // Read from an animation frame; never through React state.
  const getLevel = useCallback(() => session.current?.getLevel() ?? 0, [])

  return {
    state, lines, citation, summary, error, muted, getLevel,
    toggleMute: () => { session.current?.send({ type: 'mute', muted: !muted }); setMuted(!muted) },
    interrupt: () => session.current?.send({ type: 'interrupt' }),
    togglePause: () => session.current?.send({ type: state === 'paused' ? 'resume' : 'pause' }),
    repeat: () => session.current?.send({ type: 'repeat' }),
    sendText: (text: string) => session.current?.send({ type: 'text', text }),
    end: () => session.current?.send({ type: 'end' }),
    restart: () => setAttempt((a) => a + 1),
    demoForce: api.isMock ? (s: 'mic_blocked' | 'reconnecting' | 'time_limit') => session.current?.demoForce?.(s) : undefined,
  }
}
export type Voice = ReturnType<typeof useVoiceSession>
