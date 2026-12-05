import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '@/api'
import { courseTitle } from '@/components/course'
import { ButtonLink, Empty, ErrorState, Field, inputClass, Skeleton } from '@/components/ui'
import { useDocuments } from '@/app/session'

export function useStudyDocument(initialDocument: string | null, initialLesson: string | null) {
  const documents = useDocuments()
  const ready = documents.data?.items.filter((d) => d.status.stage === 'ready') ?? []
  const [chosen, setDocumentId] = useState(initialDocument ?? '')
  const [lessonId, setLessonId] = useState(initialLesson ?? '')
  const documentId = chosen || ready[0]?.id || ''
  const outline = useQuery({ queryKey: ['outline', documentId], queryFn: () => api.outline(documentId), enabled: !!documentId })
  const lessons = outline.data?.chapters.flatMap((c) => c.lessons) ?? []
  return { documents, ready, documentId, lessonId, lessons, chapters: outline.data?.chapters ?? [], setDocumentId: (id: string) => { setDocumentId(id); setLessonId('') }, setLessonId }
}

export function DocumentPicker({ study, allLabel }: { study: ReturnType<typeof useStudyDocument>; allLabel?: string }) {
  if (study.documents.error) return <ErrorState error={study.documents.error} retry={() => void study.documents.refetch()} />
  if (study.documents.isPending) return <Skeleton className="h-16" />
  if (!study.ready.length) return <Empty title="Add material first" action={<ButtonLink variant="primary" to="/app">Upload</ButtonLink>} />
  return (
    <div className="grid max-w-2xl gap-3 sm:grid-cols-2">
      <Field label="Course">
        <select className={inputClass} value={study.documentId} onChange={(e) => study.setDocumentId(e.target.value)}>
          {study.ready.map((d) => <option key={d.id} value={d.id}>{courseTitle(d.title)}</option>)}
        </select>
      </Field>
      <Field label="Lesson">
        <select className={inputClass} value={study.lessonId} onChange={(e) => study.setLessonId(e.target.value)}>
          <option value="">{allLabel ?? 'First lesson'}</option>
          {study.chapters.map((c) => (
            <optgroup key={c.id} label={c.title}>{c.lessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}</optgroup>
          ))}
        </select>
      </Field>
    </div>
  )
}
