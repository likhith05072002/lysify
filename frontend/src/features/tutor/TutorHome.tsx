import { useQuery } from '@tanstack/react-query'
import { Mic } from 'lucide-react'
import { useState } from 'react'
import { api, type ConversationSummary } from '@/api'
import { relative } from '@/components/format'
import { useTitle } from '@/components/hooks'
import { ButtonLink, Empty, ErrorState, Modal, PageHeader, Skeleton } from '@/components/ui'
import { useDocuments } from '@/app/session'
import { TutorPanel } from './TutorPanel'

export default function TutorHome() {
  useTitle('Tutor')
  const documents = useDocuments()
  const conversations = useQuery({ queryKey: ['conversations'], queryFn: () => api.conversations(), staleTime: 0 })
  const [open, setOpen] = useState<ConversationSummary | null>(null)
  const ready = documents.data?.items.filter((d) => d.status.stage === 'ready' && d.current_lesson_id) ?? []

  return (
    <>
      <PageHeader title="Tutor">Talk it through, out loud or by typing.</PageHeader>
      {documents.error ? <ErrorState error={documents.error} retry={() => void documents.refetch()} /> : documents.isPending ? <Skeleton className="h-32" /> : !ready.length ? (
        <Empty title="Your tutor needs something to teach" action={<ButtonLink variant="primary" to="/app">Add material</ButtonLink>}>Upload a book or notes first.</Empty>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {ready.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-3 py-4">
              <div className="min-w-48 flex-1">
                <p className="font-semibold">{d.current_lesson_title}</p>
                <p className="text-sm text-text-3">{d.title}</p>
              </div>
              <ButtonLink variant="primary" to={`/app/voice/${d.id}?lesson=${d.current_lesson_id}`}><Mic aria-hidden className="size-4" /> Talk</ButtonLink>
              <ButtonLink to={`/app/voice/${d.id}?lesson=${d.current_lesson_id}&mode=oral_check`}>Oral check</ButtonLink>
              <ButtonLink variant="ghost" to={`/app/learn/${d.id}/${d.current_lesson_id}`}>Type</ButtonLink>
            </li>
          ))}
        </ul>
      )}
      <h2 className="mb-2 mt-10 text-lg font-semibold">Past conversations</h2>
      {conversations.error && <ErrorState error={conversations.error} retry={() => void conversations.refetch()} />}
      {conversations.data && !conversations.data.items.length && <p className="text-text-2">Your written conversations will appear here.</p>}
      <ul>
        {conversations.data?.items.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => setOpen(c)} className="flex min-h-11 w-full justify-between gap-4 rounded-md px-2 py-2 text-left hover:bg-hover">
              <span className="min-w-0 truncate">{c.title}</span>
              <span className="shrink-0 text-sm text-text-3">{relative(c.updated_at)}</span>
            </button>
          </li>
        ))}
      </ul>
      <Modal side="bottom" open={!!open} onClose={() => setOpen(null)} title={open?.title ?? 'Conversation'}>
        {open && <div className="mx-auto flex h-full max-w-2xl flex-col"><TutorPanel key={open.id} documentId={open.document_id} lessonId={open.lesson_id} sentenceId={null} conversationId={open.id} /></div>}
      </Modal>
    </>
  )
}
