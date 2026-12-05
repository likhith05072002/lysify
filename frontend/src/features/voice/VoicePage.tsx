import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { api } from '@/api'
import { useTitle } from '@/components/hooks'
import { usePlayer } from '@/features/player/context'
import { VoiceView } from './VoiceView'

export default function VoicePage() {
  const { documentId = '' } = useParams()
  const [search] = useSearchParams()
  const navigate = useNavigate()
  const lessonId = search.get('lesson')
  const mode = search.get('mode') === 'oral_check' ? 'oral_check' : 'conversation'
  const doc = useQuery({ queryKey: ['document', documentId], queryFn: () => api.document(documentId) })
  const lesson = useQuery({ queryKey: ['lesson', lessonId], queryFn: () => api.lesson(lessonId!), enabled: !!lessonId })
  const { player } = usePlayer()
  useTitle(mode === 'oral_check' ? 'Oral check' : 'Voice tutor')
  useEffect(() => {
    player.pause()
  }, [player])

  const target = lessonId ?? doc.data?.current_lesson_id
  return (
    <main id="main">
      <VoiceView
        key={`${documentId}-${lessonId}-${mode}`}
        document_id={documentId}
        lesson_id={lessonId}
        mode={mode}
        title={lesson.data?.title ?? doc.data?.title ?? ''}
        onClose={() => void navigate(target ? `/app/learn/${documentId}/${target}` : '/app')}
        onCitation={(c) => target && void navigate(`/app/learn/${documentId}/${target}?page=${c.page}`)}
      />
    </main>
  )
}
