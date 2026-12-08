import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, BookOpen, Clapperboard, ChevronDown, Hand, Headphones, MessageSquare, Mic, MicOff, Pause, Play, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api, type VoiceState } from '@/api'
import { courseTitle } from '@/components/course'
import { useTitle } from '@/components/hooks'
import { Button, ButtonLink, cx, IconButton, Spinner } from '@/components/ui'
import { useMe } from '@/app/session'
import { VoiceIndicator } from '@/features/voice/VoiceIndicator'
import { ChatSheet, Grip, useSheet } from './ChatSheet'
import { Composer } from './Composer'
import { Reader } from './Reader'
import { prefetchVoiceModels, useClass, type Caption, type Mode } from './useClass'

const GOALS = [
  { id: 'understand', label: 'Really understand it', hint: 'Slow, with examples' },
  { id: 'exam', label: 'Pass an exam', hint: 'What gets asked' },
  { id: 'interview', label: 'Interview or viva', hint: 'Say it out loud' },
  { id: 'revise', label: 'Quick revision', hint: 'Only the essentials' },
]
const LEVELS = [
  { id: 'new', label: 'New to me' },
  { id: 'some', label: 'Know a little' },
  { id: 'strong', label: 'Know it well' },
]

/** The tutor's speed: tap to open, drag to change; it changes while the tutor is talking. */
function SpeedControl({ speed, onChange, className }: { speed: number; onChange: (v: number) => void; className?: string }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  return (
    <div ref={box} className={cx('relative', className)}>
      <button
        type="button"
        aria-label={`Tutor speed ${speed}×`}
        aria-expanded={open}
        title="Tutor speed"
        onClick={() => setOpen(!open)}
        className={cx('min-h-10 min-w-14 rounded-md px-2 text-sm font-medium tabular-nums hover:bg-hover hover:text-text', open ? 'bg-accent-soft text-accent-text' : 'text-text-2')}
      >
        {speed}×
      </button>
      {open && (
        <div className="absolute bottom-full right-0 z-30 mb-2 w-64 rounded-xl border border-line bg-surface p-4 shadow-float">
          <p className="flex items-baseline justify-between text-sm">
            <span className="font-medium">Speed</span>
            <span className="font-semibold tabular-nums">{speed.toFixed(2)}×</span>
          </p>
          <input
            type="range"
            min={0.75}
            max={2}
            step={0.05}
            value={speed}
            autoFocus
            aria-label="Tutor speed"
            onChange={(e) => onChange(Number(e.target.value))}
            className="mt-2 h-8 w-full cursor-pointer touch-none accent-[var(--accent)]"
          />
          <div className="flex justify-between text-xs tabular-nums text-text-3">
            <span>0.75×</span>
            <button type="button" onClick={() => onChange(1)} className="rounded px-2 underline underline-offset-2 hover:text-text">Normal</button>
            <span>2×</span>
          </div>
        </div>
      )}
    </div>
  )
}

const STATUS: Record<Mode, [string, string]> = {
  setup: ['', ''],
  connecting: ['Getting ready', 'A few seconds'],
  thinking: ['Thinking', 'Preparing what to say'],
  teaching: ['Teaching', 'Talk to interrupt'],
  answering: ['Answering', 'Talk to interrupt'],
  your_turn: ['Your turn', 'Ask, or say “go on”'],
  listening: ['Listening', 'Ask your question'],
  paused: ['Paused', 'Say “continue” when ready'],
  done: ['Class complete', ''],
  time_limit: ['Out of tutor time', ''],
}
const RING: Partial<Record<Mode, VoiceState>> = { teaching: 'speaking', answering: 'speaking', your_turn: 'listening', listening: 'listening', thinking: 'thinking', connecting: 'connecting', paused: 'paused' }

