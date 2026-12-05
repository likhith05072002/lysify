import { ChevronDown, MessageCircleQuestion, Moon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/api'
import { clock, relative } from '@/components/format'
import { useTitle } from '@/components/hooks'
import { Button, cx, ErrorState, IconButton, Loading, Modal } from '@/components/ui'
import { TutorPanel } from '@/features/tutor/TutorPanel'
import { usePlayer } from './context'
import { SpeedSelect, Transport } from './Controls'

export default function FullPlayer() {
  const { lessonId = '' } = useParams()
  const navigate = useNavigate()
  const { player, lesson, snapshot, play, error, sleepMinutes, setSleep, history } = usePlayer()
  const [asking, setAsking] = useState(false)
  const [list, setList] = useState(false)
  const resume = useRef(false)
  const current = useRef<HTMLButtonElement>(null)
  const requested = useRef('')
  useTitle(lesson?.title ?? 'Listen')

  useEffect(() => {
    if (requested.current === lessonId) return
    requested.current = lessonId
    if (lesson?.id !== lessonId) void play(lessonId)
  }, [lessonId, lesson?.id, play])

  useEffect(() => {
    current.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [snapshot.sentenceId])

  const outline = useQuery({ queryKey: ['outline', lesson?.document_id], queryFn: () => api.outline(lesson!.document_id), enabled: !!lesson })

  if (error) return <main className="mx-auto max-w-lg p-6"><ErrorState error={error} retry={() => void play(lessonId)} /></main>
  if (!lesson || lesson.id !== lessonId) return <Loading label="Preparing audio" />

  const closeAsk = () => {
    setAsking(false)
    if (resume.current) player.play()
  }

  return (
    <main id="main" className="safe-top mx-auto flex h-dvh max-w-2xl flex-col px-4">
      <header className="flex items-center gap-2 py-3">
        <IconButton label="Back" onClick={() => void navigate(`/app/learn/${lesson.document_id}/${lesson.id}`)}>
          <ChevronDown className="size-6" />
        </IconButton>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-semibold">{lesson.title}</h1>
          <p className="truncate text-sm text-text-3">{lesson.chapter_title}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setList(true)}>Chapters</Button>
      </header>

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto py-8" aria-label="Captions">
        {lesson.sentences.map((s) => (
          <button key={s.id} type="button" ref={s.id === snapshot.sentenceId ? current : undefined} aria-current={s.id === snapshot.sentenceId} onClick={() => player.seekSentence(s.id)} className={cx('reading block w-full rounded-md px-2 py-1.5 text-left', s.id === snapshot.sentenceId ? 'text-2xl! text-text' : 'text-text-3 hover:text-text-2')}>
            {s.text}
          </button>
        ))}
      </div>

      <div className="safe-bottom border-t border-line pb-4 pt-3">
        {snapshot.silent && <p className="mb-2 text-sm text-warning">This browser has no voice for the demo, so captions advance silently.</p>}
        <input type="range" aria-label="Seek" className="w-full accent-[var(--accent)]" min={0} max={snapshot.durationMs} value={snapshot.positionMs} onChange={(e) => player.seek(Number(e.target.value))} />
        <div className="flex justify-between text-sm tabular-nums text-text-3">
          <span>{clock(snapshot.positionMs)}</span>
          <span>{clock(snapshot.durationMs)}</span>
        </div>
        <div className="mt-2 flex justify-center"><Transport large /></div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <SpeedSelect />
          <label className="flex items-center gap-1 text-sm text-text-2">
            <Moon aria-hidden className="size-4" />
            <span className="sr-only">Sleep timer</span>
            <select className="min-h-9 rounded-md border border-line bg-surface px-1 max-md:min-h-11" value={sleepMinutes ?? ''} onChange={(e) => setSleep(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Sleep: off</option>
              {[5, 15, 30, 45].map((m) => <option key={m} value={m}>{m} min</option>)}
            </select>
          </label>
          <Button
            variant="primary"
            onClick={() => {
              resume.current = snapshot.playing
              player.pause()
              setAsking(true)
            }}
          >
            <MessageCircleQuestion aria-hidden className="size-4" /> Ask about this
          </Button>
        </div>
      </div>

      <Modal side="bottom" open={asking} onClose={closeAsk} title="Ask about this">
        <div className="flex h-full flex-col">
          <TutorPanel documentId={lesson.document_id} lessonId={lesson.id} sentenceId={snapshot.sentenceId} />
          <div className="border-t border-line p-3">
            <Button className="w-full" onClick={closeAsk}>Back to the lesson, same spot</Button>
          </div>
        </div>
      </Modal>

      <Modal open={list} onClose={() => setList(false)} title="Chapters and history">
        {outline.data?.chapters.map((c) => (
          <section key={c.id} className="mb-4">
            <h3 className="text-sm font-semibold text-text-3">{c.title}</h3>
            {c.lessons.map((l) => (
              <button key={l.id} type="button" onClick={() => { setList(false); void navigate(`/app/listen/${l.id}`, { replace: true }) }} className={cx('flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-2 text-left hover:bg-hover', l.id === lesson.id && 'bg-accent-soft')}>
                <span>{l.title}</span>
                <span className="text-sm text-text-3">{l.minutes} min</span>
              </button>
            ))}
          </section>
        ))}
        <h3 className="mt-6 text-sm font-semibold text-text-3">Recently played</h3>
        <ul>
          {history.map((h) => (
            <li key={h.lesson_id} className="flex justify-between gap-3 py-1 text-sm"><span>{h.title}</span><span className="text-text-3">{relative(h.at)}</span></li>
          ))}
        </ul>
      </Modal>
    </main>
  )
}
