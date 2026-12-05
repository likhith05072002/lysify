import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { api, type Flashcard, type ReviewGrade } from '@/api'
import { errorText } from '@/components/format'
import { useTitle } from '@/components/hooks'
import { Button, Empty, ErrorState, PageHeader, Skeleton } from '@/components/ui'
import { queryClient } from '@/app/session'
import { DocumentPicker, useStudyDocument } from '@/features/quiz/DocumentPicker'

export default function Flashcards() {
  useTitle('Flashcards')
  const [search] = useSearchParams()
  const study = useStudyDocument(search.get('document'), null)
  const cards = useQuery({ queryKey: ['flashcards'], queryFn: () => api.flashcards(), staleTime: 0 })
  const [queue, setQueue] = useState<Flashcard[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const all = cards.data?.items ?? []
  const due = all.filter((c) => new Date(c.due_at) <= new Date())

  const generate = () => {
    setBusy(true)
    setError(null)
    api.generateFlashcards(study.documentId)
      .then((r) => { setQueue(r.items); void queryClient.invalidateQueries({ queryKey: ['flashcards'] }) })
      .catch((e) => setError(errorText(e)))
      .finally(() => setBusy(false))
  }

  return (
    <>
      <PageHeader title="Flashcards">Flip, then be honest with yourself.</PageHeader>
      {queue ? (
        <Review initial={queue} onDone={() => { setQueue(null); void cards.refetch() }} />
      ) : (
        <div className="space-y-6">
          {cards.error ? <ErrorState error={cards.error} retry={() => void cards.refetch()} /> : cards.isPending ? <Skeleton className="h-20" /> : (
            <section className="flex flex-wrap items-center justify-between gap-3 border-y border-line py-4">
              <p><strong>{due.length}</strong> {due.length === 1 ? 'card is' : 'cards are'} due. {all.length} in total.</p>
              <Button variant="primary" disabled={!due.length} onClick={() => setQueue(due)}>Review now</Button>
            </section>
          )}
          <h2 className="text-lg font-semibold">Make cards</h2>
          <DocumentPicker study={{ ...study, chapters: [] }} allLabel="Whole document" />
          {study.documentId && <Button busy={busy} onClick={generate}>Generate flashcards</Button>}
          {error && <p role="alert" className="text-error">{error}</p>}
          {!all.length && cards.isSuccess && <Empty title="No cards yet">Generate a set from any book in your library.</Empty>}
        </div>
      )}
    </>
  )
}

function Review({ initial, onDone }: { initial: Flashcard[]; onDone: () => void }) {
  const [queue, setQueue] = useState(initial)
  const [flipped, setFlipped] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const card = queue[0]
  if (!card) return <Empty title="Queue finished" action={<Button variant="primary" onClick={onDone}>Done</Button>}>Cards you knew come back in a few days.</Empty>

  const grade = (g: ReviewGrade) => {
    setError(null)
    api.reviewFlashcard(card.id, g)
      .then(() => { setQueue((q) => (g === 'again' ? [...q.slice(1), card] : q.slice(1))); setFlipped(false) })
      .catch((e) => setError(errorText(e)))
  }
  return (
    <div className="mx-auto max-w-lg">
      <p className="mb-2 text-sm text-text-3">{queue.length} left · {card.topic}</p>
      <button type="button" onClick={() => setFlipped(!flipped)} aria-live="polite" className="flex min-h-64 w-full flex-col items-center justify-center gap-3 rounded-lg border border-line-strong bg-surface p-8 text-center shadow-float">
        <span className="text-sm font-semibold text-accent-text">{flipped ? 'Answer' : 'Question'}</span>
        <span key={String(flipped)} className="animate-[rise_0.2s_ease-out] break-words font-serif text-2xl">{flipped ? card.back : card.front}</span>
        {flipped && card.page && <span className="text-sm text-text-3">p. {card.page}</span>}
        {!flipped && <span className="text-sm text-text-3">Tap to flip</span>}
      </button>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button size="lg" disabled={!flipped} onClick={() => grade('again')}>Practice again</Button>
        <Button size="lg" variant="primary" disabled={!flipped} onClick={() => grade('know')}>Know it</Button>
      </div>
      {error && <p role="alert" className="mt-2 text-error">{error}</p>}
      <Button variant="ghost" className="mt-4" onClick={onDone}>Stop reviewing</Button>
    </div>
  )
}
