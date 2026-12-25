import { ChevronRight, MoreHorizontal, Play, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, type Document } from '@/api'
import { CourseArt, CourseThumb, courseTitle } from '@/components/course'
import { duration, errorText, greeting, hours, relative } from '@/components/format'
import { useMediaQuery, useTitle } from '@/components/hooks'
import { Button, ButtonLink, cx, ErrorState, Modal, Skeleton } from '@/components/ui'
import { queryClient, useDocuments, useMe, useProgress, useUsage } from '@/app/session'
import { GuestNote } from '@/features/auth/GuestNote'
import { UploadArea } from '@/features/upload/UploadArea'

const isReady = (d: Document) => d.status.stage === 'ready' && !!d.current_lesson_id
const classLink = (d: Document) => `/app/class/${d.id}/${d.current_lesson_id}`
const state = (d: Document) => (d.status.stage === 'failed' ? 'Couldn’t be prepared' : `Preparing lessons · ${d.status.percent}%`)

/** Where the student stands, at a glance: what they've learned, time left, and their streak. */
function AtAGlance({ hasCourses }: { hasCourses: boolean }) {
  const progress = useProgress()
  const usage = useUsage()
  const p = progress.data
  if (!p || !usage.data) return null
  const tiles = [
    { label: 'Lessons learned', value: `${p.lessons_completed} of ${p.lessons_total}` },
    { label: 'Tutor time this month', value: duration(p.tutor_seconds) },
    { label: 'Time left', value: hours(usage.remaining) },
    { label: 'Streak', value: `${p.streak_days} ${p.streak_days === 1 ? 'day' : 'days'}` },
  ]
  return (
    <section aria-label="At a glance" className="mt-6">
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-xl border border-line bg-surface p-4">
            <dt className="text-xs font-medium text-text-3">{t.label}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums md:text-xl">{t.value}</dd>
          </div>
        ))}
      </dl>
      {hasCourses && (
        <p className="mt-3 text-sm text-text-2">
          <span className="font-medium text-text">Tip:</span> talk at any time to stop the tutor and ask. Say “wait three minutes” for a break, or “continue” to carry on.
        </p>
      )}
    </section>
  )
}

function Meter({ value }: { value: number }) {
  return (
    <span aria-hidden className="block h-1 overflow-hidden rounded-full bg-line">
      <span className="block h-full rounded-full bg-accent transition-[width]" style={{ width: `${Math.max(2, Math.round(value * 100))}%` }} />
    </span>
  )
}

function Resume({ doc }: { doc: Document }) {
  const started = !!doc.last_opened_at
  return (
    <section aria-label="Continue learning" className="overflow-hidden rounded-xl border border-line bg-surface md:grid md:grid-cols-[240px_1fr]">
      <CourseArt doc={doc} className="hidden md:block" />
      <div className="p-5 md:p-7">
        <div className="flex items-center gap-3 md:block">
          <CourseThumb doc={doc} className="size-12 md:hidden" />
          <div className="min-w-0">
            <p className="text-xs font-medium text-text-3">{started ? 'Continue where you left off' : 'Ready when you are'}</p>
            <h2 className="mt-0.5 truncate text-lg font-semibold leading-snug md:mt-2 md:text-2xl">{doc.current_lesson_title}</h2>
            <p className="truncate text-sm text-text-3 md:mt-1 md:text-base">{courseTitle(doc.title)}</p>
          </div>
        </div>
        <div className="mt-5 flex items-center gap-3">
          <ButtonLink variant="primary" size="lg" to={classLink(doc)} className="max-md:flex-1">
            <Play aria-hidden className="size-4" /> {started ? 'Continue class' : 'Start class'}
          </ButtonLink>
          <ButtonLink variant="ghost" size="lg" to={`/app/documents/${doc.id}`}>All lessons</ButtonLink>
        </div>
      </div>
    </section>
  )
}

/** "⋯" menu for a course: delete lives here, not floating over the artwork. */
function CourseMenu({ doc, onDelete, className, onCover }: { doc: Document; onDelete: () => void; className?: string; onCover?: boolean }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])
  return (
    <div ref={ref} className={className ?? 'relative'}>
      <button type="button" aria-label={`More for ${courseTitle(doc.title)}`} aria-expanded={open} onClick={(e) => { e.preventDefault(); setOpen(!open) }}
        className={cx('flex size-9 items-center justify-center rounded-full transition-colors', onCover ? 'bg-surface/90 text-text-2 shadow-float hover:bg-surface hover:text-text' : 'text-text-3 hover:bg-hover hover:text-text')}>
        <MoreHorizontal aria-hidden className="size-5" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-10 z-20 w-44 overflow-hidden rounded-lg border border-line bg-surface py-1 shadow-float">
          <button role="menuitem" type="button" onClick={() => { setOpen(false); onDelete() }} className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-error hover:bg-hover">
            <Trash2 aria-hidden className="size-4" /> Delete course
          </button>
        </div>
      )}
    </div>
  )
}

function CourseRow({ doc, onDelete }: { doc: Document; onDelete: () => void }) {
  return (
    <li className="flex items-center gap-3 py-3">
      <Link to={`/app/documents/${doc.id}`} className="flex min-w-0 flex-1 items-center gap-3">
        <CourseThumb doc={doc} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{courseTitle(doc.title)}</span>
          <span className="mt-0.5 block truncate text-sm text-text-3">{isReady(doc) ? `${Math.round(doc.progress * 100)}% · ${doc.current_lesson_title}` : state(doc)}</span>
          <span className="mt-2 block w-full max-w-48"><Meter value={isReady(doc) ? doc.progress : doc.status.percent / 100} /></span>
        </span>
      </Link>
      <CourseMenu doc={doc} onDelete={onDelete} />
    </li>
  )
}

