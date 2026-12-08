import { useQuery } from '@tanstack/react-query'
import { Clapperboard, ArrowLeft, Check, ClipboardCheck, Layers, NotebookText, Pencil, Play, RotateCcw, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api, type Document, type LessonSummary, type ProcessingStage, type ProcessingStatus } from '@/api'
import { CourseArt, CourseThumb, courseTitle } from '@/components/course'
import { duration, errorText } from '@/components/format'
import { useTitle } from '@/components/hooks'
import { Badge, Button, ButtonLink, cx, ErrorState, Field, inputClass, Loading, ProgressBar, Spinner } from '@/components/ui'
import { queryClient } from '@/app/session'
import { UploadArea } from './UploadArea'

const STAGES: { stage: ProcessingStage; label: string }[] = [
  { stage: 'uploading', label: 'Uploading' },
  { stage: 'reading', label: 'Reading' },
  { stage: 'chapters', label: 'Finding chapters' },
  { stage: 'lesson_plan', label: 'Building the lesson plan' },
  { stage: 'ready', label: 'Ready' },
]
const PLAN_STAGES: Partial<Record<ProcessingStage, string>> = { reading: 'Reading your plan', chapters: 'Arranging chapters', lesson_plan: 'Researching and writing the lessons' }
const kindOf = (doc: Document) => (doc.from_plan ? 'Study plan' : (KIND[doc.kind] ?? doc.kind))
const KIND: Record<string, string> = { text: 'Pasted text', pdf: 'PDF', docx: 'Word', pptx: 'Slides', txt: 'Text', md: 'Markdown', image: 'Photos' }

export default function DocumentPlan() {
  const { documentId = '' } = useParams()
  const query = useQuery({ queryKey: ['document', documentId], queryFn: () => api.document(documentId), staleTime: 0 })
  const [live, setLive] = useState<ProcessingStatus | null>(null)
  const [run, setRun] = useState(0)
  const doc = query.data
  const status = live ?? doc?.status
  useTitle(doc ? courseTitle(doc.title) : 'Course')

  useEffect(() => {
    setLive(null)
    return api.documentEvents(documentId, (s) => {
      setLive(s)
      if (s.stage === 'ready' || s.stage === 'failed') void queryClient.invalidateQueries()
    })
  }, [documentId, run])

  if (query.error) return <ErrorState error={query.error} retry={() => void query.refetch()} />
  if (!doc || !status) return <Loading />

  return (
    <>
      <Link to="/app" className="inline-flex items-center gap-1.5 rounded-full py-1 pr-2 text-sm text-text-3 hover:text-text"><ArrowLeft aria-hidden className="size-4" /> Courses</Link>
      {doc.notice && <p className="mt-3 rounded-lg bg-warning-soft p-3 text-sm text-warning">{doc.notice}</p>}
      {status.scanned_pages && (
        <p className="mt-3 flex gap-3 rounded-lg bg-warning-soft p-3 text-sm text-warning">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span><Badge tone="warning">Beta</Badge> This has scanned or handwritten pages. Check anything important against the original.</span>
        </p>
      )}
      {status.stage === 'failed' ? (
        <div className="mt-6"><Heading doc={doc} meta={kindOf(doc)} /><div className="mt-6"><Failed doc={doc} status={status} onRetry={() => setRun((r) => r + 1)} /></div></div>
      ) : status.stage !== 'ready' ? (
        <div className="mt-6"><Heading doc={doc} meta={kindOf(doc)} /><div className="mt-8"><Processing status={status} fromPlan={doc.from_plan} /></div></div>
      ) : (
        <Plan doc={doc} />
      )}
    </>
  )
}

function Heading({ doc, meta }: { doc: Document; meta: string }) {
  return (
    <div className="flex items-center gap-4">
      <CourseThumb doc={doc} className="size-14 text-base" />
      <div className="min-w-0">
        <h1 className="break-words text-2xl font-semibold leading-tight tracking-tight">{courseTitle(doc.title)}</h1>
        <p className="mt-0.5 text-sm text-text-3">{meta}</p>
      </div>
    </div>
  )
}

