import { Pencil, Search, Star, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { api, type Document, type DocumentKind } from '@/api'
import { CourseThumb, courseTitle } from '@/components/course'
import { date, errorText } from '@/components/format'
import { useTitle } from '@/components/hooks'
import { Badge, Button, ButtonLink, cx, Empty, ErrorState, Field, IconButton, inputClass, Modal, PageHeader, ProgressBar, Skeleton } from '@/components/ui'
import { queryClient, useDocuments } from '@/app/session'

const KINDS: Record<DocumentKind, string> = { pdf: 'PDF', docx: 'Word', pptx: 'Slides', txt: 'Text file', md: 'Markdown', image: 'Image of notes', text: 'Pasted text' }

function StatusBadge({ doc }: { doc: Document }) {
  if (doc.status.stage === 'failed') return <Badge tone="error">Failed</Badge>
  if (doc.status.stage !== 'ready') return <Badge tone="accent">Processing {doc.status.percent}%</Badge>
  return doc.status.scanned_pages ? <Badge tone="warning">Scanned, beta</Badge> : null
}

export default function Library() {
  useTitle('Library')
  const query = useDocuments()
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState<DocumentKind | ''>('')
  const [folder, setFolder] = useState<string | null>(null)
  const [favorites, setFavorites] = useState(false)
  const [editing, setEditing] = useState<Document | null>(null)
  const [deleting, setDeleting] = useState<Document | null>(null)
  const [error, setError] = useState<string | null>(null)
  const docs = query.data?.items ?? []
  const folders = [...new Set(docs.map((d) => d.folder).filter((f): f is string => !!f))].sort()
  const shown = docs.filter((d) => d.title.toLowerCase().includes(search.trim().toLowerCase()) && (!kind || d.kind === kind) && (!folder || d.folder === folder) && (!favorites || d.favorite))

  const act = (p: Promise<unknown>) => p.then(() => { setError(null); void queryClient.invalidateQueries() }).catch((e) => setError(errorText(e)))

  return (
    <>
      <PageHeader title="Library" actions={<ButtonLink variant="primary" to="/app">Add material</ButtonLink>}>
        {query.data ? `${docs.length} ${docs.length === 1 ? 'document' : 'documents'}` : 'Your books and notes'}
      </PageHeader>
      <div className="flex flex-wrap gap-2">
        <label className="relative min-w-48 flex-1">
          <span className="sr-only">Search library</span>
          <Search aria-hidden className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-3" />
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by title" className={cx(inputClass, 'pl-9')} />
        </label>
        <select aria-label="Filter by type" value={kind} onChange={(e) => setKind(e.target.value as DocumentKind | '')} className={cx(inputClass, 'w-auto!')}>
          <option value="">All types</option>
          {Object.entries(KINDS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
        <Button aria-pressed={favorites} className={favorites ? 'bg-accent-soft!' : ''} onClick={() => setFavorites(!favorites)}><Star aria-hidden className="size-4" /> Favorites</Button>
      </div>
      {folders.length > 0 && (
        <div role="group" aria-label="Folders" className="mt-3 flex flex-wrap gap-1">
          {[null, ...folders].map((f) => (
            <button key={f ?? 'all'} type="button" aria-pressed={folder === f} onClick={() => setFolder(f)} className={cx('min-h-8 rounded-full border px-3 text-sm max-md:min-h-11', folder === f ? 'border-accent bg-accent-soft text-accent-text' : 'border-line text-text-2')}>
              {f ?? 'All folders'}
            </button>
          ))}
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-error">{error}</p>}

      <div className="mt-6">
        {query.error ? <ErrorState error={query.error} retry={() => void query.refetch()} /> : query.isPending ? <Skeleton className="h-48" /> : !docs.length ? (
          <Empty title="Your library is empty" action={<ButtonLink variant="primary" to="/app">Upload something</ButtonLink>}>Add a textbook, slides or photos of your notes and they will appear here.</Empty>
        ) : !shown.length ? (
          <Empty title="Nothing matches" action={<Button onClick={() => { setSearch(''); setKind(''); setFolder(null); setFavorites(false) }}>Clear filters</Button>} />
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
            {shown.map((d) => (
              <li key={d.id} className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-sunken md:px-5">
                <CourseThumb doc={d} />
                <Link to={`/app/documents/${d.id}`} className="min-w-0 flex-1">
                  <span className="line-clamp-2 break-words font-semibold">{courseTitle(d.title)}</span>
                  <span className="block text-sm text-text-3">{KINDS[d.kind]} · {d.folder ? `${d.folder} · ` : ''}{date(d.created_at)}</span>
                  <span className="mt-1 flex items-center gap-2">
                    <StatusBadge doc={d} />
                    {d.status.stage === 'ready' && <span className="w-28"><ProgressBar value={d.progress} label="Lessons learned" /></span>}
                  </span>
                </Link>
                <div className="ml-auto flex">
                  <IconButton label={d.favorite ? 'Remove from favorites' : 'Add to favorites'} aria-pressed={d.favorite} onClick={() => void act(api.updateDocument(d.id, { favorite: !d.favorite }))}>
                    <Star className={cx('size-4', d.favorite && 'fill-current text-accent')} />
                  </IconButton>
                  <IconButton label={`Rename or move ${d.title}`} onClick={() => setEditing(d)}><Pencil className="size-4" /></IconButton>
                  <IconButton label={`Delete ${d.title}`} onClick={() => setDeleting(d)}><Trash2 className="size-4" /></IconButton>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Modal open={!!editing} onClose={() => setEditing(null)} title="Rename or move">
        {editing && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              const form = new FormData(e.currentTarget)
              void act(api.updateDocument(editing.id, { title: String(form.get('title')).trim() || editing.title, folder: String(form.get('folder')).trim() || null })).then(() => setEditing(null))
            }}
          >
            <Field label="Title"><input name="title" required defaultValue={editing.title} className={inputClass} /></Field>
            <Field label="Folder" hint="Type a new name to create a folder. Leave empty for none.">
              <input name="folder" list="folders" defaultValue={editing.folder ?? ''} className={inputClass} />
              <datalist id="folders">{folders.map((f) => <option key={f} value={f} />)}</datalist>
            </Field>
            <Button type="submit" variant="primary">Save</Button>
          </form>
        )}
      </Modal>
      <Modal open={!!deleting} onClose={() => setDeleting(null)} title="Delete document?">
        <p className="break-words">“{deleting?.title}” and its lessons, conversations and flashcards will be deleted. This cannot be undone.</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={() => setDeleting(null)}>Cancel</Button>
          <Button variant="danger" onClick={() => void act(api.deleteDocument(deleting!.id)).then(() => setDeleting(null))}>Delete</Button>
        </div>
      </Modal>
    </>
  )
}
