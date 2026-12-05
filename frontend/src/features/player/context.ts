import { createContext, useContext, useSyncExternalStore } from 'react'
import type { Lesson } from '@/api'
import type { LessonPlayer } from '@/audio/lessonPlayer'

export interface PlayerContextValue {
  player: LessonPlayer
  lesson: Lesson | null
  loading: boolean
  error: unknown
  /** Load a lesson (if needed) and start playing, optionally from a sentence. */
  play(lessonId: string, sentenceId?: string): Promise<void>
  close(): void
  sleepMinutes: number | null
  setSleep(minutes: number | null): void
  history: { lesson_id: string; title: string; at: string }[]
}

export const PlayerContext = createContext<PlayerContextValue | null>(null)

export function usePlayer() {
  const value = useContext(PlayerContext)
  if (!value) throw new Error('PlayerProvider is missing')
  const snapshot = useSyncExternalStore(value.player.subscribe, value.player.getSnapshot)
  return { ...value, snapshot }
}