/** "Back in 2:41", ticking every second. */
function BreakCountdown({ ends }: { ends: number }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const left = Math.max(0, Math.round((ends - now) / 1000))
  const h = Math.floor(left / 3600)
  const m = Math.floor((left % 3600) / 60)
  const s = String(left % 60).padStart(2, '0')
  return <>I’ll check in {h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`}</>
}

function Choice({ selected, onClick, label, hint }: { selected: boolean; onClick: () => void; label: string; hint?: string }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cx(
        'rounded-lg border px-4 py-3 text-left transition-all',
        selected ? 'border-accent bg-accent-soft text-accent-text ring-1 ring-accent' : 'border-line bg-surface hover:border-line-strong',
      )}
    >
      <span className="block text-[15px] font-medium">{label}</span>
      {hint && <span className={cx('mt-0.5 block text-sm', selected ? 'text-accent-text/80' : 'text-text-3')}>{hint}</span>}
    </button>
  )
}

function Conversation({ captions, className }: { captions: Caption[]; className?: string }) {
  const log = useRef<HTMLOListElement>(null)
  const opened = useRef(false)
  useEffect(() => {
    // Next frame: in the phone sheet the list has no height until the sheet is on screen.
    const frame = requestAnimationFrame(() => {
      log.current?.scrollTo({ top: log.current.scrollHeight, behavior: opened.current ? 'smooth' : 'auto' })
      opened.current = true
    })
    return () => cancelAnimationFrame(frame)
  }, [captions.length])
  return (
    <ol ref={log} className={cx('scroll-thin min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-[15px] leading-relaxed', className)}>
      {!captions.length && <li className="py-8 text-center text-sm text-text-3">What you and the tutor say appears here.</li>}
      {captions.map((c) => (
        <li key={c.id} className={c.role === 'student' ? 'ml-8 whitespace-pre-line rounded-2xl rounded-br-md bg-accent px-3.5 py-2 text-on-accent' : 'mr-4 text-text-2'}>
          {c.text}
        </li>
      ))}
    </ol>
  )
}

export default function Classroom() {
  const { documentId = '', lessonId = '' } = useParams()
  const outline = useQuery({ queryKey: ['outline', documentId], queryFn: () => api.outline(documentId) })
  const title = outline.data?.chapters.flatMap((c) => c.lessons).find((l) => l.id === lessonId)?.title ?? 'Class'
  useTitle(title)
  const room = useClass(documentId, lessonId)
  const me = useMe()
  useEffect(prefetchVoiceModels, [])
  const [goal, setGoal] = useState('understand')
  const [level, setLevel] = useState('new')
  const [brief, setBrief] = useState('')
  const chat = useSheet() // phones: the conversation slides up from the bottom
  const [pointsOpen, setPointsOpen] = useState(false)
  const course = useQuery({ queryKey: ['document', documentId], queryFn: () => api.document(documentId) })
  useEffect(() => { // what they asked for last time on this course
    const d = course.data
    if (!d) return
    if (d.goal && GOALS.some((g) => g.id === d.goal)) setGoal(d.goal)
    if (d.level && LEVELS.some((l) => l.id === d.level)) setLevel(d.level)
    if (d.brief) setBrief(d.brief)
  }, [course.data])
  const { mode, ask } = room
  const live = !['setup', 'done', 'time_limit'].includes(mode)
  const talking = mode === 'teaching' || mode === 'answering'

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || (e.target as HTMLElement).closest('input, textarea, button')) return
      if (talking) {
        e.preventDefault()
        ask()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [talking, ask])

  const spoken = [...room.captions].reverse().find((c) => c.role === 'tutor')
  const board = room.board
  const hint = !room.micOn ? 'Microphone off: tap Ask or type'
    : mode === 'paused' && room.breakEnds ? <BreakCountdown ends={room.breakEnds} />
    : room.noisy && talking ? (room.voiceKnown ? 'Noisy here: I only stop for your voice' : 'Noisy here: tap Ask to stop me')
    : STATUS[mode][1]

  return (
    <main id="main" className="flex h-dvh flex-col bg-bg">
      <header className="safe-top relative z-10 border-b border-line bg-surface">
        <div className="flex h-14 items-center gap-2 px-2 md:px-4">
          <Link to={`/app/documents/${documentId}`} aria-label="Back to the course" className="flex size-10 items-center justify-center rounded-full text-text-2 hover:bg-hover">
            <ArrowLeft aria-hidden className="size-5" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[15px] font-semibold leading-tight">{title}</h1>
            <p className="truncate text-xs text-text-3">
              {board && live ? `Part ${board.index + 1} of ${room.titles.length}` : course.data ? courseTitle(course.data.title) : ' '}
            </p>
          </div>
          <ButtonLink size="sm" variant="ghost" to={`/app/learn/${documentId}/${lessonId}`} className="max-sm:px-2.5" aria-label="Notes">
            <BookOpen aria-hidden className="size-4" /><span className="max-sm:hidden">Notes</span>
          </ButtonLink>
          {live && <Button size="sm" onClick={room.end}>End</Button>}
        </div>
        {live && !!room.titles.length && (
          <nav aria-label="Parts of this class" className="absolute inset-x-0 bottom-0 flex h-[3px] gap-0.5">
            {room.titles.map((t, i) => (
              <button
                key={i}
                type="button"
                onClick={() => room.goto(i)}
                title={`Part ${i + 1}: ${t}`}
                aria-label={`Go to part ${i + 1}: ${t}`}
                aria-current={board?.index === i}
                className={cx('h-full flex-1 transition-colors', i <= (board?.index ?? -1) ? 'bg-accent' : 'bg-line hover:bg-line-strong')}
              />
            ))}
          </nav>
        )}
      </header>

      {mode === 'setup' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 overflow-y-auto">
            <div className="mx-auto max-w-xl px-5 pb-6 pt-8 md:pt-14">
              <p className="text-sm font-medium text-accent-text">Before we start</p>
              <h2 className="mt-1 text-[28px] font-semibold leading-tight tracking-tight">What is this for?</h2>
              <p className="mt-2 text-text-2">I’ll teach it differently depending on your answer.</p>
              <div className="mt-6 grid grid-cols-2 gap-2.5">
                {GOALS.map((g) => <Choice key={g.id} selected={goal === g.id} onClick={() => setGoal(g.id)} label={g.label} hint={g.hint} />)}
              </div>
              <h3 className="mt-8 font-semibold">How well do you know it?</h3>
              <div className="mt-3 grid grid-cols-3 gap-2.5">
                {LEVELS.map((l) => <Choice key={l.id} selected={level === l.id} onClick={() => setLevel(l.id)} label={l.label} />)}
              </div>
              <label className="mt-8 block">
                <span className="font-semibold">Anything specific? <span className="font-normal text-text-3">Optional</span></span>
                <textarea
                  rows={3}
                  value={brief}
                  onChange={(e) => setBrief(e.target.value)}
                  className="mt-3 w-full rounded-lg border border-line bg-surface px-3.5 py-3 leading-relaxed placeholder:text-text-3 focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                  placeholder="For example: I’m preparing for an interview. Explain a few topics, then ask me to explain them back, correct my mistakes, and carry on."
                />
              </label>
              <div className="mt-6 flex gap-3 rounded-lg bg-sunken p-4 text-sm text-text-2">
                <Headphones aria-hidden className="mt-0.5 size-4 shrink-0 text-accent" />
                <p>
                  Interrupt any time by just talking. I learn your voice as we go, so people around you won’t stop me. Headphones work best.
                  {room.voiceKnown && <> <button type="button" onClick={room.forgetVoice} className="underline underline-offset-2">Forget my voice</button></>}
                </p>
              </div>
              {room.error && <p role="alert" className="mt-4 rounded-lg bg-error-soft p-3 text-sm text-error">{room.error}</p>}
            </div>
          </div>
          <div className="safe-bottom border-t border-line bg-surface p-4 md:border-0 md:bg-transparent md:pb-10 md:pt-0">
            <div className="mx-auto max-w-xl">
              <Button variant="primary" size="lg" className="w-full" onClick={() => { void room.start(goal, level, brief.trim(), me.data?.profile.playback_speed ?? 1) }}>
                <Play aria-hidden className="size-4" /> Start the class
              </Button>
            </div>
          </div>
        </div>
      ) : mode === 'done' || mode === 'time_limit' ? (
        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-xl px-5 py-10 md:py-16">
            <span className="flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent"><Sparkles aria-hidden className="size-6" /></span>
            <h2 className="mt-4 text-[28px] font-semibold tracking-tight">{STATUS[mode][0]}</h2>
            {room.summary ? <p className="mt-3 text-lg leading-relaxed text-text-2">{room.summary.text}</p> : mode === 'done' && <p className="mt-3 text-text-2">Nicely done. See what to go over again.</p>}
            {!!room.summary?.topics_to_revise.length && (
              <div className="mt-6 rounded-lg border border-line bg-surface p-5">
                <h3 className="font-semibold">Worth another look</h3>
                <ul className="mt-3 space-y-2 text-text-2">
                  {room.summary.topics_to_revise.map((t) => <li key={t} className="flex gap-3"><span aria-hidden className="mt-2.5 size-1.5 shrink-0 rounded-full bg-accent" />{t}</li>)}
                </ul>
              </div>
            )}
            <div className="mt-8 grid gap-2 sm:grid-cols-2">
              {mode === 'done' && !room.summary && <Button variant="primary" onClick={room.end} className="sm:col-span-2">See my summary</Button>}
              {mode === 'time_limit' && <ButtonLink variant="primary" to="/app/upgrade" className="sm:col-span-2">Get more tutor time</ButtonLink>}
              <ButtonLink to={`/app/recap/${documentId}?view=recap`} className="sm:col-span-2">
                <Clapperboard aria-hidden className="size-4" /> Watch a video of it
              </ButtonLink>
              <ButtonLink to={`/app/quiz?document=${documentId}`}>Test me on it</ButtonLink>
              <ButtonLink to={`/app/documents/${documentId}`}>Back to the course</ButtonLink>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="grid min-h-0 flex-1 md:grid-cols-[minmax(0,1fr)_minmax(300px,360px)]">
            <section aria-label="Your material" className="flex min-h-0 flex-col">
              {board ? (
                <div key={board.index} className="border-b border-line bg-surface/60 px-4 py-3 md:px-10">
                  <div className="mx-auto w-full max-w-2xl">
                    <div className="flex items-start gap-3">
                      <h2 className="min-w-0 flex-1 text-lg font-semibold leading-snug md:text-xl">{board.title}</h2>
                      {!!board.points.length && (
                        <button type="button" aria-expanded={pointsOpen} onClick={() => setPointsOpen(!pointsOpen)} className="flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-text-3 hover:bg-hover md:hidden">
                          Key points <ChevronDown aria-hidden className={cx('size-3.5 transition-transform', pointsOpen && 'rotate-180')} />
                        </button>
                      )}
                    </div>
                    <ul className={cx('mt-2 flex-wrap gap-x-5 gap-y-1 text-sm text-text-2', pointsOpen ? 'flex' : 'hidden md:flex')}>
                      {board.points.map((p) => (
                        <li key={p} className="flex items-center gap-2"><span aria-hidden className="size-1.5 shrink-0 rounded-full bg-accent" />{p}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              ) : (
                <p role="status" className="flex items-center gap-2.5 border-b border-line px-4 py-3 text-sm text-text-3 md:px-10"><Spinner /> Planning your class…</p>
              )}
              {room.source.blocks.length || room.added.length ? (
                <Reader documentId={documentId} blocks={room.source.blocks} photos={room.source.photos} added={room.added} current={room.current} />
              ) : (
                <div className="flex flex-1 items-center justify-center p-8 text-center text-text-3">
                  {board ? <ul className="max-w-md space-y-3 text-left text-lg text-text-2">{board.points.map((p) => <li key={p} className="flex gap-3"><span aria-hidden className="mt-2.5 size-1.5 shrink-0 rounded-full bg-accent" />{p}</li>)}</ul> : <Spinner className="size-6" />}
                </div>
              )}
              <p aria-live="polite" className="reading hidden min-h-[52px] border-t border-line bg-surface px-10 py-3 text-[17px] leading-relaxed text-text md:block">
                <span className="mx-auto block w-full max-w-2xl">{spoken?.text ?? ''}</span>
              </p>
            </section>
            <aside aria-label="Conversation" className="hidden min-h-0 flex-col border-l border-line bg-surface md:flex">
              <h2 className="flex h-11 items-center border-b border-line px-4 text-sm font-semibold">Conversation</h2>
              <Conversation captions={room.captions} />
              <Composer onAsk={room.type} onShare={room.share} />
            </aside>
          </div>

          <footer className="safe-bottom border-t border-line bg-surface">
            {room.error && <p role="alert" className="bg-error-soft px-4 py-2 text-sm text-error">{room.error}</p>}
            <div {...chat.handlers} className="touch-none select-none md:hidden">
              <Grip label="Show the conversation" onPress={() => chat.setOpen(true)} />
            </div>
            <div {...chat.handlers} className="flex touch-none select-none items-center gap-2 border-b border-line pb-1.5 pl-4 pr-2 md:hidden">
              <p aria-hidden className="reading min-w-0 flex-1"><span className="line-clamp-2 block max-h-[2.75em] overflow-hidden text-[15px] leading-[1.375] text-text">{spoken?.text ?? ' '}</span></p>
              <SpeedControl speed={room.speed} onChange={room.setSpeed} className="shrink-0" />
            </div>
            <div className="mx-auto flex max-w-5xl items-center gap-2 px-3 py-2.5 md:gap-4 md:px-6 md:py-3">
              <div role="status" {...chat.handlers} className="flex min-w-0 flex-1 touch-none select-none items-center gap-3">
                <VoiceIndicator state={RING[mode] ?? 'listening'} getLevel={room.getLevel} size={40} />
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold leading-tight">{mode === 'paused' && room.breakEnds ? 'On a break' : STATUS[mode][0]}</p>
                  <p className="truncate text-xs text-text-3 md:text-sm">{hint}</p>
                </div>
              </div>
              <IconButton label="Conversation" onClick={() => chat.setOpen(true)} className="relative md:hidden">
                <MessageSquare aria-hidden className="size-5" />
                {!!room.captions.length && <span aria-hidden className="absolute right-1.5 top-1.5 size-2 rounded-full bg-accent" />}
              </IconButton>
              <SpeedControl speed={room.speed} onChange={room.setSpeed} className="hidden md:block" />
              {room.micOn && (
                <IconButton label={room.muted ? 'Unmute microphone' : 'Mute microphone'} active={room.muted} onClick={room.toggleMute}>
                  {room.muted ? <MicOff aria-hidden className="size-5" /> : <Mic aria-hidden className="size-5" />}
                </IconButton>
              )}
              {talking ? (
                <>
                  <IconButton label="Pause" onClick={room.pause}><Pause aria-hidden className="size-5" /></IconButton>
                  <Button variant="primary" onClick={ask} className="px-5"><Hand aria-hidden className="size-4" /> Ask</Button>
                </>
              ) : (mode === 'your_turn' || mode === 'listening' || mode === 'paused') ? (
                <Button variant={mode === 'paused' ? 'primary' : 'secondary'} onClick={room.resume} className="px-5"><Play aria-hidden className="size-4" /> Continue</Button>
              ) : null}
            </div>
          </footer>
          <ChatSheet sheet={chat} title="Conversation">
            <Conversation captions={room.captions} />
            <Composer onAsk={(t) => { room.type(t); chat.setOpen(false) }} onShare={(...a) => { room.share(...a); chat.setOpen(false) }} />
          </ChatSheet>
        </>
      )}
    </main>
  )
}
