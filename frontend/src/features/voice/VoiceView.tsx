import { Check, Keyboard, Mic, MicOff, Pause, PhoneOff, Play, Repeat2, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Citation, VoiceMode, VoiceParams, VoiceState } from '@/api'
import { api } from '@/api'
import { Button, ButtonLink, cx, ErrorState, IconButton, inputClass } from '@/components/ui'
import { LimitContent } from '@/features/billing/LimitContent'
import { useVoiceSession, type Line } from './useVoiceSession'
import { VoiceIndicator } from './VoiceIndicator'

const LABEL: Record<VoiceState, string> = {
  connecting: 'Connecting…',
  listening: 'Listening. Just talk.',
  thinking: 'Thinking…',
  speaking: 'Speaking. Talk or tap to interrupt.',
  paused: 'Paused',
  interrupted: 'Go ahead, I stopped.',
  reconnecting: 'Reconnecting. Your place is saved.',
  mic_blocked: 'Microphone blocked',
  time_limit: 'Tutor time used up',
  ended: 'Session ended',
}

interface Props extends VoiceParams {
  compact?: boolean
  title: string
  onClose: () => void
  onCitation?: (c: Citation) => void
  onExpand?: ReactNode
}

export function VoiceView({ compact, title, onClose, onCitation, onExpand, ...params }: Props) {
  const v = useVoiceSession(params)
  const [typing, setTyping] = useState(false)
  const [showTranscript, setShowTranscript] = useState(false)
  const [draft, setDraft] = useState('')
  const [slow, setSlow] = useState(false)
  const log = useRef<HTMLDivElement>(null)
  const last = v.lines[v.lines.length - 1]
  const mode: VoiceMode = params.mode
  const over = v.state === 'ended' || v.state === 'time_limit'

  useEffect(() => {
    setSlow(false)
    if (v.state !== 'thinking') return
    const timer = window.setTimeout(() => setSlow(true), 3500)
    return () => window.clearTimeout(timer)
  }, [v.state])
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight })
  }, [v.lines, showTranscript])

  const send = () => {
    if (!draft.trim()) return
    v.sendText(draft.trim())
    setDraft('')
  }

  const status = slow ? 'Still working on it…' : LABEL[v.state]

  return (
    <section aria-label={mode === 'oral_check' ? 'Oral check' : 'Voice tutor'} className={cx('flex min-h-0 flex-col', compact ? 'border-t border-accent bg-surface' : 'h-dvh safe-top bg-bg')}>
      <header className={cx('flex items-center gap-2', compact ? 'pl-4 pr-1' : 'mx-auto w-full max-w-3xl px-4 py-2')}>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-accent-text">{mode === 'oral_check' ? 'Oral check' : 'Voice tutor'}</p>
          {!compact && <h1 className="truncate text-sm text-text-3">{title}</h1>}
        </div>
        {onExpand}
        {!compact && !over && (
          <Button size="sm" variant="ghost" aria-pressed={showTranscript} onClick={() => setShowTranscript(!showTranscript)}>
            {showTranscript ? 'Hide transcript' : 'Transcript'}
          </Button>
        )}
        <IconButton label="Close voice tutor" onClick={onClose}>
          <X className="size-5" />
        </IconButton>
      </header>

      <div className={cx('mx-auto flex w-full min-w-0 flex-col', compact ? 'px-4 pb-3' : 'scroll-thin min-h-0 max-w-3xl flex-1 overflow-y-auto px-5')}>
        {v.error && <ErrorState error={new Error(v.error)} retry={v.restart} />}

        {v.state === 'ended' && v.summary ? (
          <div className={cx('animate-[rise_0.3s_ease-out]', compact ? 'max-h-56 overflow-y-auto' : 'py-8')}>
            <h2 className={compact ? 'font-semibold' : 'text-3xl font-semibold'}>Session summary</h2>
            <p className={cx('mt-2 text-text-2', !compact && 'reading')}>{v.summary.text}</p>
            <h3 className="mt-6 text-sm font-semibold">Topics covered</h3>
            <ul className="mt-1">
              {v.summary.topics_covered.map((t) => (
                <li key={t} className="flex gap-2 py-1"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />{t}</li>
              ))}
            </ul>
            <h3 className="mt-4 text-sm font-semibold">To revise</h3>
            {v.summary.topics_to_revise.length ? (
              <ul className="mt-1">
                {v.summary.topics_to_revise.map((t) => <li key={t} className="py-1 text-warning">{t}</li>)}
              </ul>
            ) : <p className="text-text-2">Nothing flagged this time.</p>}
            <div className="mt-6 flex flex-wrap gap-2">
              <Button variant="primary" onClick={onClose}>Done</Button>
              {mode === 'conversation' && params.lesson_id && !compact && (
                <ButtonLink to={`/app/voice/${params.document_id}?lesson=${params.lesson_id}&mode=oral_check`}>Take an oral check</ButtonLink>
              )}
              <Button onClick={v.restart}>Talk again</Button>
            </div>
          </div>
        ) : v.state === 'time_limit' ? (
          <div className="py-4">
            <h2 className="mb-2 text-xl font-semibold">Tutor time used up</h2>
            <LimitContent />
          </div>
        ) : showTranscript ? (
          <Transcript lines={v.lines} log={log} />
        ) : (
          <div className={cx('flex items-center', compact ? 'gap-4' : 'flex-1 flex-col justify-center gap-6 py-4')}>
            <button type="button" aria-label={v.state === 'speaking' ? 'Interrupt the tutor' : status} disabled={v.state !== 'speaking'} onClick={v.interrupt} className="shrink-0 cursor-pointer rounded-full disabled:cursor-default">
              <VoiceIndicator state={v.state} getLevel={v.getLevel} size={compact ? 72 : 240} />
            </button>
            <div className={cx('min-w-0', !compact && 'w-full text-center')}>
              <p role="status" className="text-sm font-medium text-text-3">{status}</p>
              {v.state === 'mic_blocked' ? (
                <div className="mt-2">
                  <p className="mx-auto max-w-md text-text-2">Allow microphone access in your browser’s address bar, then try again. Or type your questions instead.</p>
                  <div className={cx('mt-3 flex flex-wrap gap-2', !compact && 'justify-center')}>
                    <Button variant="primary" onClick={v.restart}>Try again</Button>
                    <Button onClick={() => setTyping(true)}>Type instead</Button>
                  </div>
                </div>
              ) : (
                /* Captions for everything spoken. */
                <p aria-live="polite" className={cx('mt-2 break-words font-serif', compact ? 'line-clamp-3 text-base' : 'mx-auto min-h-24 max-w-xl text-xl md:text-2xl', last?.role === 'student' && 'text-text-2 italic')}>
                  {last && <span className="sr-only">{last.role === 'student' ? 'You: ' : 'Tutor: '}</span>}
                  {last?.text}
                  {v.state === 'thinking' && (
                    <span aria-hidden className="ml-2 inline-flex gap-1">
                      {[0, 1, 2].map((i) => <span key={i} className="inline-block size-1.5 animate-[think_1.1s_ease-in-out_infinite] rounded-full bg-accent" style={{ animationDelay: `${i * 0.16}s` }} />)}
                    </span>
                  )}
                </p>
              )}
              {last?.verdict && <Verdict verdict={last.verdict} />}
              {v.citation && onCitation && (
                <button type="button" title={v.citation.quote} onClick={() => onCitation(v.citation!)} className="mt-2 min-h-8 rounded-sm border border-line-strong px-2 text-sm font-semibold hover:bg-accent-soft">
                  See p. {v.citation.page}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {!over && (
        <footer className={cx('safe-bottom mx-auto w-full max-w-3xl', compact ? 'px-2 pb-1' : 'px-4 pb-3')}>
          {typing && (
            <form className="mb-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); send() }}>
              <input autoFocus aria-label="Type to your tutor" className={inputClass} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Type your question or answer" />
              <Button type="submit" variant="primary">Send</Button>
            </form>
          )}
          <div className={cx('flex items-center justify-center', compact ? 'gap-1' : 'gap-3')}>
            <IconButton label={v.muted ? 'Unmute microphone' : 'Mute microphone'} aria-pressed={v.muted} active={v.muted} onClick={v.toggleMute}>
              {v.muted ? <MicOff className="size-5" /> : <Mic className="size-5" />}
            </IconButton>
            <IconButton label="Repeat last answer" onClick={v.repeat}><Repeat2 className="size-5" /></IconButton>
            <IconButton label={v.state === 'paused' ? 'Resume' : 'Pause'} onClick={v.togglePause}>
              {v.state === 'paused' ? <Play className="size-5" /> : <Pause className="size-5" />}
            </IconButton>
            <IconButton label="Switch to typing" aria-pressed={typing} active={typing} onClick={() => setTyping(!typing)}><Keyboard className="size-5" /></IconButton>
            <Button variant="danger" onClick={v.end}><PhoneOff aria-hidden className="size-4" /> End</Button>
          </div>
          {api.isMock && !compact && (
            <details className="mt-2 text-center text-sm text-text-3">
              <summary className="cursor-pointer py-1">Simulated session: your microphone is not used</summary>
              <div className="flex flex-wrap justify-center gap-1 pt-1">
                {(['mic_blocked', 'reconnecting', 'time_limit'] as const).map((s) => (
                  <Button key={s} size="sm" onClick={() => v.demoForce?.(s)}>Preview {s.replace('_', ' ')}</Button>
                ))}
              </div>
            </details>
          )}
        </footer>
      )}
    </section>
  )
}

function Verdict({ verdict }: { verdict: NonNullable<Line['verdict']> }) {
  return (
    <dl className="mx-auto mt-3 max-w-xl animate-[rise_0.3s_ease-out] rounded-md border border-line bg-surface p-3 text-left text-sm">
      <dt className="font-semibold text-success">What was right</dt>
      <dd className="mb-2">{verdict.right}</dd>
      <dt className={cx('font-semibold', verdict.passed ? 'text-text-3' : 'text-warning')}>What was missing</dt>
      <dd>{verdict.missing}</dd>
      <dd className="mt-2 font-medium">{verdict.passed ? 'Marked as learned' : 'Marked for revision'}</dd>
    </dl>
  )
}

function Transcript({ lines, log }: { lines: Line[]; log: React.RefObject<HTMLDivElement | null> }) {
  return (
    <div ref={log} role="log" aria-label="Transcript" className="scroll-thin min-h-0 flex-1 space-y-4 overflow-y-auto py-4">
      {!lines.length && <p className="text-text-3">The transcript appears here as you talk.</p>}
      {lines.map((l) => (
        <div key={l.id}>
          <p className={cx('text-xs font-semibold', l.role === 'tutor' ? 'text-accent-text' : 'text-text-3')}>{l.role === 'tutor' ? 'Tutor' : 'You'}</p>
          <p className="break-words font-serif text-lg">{l.text}</p>
          {l.verdict && <Verdict verdict={l.verdict} />}
        </div>
      ))}
    </div>
  )
}
