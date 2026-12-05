import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, type Lesson } from '@/api'
import { LessonPlayer } from '@/audio/lessonPlayer'
import { useStored } from '@/components/hooks'
import { queryClient, useMe, useUsage } from '@/app/session'
import { PlayerContext, type PlayerContextValue } from './context'

export function PlayerProvider({ children }: { children: ReactNode }) {
  const [player] = useState(() => new LessonPlayer())
  const [lesson, setLesson] = useState<Lesson | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [sleepMinutes, setSleepMinutes] = useState<number | null>(null)
  const [history, setHistory] = useStored<PlayerContextValue['history']>('lysifi-listening-history', [])
  const me = useMe()
  const usage = useUsage()
  const loaded = useRef<Lesson | null>(null)
  const sleepTimer = useRef<number | undefined>(undefined)

  useEffect(() => () => player.destroy(), [player])
  useEffect(() => {
    player.setSpeed(me.data?.profile.playback_speed ?? 1)
  }, [player, me.data?.profile.playback_speed])

  // Out of time: finish the sentence, then stop.
  useEffect(() => {
    if (usage.level === 'reached') player.pauseAfterSentence()
  }, [player, usage.level])

  // Persist the resume point as the highlighted sentence changes.
  useEffect(() => {
    let last: string | null = null
    return player.subscribe(() => {
      const { sentenceId, playing, ended } = player.getSnapshot()
      const current = loaded.current
      if (!current) return
      if (ended && last !== 'ended') {
        last = 'ended'
        void api.saveLessonProgress(current.id, { status: 'learned' }).then(() => queryClient.invalidateQueries())
      } else if (playing && sentenceId && sentenceId !== last) {
        last = sentenceId
        void api.saveLessonProgress(current.id, { sentence_id: sentenceId }).catch(() => {})
      }
    })
  }, [player])

  const play = useCallback(
    async (lessonId: string, sentenceId?: string) => {
      setError(null)
      if (loaded.current?.id === lessonId) {
        if (sentenceId) player.seekSentence(sentenceId)
        player.play()
        return
      }
      setLoading(true)
      player.destroy()
      try {
        const [next, audio] = await Promise.all([api.lesson(lessonId), api.lessonAudio(lessonId)])
        loaded.current = next
        setLesson(next)
        player.load(audio.chunks, new Map(next.sentences.map((s) => [s.id, s.text])), sentenceId ?? next.position_sentence_id)
        player.play()
        setHistory((h) => [{ lesson_id: next.id, title: next.title, at: new Date().toISOString() }, ...h.filter((x) => x.lesson_id !== next.id)].slice(0, 10))
      } catch (e) {
        setError(e)
      } finally {
        setLoading(false)
      }
    },
    [player, setHistory],
  )

  const close = useCallback(() => {
    loaded.current = null
    player.destroy()
    setLesson(null)
    setError(null)
  }, [player])

  const setSleep = useCallback(
    (minutes: number | null) => {
      window.clearTimeout(sleepTimer.current)
      setSleepMinutes(minutes)
      if (minutes)
        sleepTimer.current = window.setTimeout(() => {
          player.pauseAfterSentence()
          setSleepMinutes(null)
        }, minutes * 60_000)
    },
    [player],
  )

  // Lock-screen metadata and headphone controls.
  useEffect(() => {
    if (!('mediaSession' in navigator) || !lesson) return
    navigator.mediaSession.metadata = new MediaMetadata({ title: lesson.title, artist: 'Lysifi', album: lesson.chapter_title, artwork: [{ src: '/favicon.svg', type: 'image/svg+xml' }] })
    const actions: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', () => player.play()],
      ['pause', () => player.pause()],
      ['seekbackward', () => player.skip(-15000)],
      ['seekforward', () => player.skip(15000)],
      ['previoustrack', () => player.skip(-15000)],
      ['nexttrack', () => player.skip(15000)],
    ]
    actions.forEach(([a, h]) => navigator.mediaSession.setActionHandler(a, h))
    return () => actions.forEach(([a]) => navigator.mediaSession.setActionHandler(a, null))
  }, [player, lesson])

  const value = useMemo<PlayerContextValue>(() => ({ player, lesson, loading, error, play, close, sleepMinutes, setSleep, history }), [player, lesson, loading, error, play, close, sleepMinutes, setSleep, history])
  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>
}
