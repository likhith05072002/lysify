import { useQuery } from '@tanstack/react-query'
import { Player } from '@remotion/player'
import { Hand, Play } from 'lucide-react'
import { useEffect } from 'react'
import { Link, useParams } from 'react-router'
import { api, ApiError, type SharedVideo } from '@/api'
import { useTitle } from '@/components/hooks'
import { ButtonLink, ErrorState, Skeleton } from '@/components/ui'
import { useExamples } from '@/app/session'
import { tally } from '@/app/source'
import { FPS, RecapVideo, totalFrames } from '@/features/recap/Video'
import { SiteFrame } from './Chrome'

/** Before it plays: what it is and where to press, instead of an empty first frame. */
function Poster({ title }: { title: string }) {
  return (
    <div className="flex size-full flex-col items-center justify-center gap-5 bg-accent p-8 text-center text-on-accent md:gap-7">
      <p className="reading max-w-xl text-2xl font-semibold leading-tight md:text-4xl">{title}</p>
      <span className="flex size-14 items-center justify-center rounded-full bg-white text-[#4f3fc4] md:size-16"><Play aria-hidden className="size-6 translate-x-0.5 fill-current" /></span>
    </div>
  )
}

export function SharedPlayer({ name, video }: { name: string; video: SharedVideo }) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-float">
      <Player component={RecapVideo} inputProps={{ scenes: video.scenes, media: `/api/shared/${encodeURIComponent(name)}`, part: 0 }}
        durationInFrames={totalFrames(video.scenes)} compositionWidth={1280} compositionHeight={720} fps={FPS}
        showPosterWhenUnplayed renderPoster={() => <Poster title={video.title} />}
        controls clickToPlay doubleClickToFullscreen spaceKeyToPlayOrPause acknowledgeRemotionLicense style={{ width: '100%', aspectRatio: '16 / 9' }} />
    </div>
  )
}

export const useShared = (name: string | undefined) => useQuery({ queryKey: ['shared', name], queryFn: () => api.sharedVideo(name!), enabled: !!name, staleTime: 300_000 })

/** A video someone shared: watch it, then make one of your own. */
export default function Watch() {
  const { name = '' } = useParams()
  const video = useShared(name)
  const examples = useExamples()
  const items = examples.data?.items ?? []
  const at = items.findIndex((v) => v.slug === name)
  const others = [...items.slice(at + 1), ...items.slice(0, Math.max(at, 0))].slice(0, 4)     // the next ones, round in a loop
  useTitle(video.data?.title ?? 'Video')
  useEffect(() => { if (video.data) tally('share_view') }, [video.data])
  const missing = video.error instanceof ApiError && video.error.status === 404

  return (
    <SiteFrame>
      <div className="mx-auto max-w-4xl px-5 pb-16 pt-8 md:pt-12">
        {missing ? (
          <div className="py-16 text-center">
            <h1 className="text-3xl font-semibold tracking-tight">This video is no longer shared</h1>
            <p className="mt-3 text-text-2">The person who made it may have stopped sharing it.</p>
            <ButtonLink variant="primary" size="lg" to="/signin" className="mt-8">Make one from your own notes</ButtonLink>
          </div>
        ) : video.error ? <ErrorState error={video.error} retry={() => void video.refetch()} />
          : !video.data ? <Skeleton className="aspect-video w-full rounded-xl" /> : (
            <>
              <h1 className="text-2xl font-semibold leading-tight tracking-tight md:text-4xl">{video.data.title}</h1>
              {video.data.summary && <p className="mt-2 text-text-2 md:text-lg">{video.data.summary}</p>}
              <div className="mt-5"><SharedPlayer name={name} video={video.data} /></div>
              <section className="mt-6 flex flex-wrap items-center gap-4 rounded-2xl border border-accent bg-accent-soft p-5 md:p-6">
                <Hand aria-hidden className="size-6 shrink-0 text-accent" />
                <div className="min-w-0 flex-1 basis-64">
                  <h2 className="text-lg font-semibold">A video can’t hear your question. The tutor can.</h2>
                  <p className="mt-1 text-text-2">Give Lysify your notes or a topic. It teaches you out loud, and stops to answer when you talk.</p>
                </div>
                <ButtonLink variant="primary" size="lg" to="/signin" onClick={() => tally('share_cta')} className="max-sm:w-full">Try it free, no account</ButtonLink>
              </section>
              <details className="mt-8">
                <summary className="cursor-pointer font-medium">Read the transcript</summary>
                <div className="reading mt-4 max-w-2xl space-y-3 text-text-2">{video.data.scenes.map((s) => <p key={s.index}>{s.narration}</p>)}</div>
              </details>
              <p className="mt-6 text-sm text-text-3">Made by AI, so it can contain mistakes. Check anything important. <Link className="underline underline-offset-2" to={`/contact?about=${encodeURIComponent(`/watch/${name}`)}`}>Report this video</Link></p>
            </>
          )}
        {!!others.length && (
          <section className="mt-12">
            <h2 className="text-xl font-semibold">More to watch</h2>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">{others.map((v) => <ExampleLink key={v.slug} v={v} />)}</ul>
          </section>
        )}
      </div>
    </SiteFrame>
  )
}

export function ExampleLink({ v }: { v: { slug: string; title: string; summary: string; seconds: number } }) {
  return (
    <li>
      <Link to={`/watch/${v.slug}`} className="block h-full rounded-xl border border-line bg-surface p-4 transition-colors hover:border-line-strong hover:bg-hover">
        <span className="block font-semibold">{v.title}</span>
        <span className="mt-1 block text-sm text-text-2">{v.summary}</span>
        <span className="mt-2 block text-xs tabular-nums text-text-3">{Math.max(1, Math.round(v.seconds / 60))} min</span>
      </Link>
    </li>
  )
}
