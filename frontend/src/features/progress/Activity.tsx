import { useQuery } from '@tanstack/react-query'
import { BookOpenCheck, ChartNoAxesColumn, Layers, ListChecks, MessageCircleQuestion, Mic, Upload } from 'lucide-react'
import { Link } from 'react-router'
import { api, type ActivityKind } from '@/api'
import { relative } from '@/components/format'
import { useTitle } from '@/components/hooks'
import { ButtonLink, Empty, ErrorState, PageHeader, Skeleton } from '@/components/ui'

const ICONS: Record<ActivityKind, typeof Mic> = { lesson: BookOpenCheck, question: MessageCircleQuestion, quiz: ListChecks, oral_check: Mic, upload: Upload, flashcards: Layers }

export default function Activity() {
  useTitle('Activity')
  const { data, error, refetch } = useQuery({ queryKey: ['activity'], queryFn: () => api.activity(), staleTime: 0 })
  return (
    <>
      <PageHeader title="Activity" actions={<ButtonLink to="/app/progress"><ChartNoAxesColumn aria-hidden className="size-4" /> Progress</ButtonLink>} />
      {error ? <ErrorState error={error} retry={() => void refetch()} /> : !data ? <Skeleton className="h-40" /> : !data.items.length ? (
        <Empty title="No activity yet" action={<ButtonLink variant="primary" to="/app">Start learning</ButtonLink>} />
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {data.items.map((a) => {
            const Icon = ICONS[a.kind]
            const to = a.document_id ? (a.lesson_id ? `/app/learn/${a.document_id}/${a.lesson_id}` : `/app/documents/${a.document_id}`) : '/app'
            return (
              <li key={a.id}>
                <Link to={to} className="flex gap-3 py-3 hover:bg-hover">
                  <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-text-3" />
                  <span className="min-w-0 flex-1"><span className="block font-medium">{a.title}</span><span className="text-sm text-text-3">{a.detail}</span></span>
                  <span className="shrink-0 text-sm text-text-3">{relative(a.at)}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
