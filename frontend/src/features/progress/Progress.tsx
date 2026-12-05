import { Link } from 'react-router'
import type { Topic } from '@/api'
import { duration, relative } from '@/components/format'
import { useTitle } from '@/components/hooks'
import { ButtonLink, Card, ErrorState, PageHeader, ProgressBar, Skeleton } from '@/components/ui'
import { useProgress } from '@/app/session'

function Topics({ title, topics, empty, revise }: { title: string; topics: Topic[]; empty: string; revise?: boolean }) {
  return (
    <Card title={title}>
      {!topics.length && <p className="text-sm text-text-3">{empty}</p>}
      <ul className="-my-2 divide-y divide-line">
        {topics.map((t) => (
          <li key={t.id} className="flex items-center justify-between gap-3 py-2">
            <Link to={`/app/learn/${t.document_id}/${t.lesson_id}`} className="min-w-0">
              <span className="block font-medium">{t.name}</span>
              <span className="block truncate text-sm text-text-3">{t.document_title}</span>
            </Link>
            {revise && <ButtonLink size="sm" to={`/app/class/${t.document_id}/${t.lesson_id}`}>Revise</ButtonLink>}
          </li>
        ))}
      </ul>
    </Card>
  )
}

export default function ProgressPage() {
  useTitle('Progress')
  const { data, error, refetch } = useProgress()
  return (
    <>
      <PageHeader title="Progress" actions={<div className="flex gap-2"><ButtonLink size="sm" to="/app/quiz">Take a quiz</ButtonLink><ButtonLink size="sm" to="/app/flashcards">Flashcards</ButtonLink></div>} />
      {error ? <ErrorState error={error} retry={() => void refetch()} /> : !data ? <Skeleton className="h-48" /> : (
        <>
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              ['Lessons completed', `${data.lessons_completed} of ${data.lessons_total}`],
              ['Tutor time', duration(data.tutor_seconds)],
              ['Quiz average', data.quiz_average === null ? 'No quizzes yet' : `${Math.round(data.quiz_average * 100)}%`],
              ['Streak', `${data.streak_days} ${data.streak_days === 1 ? 'day' : 'days'}`],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-line bg-surface p-4"><dt className="text-xs font-medium text-text-3">{label}</dt><dd className="mt-1 text-xl font-semibold tabular-nums md:text-2xl">{value}</dd></div>
            ))}
          </dl>
          <div className="mt-4"><ProgressBar value={data.lessons_total ? data.lessons_completed / data.lessons_total : 0} label="Lessons completed" /></div>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <Topics title="Topics to revise" topics={data.revise_topics} empty="Nothing flagged." revise />
            <Topics title="Strong topics" topics={data.strong_topics} empty="Finish a lesson or pass a check to see these." />
          </div>
          {data.recent_quizzes.length > 0 && (
            <section className="mt-10">
              <h2 className="mb-2 text-lg font-semibold">Recent quizzes</h2>
              <ul className="divide-y divide-line">
                {data.recent_quizzes.map((q) => (
                  <li key={q.id} className="flex justify-between gap-3 py-2"><span className="min-w-0 truncate">{q.title}</span><span className="shrink-0 tabular-nums text-text-2">{q.score}/{q.total} · {relative(q.taken_at)}</span></li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  )
}