function CourseCard({ doc, onDelete }: { doc: Document; onDelete: () => void }) {
  return (
    <li className="group relative overflow-hidden rounded-xl border border-line bg-surface transition-all hover:-translate-y-0.5 hover:shadow-float">
      <Link to={`/app/documents/${doc.id}`} className="block">
        <CourseArt doc={doc} className="aspect-[16/7]" />
        <div className="p-4">
          <h3 className="truncate font-semibold">{courseTitle(doc.title)}</h3>
          <p className="mt-1 truncate text-sm text-text-3">{isReady(doc) ? doc.current_lesson_title : state(doc)}</p>
          <div className="mt-4"><Meter value={isReady(doc) ? doc.progress : doc.status.percent / 100} /></div>
          <p className="mt-2 flex justify-between text-xs tabular-nums text-text-3">
            <span>{Math.round(doc.progress * 100)}% complete</span>
            <span>{relative(doc.last_opened_at ?? doc.created_at)}</span>
          </p>
        </div>
      </Link>
      <CourseMenu doc={doc} onDelete={onDelete} onCover className="absolute right-2 top-2 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100" />
    </li>
  )
}

export default function Dashboard() {
  useTitle('Home')
  const me = useMe()
  const documents = useDocuments()
  const navigate = useNavigate()
  const phone = useMediaQuery('(max-width: 767px)')
  const [adding, setAdding] = useState(false)
  const [doomed, setDoomed] = useState<Document | null>(null)
  const [error, setError] = useState<string | null>(null)
  const docs = [...(documents.data?.items ?? [])].sort((a, b) => (b.last_opened_at ?? b.created_at).localeCompare(a.last_opened_at ?? a.created_at))
  const next = docs.find((d) => isReady(d) && d.progress < 1) ?? docs.find(isReady)
  const empty = documents.isSuccess && !docs.length

  const sample = () =>
    api.createDocument({ sample: true }).then((d) => { void queryClient.invalidateQueries(); void navigate(`/app/documents/${d.id}`) }).catch((e) => setError(errorText(e)))
  const remove = (d: Document) =>
    api.deleteDocument(d.id).then(() => { setDoomed(null); void queryClient.invalidateQueries() }).catch((e) => setError(errorText(e)))

  return (
    <>
      <header className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-text-3">{greeting()}, {me.data?.name.split(' ')[0]}</p>
          <h1 className="mt-1 text-[28px] font-semibold leading-tight tracking-tight md:text-3xl">{empty ? 'What should I teach you?' : 'Your courses'}</h1>
        </div>
        {!empty && (
          <Button variant="primary" onClick={() => setAdding(true)} className="shrink-0" aria-label="New course">
            <Plus aria-hidden className="size-4" /> <span className="max-sm:hidden">New course</span><span className="sm:hidden">New</span>
          </Button>
        )}
      </header>

      {!empty && <GuestNote className="mt-6" />}
      {!empty && <AtAGlance hasCourses={!!docs.length} />}
      {documents.error && <div className="mt-6"><ErrorState error={documents.error} retry={() => void documents.refetch()} /></div>}
      {error && <p role="alert" className="mt-4 text-error">{error}</p>}
      {documents.isLoading && <div className="mt-8 space-y-4"><Skeleton className="h-40 rounded-xl" /><Skeleton className="h-16" /><Skeleton className="h-16" /></div>}

      {empty && (
        <div className="mx-auto mt-8 max-w-3xl">
          <p className="mb-6 text-text-2">Add a book, your notes, a page from a website or photos of a page. I’ll turn it into a class and teach it to you out loud.</p>
          <UploadArea />
          <div className="mt-6 text-center"><Button variant="ghost" onClick={() => void sample()}>Or try a sample class</Button></div>
        </div>
      )}

      {next && <div className="mt-6 md:mt-8"><Resume doc={next} /></div>}
      {!!docs.length && (
        <section aria-label="All courses" className="mt-8 md:mt-10">
          <h2 className="mb-1 text-sm font-semibold text-text-2 md:mb-4">All courses <span className="font-normal text-text-3">· {docs.length}</span></h2>
          {phone ? (
            <ul className="divide-y divide-line">
              {docs.map((d) => <CourseRow key={d.id} doc={d} onDelete={() => setDoomed(d)} />)}
            </ul>
          ) : (
            <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {docs.map((d) => <CourseCard key={d.id} doc={d} onDelete={() => setDoomed(d)} />)}
            </ul>
          )}
        </section>
      )}
      {!!docs.length && phone && (
        <Link to="#" onClick={(e) => { e.preventDefault(); setAdding(true) }} className="mt-4 flex items-center gap-3 rounded-xl border border-dashed border-line-strong p-3 text-sm font-medium text-text-2 hover:bg-hover">
          <span className="flex size-12 items-center justify-center rounded-lg bg-sunken"><Plus aria-hidden className="size-5 text-accent" /></span>
          Add a course
          <ChevronRight aria-hidden className="ml-auto size-4 text-text-3" />
        </Link>
      )}

      <Modal open={adding} onClose={() => setAdding(false)} title="New course" side={phone ? 'bottom' : 'center'} wide>
        <div className={phone ? 'p-4' : ''}><UploadArea /></div>
      </Modal>
      <Modal open={!!doomed} onClose={() => setDoomed(null)} title="Delete this course?">
        <p className="text-text-2">“{doomed && courseTitle(doomed.title)}” and its lessons will be removed. This can’t be undone.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDoomed(null)}>Cancel</Button>
          <Button variant="danger" onClick={() => doomed && void remove(doomed)}>Delete</Button>
        </div>
      </Modal>
    </>
  )
}
