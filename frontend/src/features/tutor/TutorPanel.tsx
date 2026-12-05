import { ArrowUp, BookOpen, Flag, Globe, Mic, RotateCw, Square } from 'lucide-react'
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { api, type Citation, type TutorIntent } from '@/api'
import { Button, cx, IconButton, Modal } from '@/components/ui'
import { useTutor, type AskOptions, type ChatTurn } from './useTutor'

const ACTIONS: { intent: TutorIntent; label: string }[] = [
  { intent: 'explain_simpler', label: 'Explain simpler' },
  { intent: 'example', label: 'Give an example' },
  { intent: 'why', label: 'Why does this happen?' },
  { intent: 'summarize_section', label: 'Summarize this section' },
  { intent: 'quiz_me', label: 'Quiz me on this' },
  { intent: 'what_next', label: 'What next?' },
]

export interface TutorHandle { ask(options: AskOptions): void }

interface Props {
  documentId: string
  lessonId: string | null
  sentenceId: string | null
  /** e.g. "Why cells need ATP · page 43" */
  context?: string
  conversationId?: string | null
  onCitation?: (citation: Citation) => void
  onVoice?: () => void
  handle?: Ref<TutorHandle>
}

export function Answer({ turn, onCitation }: { turn: Pick<ChatTurn, 'parts' | 'citations' | 'notCovered'>; onCitation?: (c: Citation) => void }) {
  return (
    <div className="space-y-3">
      {turn.notCovered && <p className="rounded-md bg-warning-soft px-3 py-2 text-sm font-medium text-warning">Your material doesn’t cover this.</p>}
      {turn.parts.map((part, i) => (
        <section key={i}>
          <h4 className={cx('mb-1 flex items-center gap-1.5 text-xs font-semibold', part.source === 'material' ? 'text-accent-text' : 'text-text-3')}>
            {part.source === 'material' ? <BookOpen aria-hidden className="size-3.5" /> : <Globe aria-hidden className="size-3.5" />}
            {part.source === 'material' ? 'From your material' : 'General knowledge'}
          </h4>
          <p className={cx('whitespace-pre-line break-words', part.source === 'general' && 'rounded-md border border-dashed border-line-strong p-2.5 text-text-2')}>{part.text}</p>
        </section>
      ))}
      {turn.citations.length > 0 && (
        <ul aria-label="Page references" className="flex flex-wrap gap-1.5">
          {turn.citations.map((c, i) => (
            <li key={i}>
              <button type="button" title={c.quote} onClick={() => onCitation?.(c)} disabled={!onCitation} className="min-h-7 rounded-sm border border-line-strong px-2 text-xs font-semibold tabular-nums hover:bg-accent-soft disabled:cursor-default max-md:min-h-9">
                p. {c.page}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function TutorPanel({ documentId, lessonId, sentenceId, context, conversationId = null, onCitation, onVoice, handle }: Props) {
  const { turns, ask, stop, busy, markReported } = useTutor(documentId, lessonId, sentenceId, conversationId)
  const [draft, setDraft] = useState('')
  const [reporting, setReporting] = useState<ChatTurn | null>(null)
  const [reason, setReason] = useState('')
  const end = useRef<HTMLDivElement>(null)

  useImperativeHandle(handle, () => ({ ask: (o) => void ask(o) }), [ask])
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [turns])

  const submit = () => {
    const text = draft.trim()
    if (!text) return
    setDraft('')
    void ask({ intent: 'ask', text })
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {context && <p className="truncate border-b border-line px-4 py-2 text-sm text-text-3">Following: {context}</p>}
      <div className="scroll-thin min-h-0 flex-1 space-y-6 overflow-y-auto p-4" role="log" aria-label="Conversation with your tutor">
        {!turns.length && <p className="text-text-2">I’m following this lesson with you. Ask me anything about it, or pick one of the prompts below.</p>}
        {turns.map((t) => (
          <article key={t.key} className="space-y-3">
            <p className="ml-6 w-fit max-w-full justify-self-end break-words rounded-lg bg-sunken px-3 py-2 font-medium">{t.question}</p>
            <div className="border-l-2 border-accent pl-3" aria-busy={t.status === 'thinking' || t.status === 'streaming'}>
              {t.status === 'thinking' && <p role="status" className="text-text-3">Checking your material…</p>}
              <Answer turn={t} onCitation={onCitation} />
              {t.status === 'stopped' && <p className="mt-2 text-sm text-text-3">Stopped.</p>}
              {t.status === 'error' && <p role="alert" className="mt-2 text-error">{t.error}</p>}
              {(t.status === 'done' || t.status === 'stopped' || t.status === 'error') && (
                <div className="mt-2 flex flex-wrap gap-1">
                  <Button size="sm" variant="ghost" onClick={() => void ask({ intent: t.intent, text: t.question, selection: t.selection }, t.key)}>
                    <RotateCw aria-hidden className="size-3.5" /> Retry
                  </Button>
                  {t.messageId && (t.reported ? <span role="status" className="self-center text-sm text-text-3">Reported. Thank you.</span> : (
                    <Button size="sm" variant="ghost" onClick={() => setReporting(t)}>
                      <Flag aria-hidden className="size-3.5" /> Report a wrong answer
                    </Button>
                  ))}
                </div>
              )}
            </div>
          </article>
        ))}
        <div ref={end} />
      </div>
      <div className="safe-bottom border-t border-line p-3">
        <div className="scroll-thin mb-2 flex gap-1.5 overflow-x-auto pb-1">
          {ACTIONS.map((a) => (
            <button key={a.intent} type="button" disabled={busy} onClick={() => void ask({ intent: a.intent, text: a.label })} className="min-h-8 shrink-0 rounded-full border border-line px-3 text-sm text-text-2 hover:border-accent hover:text-accent-text disabled:opacity-50 max-md:min-h-10">
              {a.label}
            </button>
          ))}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); submit() }} className="flex items-end gap-1 rounded-lg border border-line-strong bg-surface p-1 focus-within:border-accent">
          <textarea aria-label="Ask your tutor" rows={1} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit() } }} placeholder="Ask about this lesson" className="field-sizing-content max-h-32 min-h-10 min-w-0 flex-1 resize-none bg-transparent px-2 py-2 outline-none" />
          {onVoice && <IconButton label="Talk to your tutor" onClick={onVoice}><Mic className="size-5" /></IconButton>}
          {busy ? (
            <IconButton label="Stop answer" onClick={stop}><Square className="size-4" /></IconButton>
          ) : (
            <button type="submit" aria-label="Send" disabled={!draft.trim()} className="flex size-10 shrink-0 items-center justify-center rounded-md bg-accent text-on-accent disabled:opacity-40"><ArrowUp className="size-5" /></button>
          )}
        </form>
      </div>
      <Modal open={!!reporting} onClose={() => setReporting(null)} title="Report a wrong answer">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const t = reporting!
            void api.reportMessage(t.messageId!, reason).then(() => { markReported(t.key); setReporting(null); setReason('') })
          }}
        >
          <label className="block text-sm font-medium" htmlFor="report-reason">What was wrong? (optional)</label>
          <textarea id="report-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className="mt-1 w-full rounded-md border border-line-strong bg-surface p-2" />
          <div className="mt-3 flex justify-end"><Button type="submit" variant="primary">Send report</Button></div>
        </form>
      </Modal>
    </div>
  )
}
