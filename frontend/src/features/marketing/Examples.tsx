import { Skeleton } from '@/components/ui'
import { useExamples } from '@/app/session'
import { ExampleLink, SharedPlayer, useShared } from './Watch'

/** Videos Lysify made itself. Nothing is shown until there is one. */
export default function Examples() {
  const examples = useExamples()
  const items = examples.data?.items ?? []
  const first = items[0]
  const video = useShared(first?.slug)
  if (!first) return null
  return (
    <section id="examples" className="scroll-mt-4 border-t border-line">
      <div className="mx-auto max-w-6xl px-5 py-16 md:py-24">
        <h2 className="max-w-2xl text-3xl font-semibold tracking-tight">It makes the video too</h2>
        <p className="mt-3 max-w-2xl text-lg text-text-2">Give it a document or a list of topics and it can turn them into a narrated lesson. Lysify made these from short topic lists and notes.</p>
        <div className="mt-8 grid items-start gap-6 lg:grid-cols-[1.7fr_1fr]">
          <div>
            {video.data ? <SharedPlayer name={first.slug} video={video.data} /> : <Skeleton className="aspect-video w-full rounded-xl" />}
            <p className="mt-3 font-semibold">{first.title}</p>
          </div>
          {items.length > 1 && <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">{items.slice(1, 5).map((v) => <ExampleLink key={v.slug} v={v} />)}</ul>}
        </div>
      </div>
    </section>
  )
}
