import { Bookmark, Check, Circle, RotateCcw, Search } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import type { Lesson, LessonStatus, Outline } from '@/api'
import { cx, inputClass } from '@/components/ui'

export function StatusIcon({ status }: { status: LessonStatus }) {
  const label = status === 'learned' ? 'Learned' : status === 'needs_revision' ? 'Needs revision' : 'Not started'
  const Icon = status === 'learned' ? Check : status === 'needs_revision' ? RotateCcw : Circle
  return (
    <span title={label} className="flex size-5 shrink-0 items-center justify-center">
      <Icon aria-hidden className={cx(status === 'learned' ? 'size-4 text-success' : status === 'needs_revision' ? 'size-4 text-warning' : 'size-2.5 text-line-strong')} />
      <span className="sr-only">{label}</span>
    </span>
  )
}

interface Props {
  title: string
  outline: Outline
  lesson: Lesson | undefined
  bookmarks: string[]
  onBookmark: (sentenceId: string) => void
  onNavigate?: () => void
}

export function OutlinePanel({ title, outline, lesson, bookmarks, onBookmark, onNavigate }: Props) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const chapters = outline.chapters
    .map((c) => ({ ...c, lessons: c.title.toLowerCase().includes(q) ? c.lessons : c.lessons.filter((l) => l.title.toLowerCase().includes(q)) }))
    .filter((c) => c.lessons.length)
  const hits = q.length > 2 ? (lesson?.sentences.filter((s) => s.text.toLowerCase().includes(q)) ?? []) : []
  const marked = lesson?.sentences.filter((s) => bookmarks.includes(s.id)) ?? []

  return (
    <nav aria-label="Contents" className="scroll-thin h-full overflow-y-auto p-3">
      <h2 className="px-2 font-semibold leading-snug">{title}</h2>
      <label className="relative mt-3 block">
        <span className="sr-only">Search lessons and this lesson’s text</span>
        <Search aria-hidden className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-3" />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" className={cx(inputClass, 'pl-9 text-sm')} />
      </label>

      {hits.length > 0 && (
        <section className="mt-3">
          <h3 className="px-2 text-sm font-semibold text-text-3">In this lesson</h3>
          {hits.slice(0, 5).map((s) => (
            <button key={s.id} type="button" className="block w-full rounded-md p-2 text-left text-sm hover:bg-hover" onClick={() => { onBookmark(s.id); onNavigate?.() }}>
              <span className="line-clamp-2">{s.text}</span>
            </button>
          ))}
        </section>
      )}

      {!chapters.length && !hits.length && <p className="p-2 text-sm text-text-3">No matches.</p>}
      {chapters.map((c) => (
        <section key={c.id} className="mt-4">
          <h3 className="px-2 pb-1 text-sm font-semibold text-text-3">{c.title}</h3>
          <ul>
            {c.lessons.map((l) => (
              <li key={l.id}>
                <Link to={`/app/learn/${outline.document_id}/${l.id}`} onClick={onNavigate} aria-current={l.id === lesson?.id ? 'page' : undefined} className={cx('flex min-h-9 items-center gap-2 rounded-md px-2 py-1.5 text-sm max-md:min-h-11', l.id === lesson?.id ? 'bg-accent-soft font-semibold text-accent-text' : 'hover:bg-hover')}>
                  <StatusIcon status={l.status} />
                  <span className="min-w-0 flex-1">{l.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section className="mt-6 border-t border-line pt-3">
        <h3 className="flex items-center gap-2 px-2 text-sm font-semibold text-text-3"><Bookmark aria-hidden className="size-4" /> Bookmarks</h3>
        {!marked.length && <p className="p-2 text-sm text-text-3">Bookmark a sentence from the toolbar to find it here.</p>}
        {marked.map((s) => (
          <button key={s.id} type="button" className="block w-full rounded-md p-2 text-left text-sm hover:bg-hover" onClick={() => { onBookmark(s.id); onNavigate?.() }}>
            <span className="line-clamp-2">{s.text}</span>
            <span className="text-text-3">p. {s.page}</span>
          </button>
        ))}
      </section>
    </nav>
  )
}
