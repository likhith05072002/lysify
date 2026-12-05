import { useState } from 'react'
import { useSearchParams } from 'react-router'
import type { TutorIntent } from '@/api'
import { useTitle } from '@/components/hooks'
import { Button, PageHeader } from '@/components/ui'
import { DocumentPicker, useStudyDocument } from '@/features/quiz/DocumentPicker'
import { Answer } from './TutorPanel'
import { useTutor } from './useTutor'

const KINDS: { intent: TutorIntent; label: string }[] = [
  { intent: 'summary_short', label: 'Short' },
  { intent: 'summary_detailed', label: 'Detailed' },
  { intent: 'summary_chapter', label: 'Chapter' },
  { intent: 'summary_takeaways', label: 'Key takeaways' },
]

export default function Summaries() {
  useTitle('Summaries')
  const [search] = useSearchParams()
  const study = useStudyDocument(search.get('document'), search.get('lesson'))
  return (
    <>
      <PageHeader title="Summaries">Made from your material, with page references.</PageHeader>
      <DocumentPicker study={study} />
      {study.documentId && <Summary key={`${study.documentId}/${study.lessonId}`} documentId={study.documentId} lessonId={study.lessonId || study.lessons[0]?.id || null} />}
    </>
  )
}

function Summary({ documentId, lessonId }: { documentId: string; lessonId: string | null }) {
  const { turns, ask, busy, stop } = useTutor(documentId, lessonId, null)
  const [selected, setSelected] = useState<TutorIntent | null>(null)
  const turn = turns[turns.length - 1]
  return (
    <>
      <div className="mt-4 flex flex-wrap gap-2">
        {KINDS.map((k) => (
          <Button key={k.intent} variant={selected === k.intent ? 'primary' : 'secondary'} disabled={busy} onClick={() => { setSelected(k.intent); void ask({ intent: k.intent, text: `${k.label} summary` }) }}>{k.label}</Button>
        ))}
        {busy && <Button variant="ghost" onClick={stop}>Stop</Button>}
      </div>
      {turn && (
        <article aria-live="polite" className="reading mt-6 max-w-[68ch]">
          {turn.status === 'thinking' && <p className="text-text-3">Reading your material…</p>}
          <Answer turn={turn} />
          {turn.status === 'error' && <p role="alert" className="text-error">{turn.error}</p>}
        </article>
      )}
    </>
  )
}