function Processing({ status, fromPlan }: { status: ProcessingStatus; fromPlan?: boolean }) {
  const stages = fromPlan ? STAGES.map((s) => ({ ...s, label: PLAN_STAGES[s.stage] ?? s.label })) : STAGES
  const at = stages.findIndex((s) => s.stage === status.stage)
  return (
    <section aria-label="Preparing" className="max-w-md rounded-xl border border-line bg-surface p-6">
      <h2 className="font-semibold">Preparing your course</h2>
      <div className="mt-4"><ProgressBar value={status.percent / 100} label="Progress" /></div>
      <p className="mt-2 text-sm tabular-nums text-text-3" role="status">{stages[at]?.label} · {status.percent}%</p>
      <ol className="mt-5 space-y-3">
        {stages.map((s, i) => (
          <li key={s.stage} aria-current={i === at ? 'step' : undefined} className={cx('flex items-center gap-3 text-sm', i > at && 'text-text-3', i === at && 'font-medium')}>
            <span className="flex size-5 items-center justify-center">
              {i < at ? <Check aria-label="Done" className="size-4 text-success" /> : i === at ? <Spinner className="text-accent" /> : <span className="size-1.5 rounded-full bg-line-strong" />}
            </span>
            {s.label}
          </li>
        ))}
      </ol>
      <p className="mt-5 text-sm text-text-2">You can leave this page; it keeps going and the course will be on your home screen.</p>
    </section>
  )
}

