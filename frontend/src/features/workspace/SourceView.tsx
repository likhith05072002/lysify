import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, type Citation } from '@/api'
import { ErrorState, IconButton, Skeleton } from '@/components/ui'

/** The original pages. Shows the page image when the server provides one, text otherwise. */
export function SourceView({ documentId, page, onPage, cited }: { documentId: string; page: number; onPage: (n: number) => void; cited: Citation | null }) {
  const query = useQuery({ queryKey: ['page', documentId, page], queryFn: () => api.documentPage(documentId, page), placeholderData: (prev) => prev })
  const [draft, setDraft] = useState(String(page))
  useEffect(() => setDraft(String(page)), [page])
  const total = query.data?.total ?? page
  const go = (n: number) => onPage(Math.min(total, Math.max(1, n || page)))

  return (
    <div>
      <div className="mb-3 flex items-center justify-center gap-2">
        <IconButton label="Previous page" disabled={page <= 1} onClick={() => go(page - 1)}><ChevronLeft className="size-5" /></IconButton>
        <form onSubmit={(e) => { e.preventDefault(); go(Number(draft)) }} className="flex items-center gap-2 text-sm">
          <label htmlFor="page-number">Page</label>
          <input id="page-number" inputMode="numeric" value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => go(Number(draft))} className="h-9 w-16 rounded-md border border-line-strong bg-surface text-center tabular-nums" />
          <span className="text-text-3">of {total}</span>
        </form>
        <IconButton label="Next page" disabled={page >= total} onClick={() => go(page + 1)}><ChevronRight className="size-5" /></IconButton>
      </div>
      {query.error ? <ErrorState error={query.error} retry={() => void query.refetch()} /> : !query.data ? <Skeleton className="h-96" /> : (
        <article aria-label={`Source page ${query.data.number}`} className="min-h-[60vh] border border-line bg-surface px-5 py-8 shadow-float md:px-12">
          {query.data.image_url ? (
            <img src={query.data.image_url} alt={`Page ${query.data.number}: ${query.data.paragraphs.join(' ')}`} className="w-full" />
          ) : (
            <div className="space-y-4 break-words font-serif leading-7">
              {query.data.heading && <h2 className="text-xl font-semibold">{query.data.heading}</h2>}
              {query.data.paragraphs.map((text, i) => {
                const hit = cited && cited.page === page && text.toLowerCase().includes(cited.quote.toLowerCase().replace(/[.]$/, ''))
                return <p key={i} className="whitespace-pre-wrap">{hit ? <mark className="bg-mark text-text">{text}</mark> : text}</p>
              })}
            </div>
          )}
          <p className="mt-8 text-center text-sm tabular-nums text-text-3">{query.data.number}</p>
        </article>
      )}
    </div>
  )
}
