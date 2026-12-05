import { useEffect, useRef, useState } from 'react'
import type { Lesson, Sentence } from '@/api'
import { cx } from '@/components/ui'

function Equation({ latex, label }: { latex: string; label: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    void Promise.all([import('katex'), import('katex/dist/katex.min.css')])
      .then(([katex]) => live && ref.current && katex.default.render(latex, ref.current, { displayMode: true, throwOnError: false }))
      .catch(() => setFailed(true))
    return () => void (live = false)
  }, [latex])
  return (
    <div role="math" aria-label={label} className="scroll-thin max-w-full overflow-x-auto py-2 text-base">
      {failed ? <code>{latex}</code> : <div ref={ref} aria-hidden />}
    </div>
  )
}

function Rich({ s }: { s: Sentence }) {
  if (s.kind === 'equation' && s.latex) return <Equation latex={s.latex} label={s.text} />
  if (s.kind === 'table' && s.rows) {
    const [head = [], ...body] = s.rows
    return (
      <div className="scroll-thin overflow-x-auto" tabIndex={0} role="region" aria-label="Table">
        <table className="w-full border-collapse font-sans text-sm">
          <caption className="sr-only">{s.text}</caption>
          <thead>
            <tr>{head.map((c) => <th key={c} scope="col" className="border-b border-line-strong px-3 py-2 text-left font-semibold">{c}</th>)}</tr>
          </thead>
          <tbody>
            {body.map((row, i) => (
              <tr key={i}>{row.map((c, j) => <td key={j} className="border-b border-line px-3 py-2 tabular-nums">{c}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }
  if (s.kind === 'code' && s.code)
    return (
      <pre tabIndex={0} aria-label={`${s.language ?? ''} code`} className="scroll-thin overflow-x-auto rounded-md bg-sunken p-4 text-sm leading-relaxed">
        <code>{s.code}</code>
      </pre>
    )
  if (s.kind === 'image' && s.image_url)
    return (
      <figure>
        <img src={s.image_url} alt={s.alt ?? s.text} className="w-full max-w-md rounded-md border border-line" />
        <figcaption className="mt-1 font-sans text-sm text-text-3">{s.text}</figcaption>
      </figure>
    )
  return null
}

interface Props {
  lesson: Lesson
  currentId: string | null
  highlighted: Set<string>
  follow: boolean
  onPick: (s: Sentence) => void
  onPage: (page: number) => void
}

export function LessonView({ lesson, currentId, highlighted, follow, onPick, onPage }: Props) {
  const current = useRef<HTMLElement>(null)
  useEffect(() => {
    if (follow) current.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [currentId, follow])

  // Group consecutive plain sentences into paragraphs.
  const groups: Sentence[][] = []
  for (const s of lesson.sentences) {
    const last = groups[groups.length - 1]
    if (last && s.kind === 'text' && last[0]!.kind === 'text' && last[0]!.paragraph === s.paragraph) last.push(s)
    else groups.push([s])
  }
  let page = 0

  const props = (s: Sentence) => ({
    'data-sentence': s.id,
    'data-current': s.id === currentId,
    'data-marked': highlighted.has(s.id),
    ref: s.id === currentId ? (el: HTMLElement | null) => void (current.current = el) : undefined,
  })

  return (
    <div className="reading space-y-5 break-words">
      {groups.map((group) => {
        const first = group[0]!
        const newPage = first.page !== page
        page = first.page
        return (
          <div key={first.id} className="relative">
            {newPage && (
              <button type="button" onClick={() => onPage(first.page)} className="mb-1 block font-sans text-xs font-semibold tabular-nums text-text-3 hover:text-accent-text xl:absolute xl:-left-16 xl:top-1.5">
                p. {first.page}
              </button>
            )}
            {first.kind === 'heading' ? (
              <h2 {...props(first)} className="sentence font-serif text-2xl font-semibold">{first.text}</h2>
            ) : first.kind === 'text' ? (
              <p>
                {group.map((s) => (
                  <span key={s.id}>
                    <span {...props(s)} className="sentence cursor-text" onClick={() => !window.getSelection()?.toString() && onPick(s)}>{s.text}</span>{' '}
                  </span>
                ))}
              </p>
            ) : (
              <div {...props(first)} className={cx('sentence', first.id === currentId && 'rounded-md')} onClick={() => onPick(first)}>
                <Rich s={first} />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
