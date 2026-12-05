import type { Document } from '@/api'

/** A typographic cover: no stock art, no invented images. */
export function Cover({ doc, className = 'w-16' }: { doc: Pick<Document, 'title' | 'kind'>; className?: string }) {
  return (
    <div aria-hidden className={`relative flex aspect-[3/4] shrink-0 flex-col justify-between overflow-hidden rounded-sm border border-line-strong bg-sunken py-1.5 pl-3 pr-1.5 ${className}`}>
      <span className="absolute inset-y-0 left-0 w-1.5 bg-text-2" />
      <span className="line-clamp-4 font-serif text-[11px] font-semibold leading-tight">{doc.title.replace(' (sample)', '')}</span>
      <span className="text-[9px] font-semibold uppercase text-text-3">{doc.kind}</span>
    </div>
  )
}
