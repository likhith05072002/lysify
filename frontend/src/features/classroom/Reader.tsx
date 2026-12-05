import { useEffect, useRef } from 'react'
import { cx } from '@/components/ui'
import type { Added, Block } from './useClass'

/**
 * The student's material, to read along while the tutor teaches. The paragraph being
 * explained is highlighted and kept in view (unless the student is scrolling on their own).
 */
export function Reader({ documentId, blocks, photos, added, current }: {
  documentId: string
  blocks: Block[]
  photos: number
  added: Added[]
  current: string | null
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const browsing = useRef(0) // when the student last scrolled by hand

  useEffect(() => {
    if (!current || Date.now() - browsing.current < 6000) return
    scroller.current?.querySelector(`[data-block="${current}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [current])

  const byHand = () => { browsing.current = Date.now() }

  return (
    <div ref={scroller} onWheel={byHand} onTouchMove={byHand} className="scroll-thin min-h-0 flex-1 overflow-y-auto px-5 py-6 md:px-12">
      <div className="mx-auto w-full max-w-2xl">
        {photos > 0 && (
          <figure className="mb-8">
            <figcaption className="mb-2 text-xs font-medium uppercase tracking-wide text-text-3">Your photos</figcaption>
            <div className="flex gap-3 overflow-x-auto pb-2">
              {Array.from({ length: photos }, (_, i) => (
                <a key={i} href={`/api/documents/${documentId}/photos/${i}`} target="_blank" rel="noreferrer" className="shrink-0">
                  <img src={`/api/documents/${documentId}/photos/${i}`} alt={`Page ${i + 1} as photographed`} className="h-44 rounded-md border border-line object-cover" />
                </a>
              ))}
            </div>
          </figure>
        )}
        <Paragraphs blocks={blocks} current={current} pages />
        {added.map((a) => (
          <section key={a.ref} aria-label={`Added by you: ${a.title}`} className="mt-10 border-t border-line pt-6">
            <p className="mb-3 text-xs font-medium uppercase tracking-wide text-text-3">Added by you · {a.title}</p>
            {a.images.map((src, i) => (
              <img key={i} src={src} alt={`Your photo: ${a.title}`} className="mb-4 max-h-80 rounded-md border border-line" />
            ))}
            <Paragraphs blocks={a.blocks} current={current} />
          </section>
        ))}
      </div>
    </div>
  )
}

function Paragraphs({ blocks, current, pages }: { blocks: Block[]; current: string | null; pages?: boolean }) {
  return (
    <div className="reading space-y-3 text-lg leading-relaxed">
      {blocks.map((b, i) => {
        const newPage = pages && i > 0 && b.page !== blocks[i - 1]!.page
        const on = b.id === current
        return (
          <div key={b.id}>
            {newPage && <p className="pb-1 pt-4 text-xs font-medium text-text-3">Page {b.page}</p>}
            <p
              data-block={b.id}
              aria-current={on || undefined}
              className={cx(
                '-mx-3 rounded-md px-3 py-1.5 transition-colors duration-500',
                b.heading ? 'font-sans text-xl font-semibold text-text' : on ? 'bg-accent-soft text-text' : 'text-text-2',
                on && b.heading && 'bg-accent-soft',
              )}
            >
              {b.text}
            </p>
          </div>
        )
      })}
    </div>
  )
}