function Failed({ doc, status, onRetry }: { doc: Document; status: ProcessingStatus; onRetry: () => void }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const code = status.error?.code ?? 'processing_failed'
  const titles = { password_protected: 'This file needs a password', too_large: 'This file is too large', too_many_pages: 'This file has too many pages', unsupported: 'This file type isn’t supported', processing_failed: 'Something went wrong preparing this' }
  const retry = (patch: { retry?: boolean; password?: string }) =>
    api.updateDocument(doc.id, patch).then((d) => { queryClient.setQueryData(['document', doc.id], d); onRetry() }).catch((e) => setError(errorText(e)))
  return (
    <section>
      <div role="alert" className="rounded-xl bg-error-soft p-4 text-error">
        <h2 className="font-semibold">{titles[code]}</h2>
        <p className="mt-1 text-sm">{status.error?.message}</p>
      </div>
      {code === 'password_protected' ? (
        <form className="mt-4 flex max-w-md flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void retry({ password }) }}>
          <div className="min-w-48 flex-1"><Field label="File password"><input type="password" autoComplete="off" required className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} /></Field></div>
          <Button type="submit" variant="primary">Unlock and continue</Button>
        </form>
      ) : code === 'processing_failed' ? (
        <Button variant="primary" className="mt-4" onClick={() => void retry({ retry: true })}><RotateCcw aria-hidden className="size-4" /> Try again</Button>
      ) : (
        <div className="mt-6"><UploadArea /></div>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-error">{error}</p>}
    </section>
  )
}

/** "What you want from this": shapes every class on this course; editable here. */
function Goal({ doc }: { doc: Document }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(doc.brief ?? '')
  const [saving, setSaving] = useState(false)
  const save = () => {
    setSaving(true)
    api.updateDocument(doc.id, { brief: text.trim() })
      .then((d) => { queryClient.setQueryData(['document', doc.id], d); setEditing(false) })
      .finally(() => setSaving(false))
  }
  return (
    <section aria-label="What you want from this" className="rounded-xl border border-line bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">What you want from this</h2>
        {!editing && (
          <button type="button" onClick={() => setEditing(true)} className="flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-text-3 hover:bg-hover hover:text-text">
            <Pencil aria-hidden className="size-3" /> {doc.brief ? 'Edit' : 'Add'}
          </button>
        )}
      </div>
      {editing ? (
        <div className="mt-2">
          <textarea rows={4} autoFocus value={text} onChange={(e) => setText(e.target.value)} className={cx(inputClass, 'py-2 text-sm leading-relaxed')} placeholder="For example: I’m preparing for an interview. Explain each topic, then ask me to explain it back and correct me." />
          <div className="mt-2 flex gap-2">
            <Button size="sm" variant="primary" busy={saving} onClick={save}>Save</Button>
            <Button size="sm" variant="ghost" onClick={() => { setEditing(false); setText(doc.brief ?? '') }}>Cancel</Button>
          </div>
        </div>
      ) : (
        <p className={cx('mt-1.5 text-sm leading-relaxed', doc.brief ? 'text-text-2' : 'text-text-3')}>
          {doc.brief || 'Tell the tutor how to teach this, for example for an exam or interview practice.'}
        </p>
      )}
    </section>
  )
}

function LessonRow({ lesson, n, next, href }: { lesson: LessonSummary; n: number; next: boolean; href: string }) {
  const learned = lesson.status === 'learned'
  return (
    <li>
      <Link to={href} className={cx('group flex items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-sunken md:px-5', next && 'bg-accent-soft/50')}>
        <span className={cx('flex size-8 shrink-0 items-center justify-center rounded-full text-sm tabular-nums',
          learned ? 'bg-success-soft text-success' : next ? 'bg-accent text-on-accent' : lesson.status === 'needs_revision' ? 'bg-warning-soft text-warning' : 'bg-sunken text-text-3')}>
          {learned ? <Check aria-label="Learned" className="size-4" /> : n}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium leading-snug">{lesson.title}</span>
          <span className="mt-0.5 block text-xs text-text-3">
            {lesson.minutes} min{lesson.status === 'needs_revision' ? ' · worth another look' : ''}{next ? ' · up next' : ''}
          </span>
        </span>
        <Play aria-hidden className="size-4 shrink-0 text-text-3 opacity-0 transition-opacity group-hover:opacity-100" />
      </Link>
    </li>
  )
}

/** A course made from topics has no document behind it: say where its notes came from. */
function PlanNote({ doc }: { doc: Document }) {
  const sources = doc.sources ?? []
  return (
    <div className="mt-4 rounded-xl border border-line bg-surface p-4 text-sm text-text-2">
      <p>Lysify wrote these lesson notes from your study plan{sources.length ? ', using the web' : ''}. AI can get things wrong, so check anything important.</p>
      {sources.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer font-medium">Web pages used ({sources.length})</summary>
          <ul className="mt-2 space-y-1">
            {sources.map((s) => <li key={s.url} className="truncate"><a href={s.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">{s.title || s.url}</a></li>)}
          </ul>
        </details>
      )}
    </div>
  )
}

function Plan({ doc }: { doc: Document }) {
  const outline = useQuery({ queryKey: ['outline', doc.id], queryFn: () => api.outline(doc.id) })
  if (outline.error) return <ErrorState error={outline.error} retry={() => void outline.refetch()} />
  if (!outline.data) return <Loading label="Opening the course" />
  const lessons = outline.data.chapters.flatMap((c) => c.lessons)
  const started = lessons.some((l) => l.status !== 'not_started')
  const target = (started ? doc.current_lesson_id : lessons[0]?.id) ?? lessons[0]?.id
  const done = lessons.filter((l) => l.status === 'learned').length
  const total = lessons.reduce((a, l) => a + l.minutes, 0)
  const tools = [
    { path: `recap/${doc.id}`, label: 'Video', icon: Clapperboard },
    { path: 'quiz', label: 'Quiz', icon: ClipboardCheck },
    { path: 'flashcards', label: 'Flashcards', icon: Layers },
    { path: 'summaries', label: 'Summaries', icon: NotebookText },
  ]
  let n = 0
  return (
    <>
      <header className="mt-4 overflow-hidden rounded-xl border border-line bg-surface md:grid md:grid-cols-[220px_1fr]">
        <CourseArt doc={doc} className="hidden md:block" />
        <div className="p-5 md:p-7">
          <div className="flex items-center gap-4">
            <CourseThumb doc={doc} className="size-14 text-base md:hidden" />
            <div className="min-w-0">
              <h1 className="break-words text-2xl font-semibold leading-tight tracking-tight md:text-[28px]">{courseTitle(doc.title)}</h1>
              <p className="mt-1 text-sm text-text-3">{kindOf(doc)} · {lessons.length} lessons · about {duration(total * 60)}</p>
            </div>
          </div>
          <div className="mt-5 flex items-center gap-3">
            <div className="flex-1"><ProgressBar value={lessons.length ? done / lessons.length : 0} label="Course progress" /></div>
            <span className="text-sm tabular-nums text-text-3">{done}/{lessons.length}</span>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            {target && (
              <ButtonLink variant="primary" size="lg" to={`/app/class/${doc.id}/${target}`} className="max-sm:w-full">
                <Play aria-hidden className="size-4" /> {started ? 'Continue class' : 'Start class'}
              </ButtonLink>
            )}
            <div className="flex gap-2 max-sm:grid max-sm:w-full max-sm:grid-cols-2">
              {tools.map(({ path, label, icon: Icon }) => (
                <ButtonLink key={path} variant="secondary" to={path.startsWith('recap') ? `/app/${path}` : `/app/${path}?document=${doc.id}`} className="max-sm:flex-1 max-sm:px-2 max-sm:text-xs">
                  <Icon aria-hidden className="size-4" /> {label}
                </ButtonLink>
              ))}
            </div>
          </div>
        </div>
      </header>

      {doc.from_plan && <PlanNote doc={doc} />}

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-6">
          {outline.data.chapters.map((chapter, ci) => (
            <section key={chapter.id}>
              <h2 className="mb-2.5 text-sm font-semibold text-text-2">
                <span className="font-normal text-text-3">Chapter {ci + 1} · </span>{chapter.title}
              </h2>
              <ol className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
                {chapter.lessons.map((l) => <LessonRow key={l.id} lesson={l} n={++n} next={l.id === target} href={`/app/class/${doc.id}/${l.id}`} />)}
              </ol>
            </section>
          ))}
        </div>
        <aside className="order-first lg:order-last"><Goal doc={doc} /></aside>
      </div>
    </>
  )
}
