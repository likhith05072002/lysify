import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Player, type PlayerRef } from '@remotion/player'
import { ArrowLeft, Check, Clapperboard, Film, GraduationCap, Lightbulb, Mic, Music as MusicIcon, Play, VolumeX } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { api, type LecturePart, type Recap as RecapData } from '@/api'
import { useStored, useTitle } from '@/components/hooks'
import { Badge, Button, ButtonLink, Card, cx, ErrorState, Skeleton, Spinner } from '@/components/ui'
import { VoiceView } from '@/features/voice/VoiceView'
import { LengthDialog } from './LengthDialog'
import { createMusic } from './music'
import { SAMPLE_SCENES } from './samples'
import { ShareVideo } from './ShareVideo'
import { FPS, RecapVideo, sceneStarts, totalFrames } from './Video'

const NAMES: Record<string, string> = {
  title: 'Intro', bullets: 'Key points', definition: 'Key idea', flow: 'Process', cycle: 'Cycle', timeline: 'Timeline',
  compare: 'Compare', equation: 'Formula', chart: 'Chart', hierarchy: 'Structure', conceptmap: 'Big picture',
  beforeafter: 'Before and after', analogy: 'Analogy', stat: 'Number', recall: 'Pause and think', takeaways: 'Remember', custom: 'Picture',
  image: 'Real picture', cards: 'Key ideas', statement: 'Big idea', code: 'Code', table: 'Table', steps: 'Worked example', venn: 'Overlap',
  sketch: 'Sketch', pipeline: 'Pipeline', layers: 'Layers',
}

const minutes = (seconds: number) => Math.max(1, Math.round(seconds / 60))

export default function Recap() {
  const { documentId = '' } = useParams()
  const sample = documentId === 'sample'
  const [params, setParams] = useSearchParams()
  const view = params.get('view') === 'recap' || sample ? 'recap' : 'full'      // the full video is what opens first
  useTitle(view === 'full' ? 'Full video' : 'Recap')
  const doc = useQuery({ queryKey: ['document', documentId], queryFn: () => api.document(documentId), enabled: !sample })
  const switchTo = (next: 'recap' | 'full') => setParams(next === 'full' ? {} : { view: 'recap' }, { replace: true })
  const title = doc.data?.title ?? ''

  return (
    <div className="mx-auto w-full max-w-5xl">
      <div className="mb-5 flex items-center gap-3">
        <ButtonLink to={sample ? '/app' : `/app/documents/${documentId}`} variant="ghost" size="sm"><ArrowLeft aria-hidden className="size-4" /> Back</ButtonLink>
      </div>
      {!sample && (
        <div role="tablist" aria-label="Video type" className="mb-5 inline-flex rounded-full border border-line-strong bg-surface p-1">
          {([['full', 'Full video', Film, 'The whole document, taught like a lecture'], ['recap', 'Recap', Clapperboard, 'Just the main points, in a few minutes']] as const).map(([id, label, Icon, hint]) => (
            <button key={id} type="button" role="tab" aria-selected={view === id} title={hint} onClick={() => switchTo(id)}
              className={cx('inline-flex min-h-9 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors', view === id ? 'bg-accent text-on-accent' : 'text-text-2 hover:bg-hover')}>
              <Icon aria-hidden className="size-4" />{label}
            </button>
          ))}
        </div>
      )}
      {view === 'full' ? <FullVideo documentId={documentId} courseTitle={title} /> : <RecapView documentId={documentId} sample={sample} courseTitle={title} />}
    </div>
  )
}

/* ─── the short recap ─── */

function RecapView({ documentId, sample, courseTitle }: { documentId: string; sample: boolean; courseTitle: string }) {
  // Asking to start is safe at any time: it only begins work if there is no recap yet.
  const recap = useQuery({
    queryKey: ['recap', documentId],
    enabled: !sample,
    queryFn: () => api.recap(documentId),
    refetchInterval: (q) => (q.state.data && ['none', 'ready', 'failed'].includes(q.state.data.status) ? false : 1800),
    staleTime: 0,
  })
  const data: RecapData | undefined = sample ? { status: 'ready', title: 'Sample recap', total: SAMPLE_SCENES.length, scenes: SAMPLE_SCENES } : recap.data
  const [choosing, setChoosing] = useState(false)
  const make = (minutes: number) => { setChoosing(false); void api.startRecap(documentId, true, undefined, minutes).then(() => recap.refetch()) }
  const redo = () => setChoosing(true)
  return (
    <>
      <header className="mb-6">
        <p className="text-sm font-medium text-accent-text">Recap</p>
        <h1 className="text-[28px] font-semibold leading-tight tracking-tight md:text-3xl">{data?.title || courseTitle || 'Your recap'}</h1>
        {courseTitle && data?.title && <p className="mt-1 text-text-2">From {courseTitle}</p>}
      </header>
      {!sample && <LengthDialog open={choosing} onClose={() => setChoosing(false)} documentId={documentId} kind="recap" onMake={make} />}
      {recap.error && !sample ? <ErrorState error={recap.error} retry={() => void recap.refetch()} /> : !data ? <Skeleton className="aspect-video w-full rounded-xl" />
        : data.status === 'ready' ? <Ready data={data} documentId={documentId} redo={sample ? undefined : redo} />
        : data.status === 'none' ? (
          <Card title="Make the recap">
            <p className="text-text-2">A narrated, animated video of your document. You choose how long it is: a short one covers every topic briefly, a longer one explains the same topics in more depth.</p>
            <div className="mt-4"><Button variant="primary" onClick={() => setChoosing(true)}><Clapperboard aria-hidden className="size-4" /> Make the recap</Button></div>
          </Card>
        )
        : data.status === 'failed' ? <Failed retry={() => setChoosing(true)} />
        : <Making data={data} />}
    </>
  )
}

function Making({ data, what = 'recap' }: { data: RecapData; what?: string }) {
  const done = data.scenes.length
  const planning = data.status === 'planning' || !data.total
  return (
    <div className="flex aspect-video w-full flex-col items-center justify-center gap-4 rounded-xl border border-line bg-surface p-6 text-center">
      <Spinner className="size-8 text-accent" />
      <p className="text-lg font-semibold">{planning ? `Planning your ${what}` : `Drawing and recording: ${done} of ${data.total} scenes`}</p>
      <p className="max-w-md text-text-2">It takes about half a minute. You can leave this page; it keeps going and will be here when you come back.</p>
      {!planning && <div className="h-2 w-64 overflow-hidden rounded-full bg-hover"><div className="h-full bg-accent transition-all" style={{ width: `${(done / data.total) * 100}%` }} /></div>}
    </div>
  )
}

function Failed({ retry }: { retry: () => void }) {
  return (
    <div className="flex aspect-video w-full flex-col items-center justify-center gap-4 rounded-xl border border-line bg-surface p-6 text-center">
      <p className="text-lg font-semibold">The video could not be made</p>
      <p className="max-w-md text-text-2">Something went wrong on our side. This sometimes passes if you try again.</p>
      <Button variant="primary" onClick={retry}>Try again</Button>
    </div>
  )
}

/* ─── the full video: every chapter as its own video, like a lecture ─── */

function FullVideo({ documentId, courseTitle }: { documentId: string; courseTitle: string }) {
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const chosen = params.get('part') === null ? null : Number(params.get('part'))
  const lecture = useQuery({
    queryKey: ['lecture', documentId],
    queryFn: () => api.lecture(documentId),
    refetchInterval: (q) => (q.state.data && (q.state.data.making || q.state.data.parts.some((p) => p.status === 'planning' || p.status === 'working')) ? 2500 : false),
  })
  const [choosing, setChoosing] = useState(false)
  const start = useMemo(() => async (force: boolean, minutes?: number) => { await api.startLecture(documentId, force, minutes); await qc.invalidateQueries({ queryKey: ['lecture', documentId] }) }, [documentId, qc])
  const make = (minutes: number) => { setChoosing(false); void start(true, minutes) }
  if (lecture.error) return <ErrorState error={lecture.error} retry={() => void lecture.refetch()} />
  if (!lecture.data) return <Skeleton className="aspect-video w-full rounded-xl" />
  const parts = lecture.data.parts
  const anyStarted = parts.some((p) => p.status !== 'none')
  const ready = parts.filter((p) => p.status === 'ready')
  const busy = lecture.data.making || parts.some((p) => p.status === 'planning' || p.status === 'working')
  const select = (part: number | null) => setParams(part === null ? {} : { part: String(part) }, { replace: true })
  const next = (part: number) => parts.find((p) => p.part > part && p.status === 'ready')?.part

  return (
    <>
      <LengthDialog open={choosing} onClose={() => setChoosing(false)} documentId={documentId} kind="full" onMake={make} />
      <header className="mb-6">
        <p className="text-sm font-medium text-accent-text">Full video</p>
        <h1 className="text-[28px] font-semibold leading-tight tracking-tight md:text-3xl">{courseTitle || 'Your course'}, as a lecture</h1>
        <p className="mt-1 max-w-2xl text-text-2">The whole document taught in order, chapter by chapter, with pictures and animations. Watch it like a class, or ask the tutor whenever something is unclear.</p>
      </header>

      {chosen !== null && parts.some((p) => p.part === chosen) && (
        <Chapter key={chosen} documentId={documentId} part={chosen} title={parts.find((p) => p.part === chosen)!.title}
          onEnded={next(chosen) === undefined ? undefined : () => select(next(chosen)!)} autoStart />
      )}

      {!anyStarted && !busy ? (
        <Card title="Make the full video">
          <p className="text-text-2">This turns every chapter of your document into a narrated, animated lesson. You choose the total length, up to 30 minutes per video, and it is shared out among the chapters. You can leave and come back.</p>
          <div className="mt-4"><Button variant="primary" onClick={() => setChoosing(true)}><Film aria-hidden className="size-4" /> Make the full video</Button></div>
        </Card>
      ) : (
        <Card title="Chapters" action={ready.length > 0 ? <Button size="sm" variant="primary" onClick={() => select(ready[0]!.part)}><Play aria-hidden className="size-4" /> Play all</Button> : undefined}>
          {busy && <p className="mb-3 flex items-center gap-2 text-sm text-text-2"><Spinner className="size-4 text-accent" />Making the chapters. The ones that are ready can be watched now.</p>}
          <ol className="grid min-w-0 grid-cols-1 gap-1.5">
            {parts.map((p) => <ChapterRow key={p.part} p={p} active={chosen === p.part} onWatch={() => { select(p.part); window.scrollTo({ top: 0, behavior: 'smooth' }) }} />)}
          </ol>
          {anyStarted && !busy && (
            <div className="mt-4 flex flex-wrap items-center gap-4 text-sm text-text-2">
              <span>About {minutes(parts.reduce((s, p) => s + p.seconds, 0))} minutes in all, in {parts.length} {parts.length === 1 ? 'video' : 'videos'}.</span>
              {parts.some((p) => p.status === 'none' || p.status === 'failed') && <button type="button" className="underline underline-offset-2" onClick={() => void start(false, lecture.data?.minutes ?? undefined)}>Make the missing chapters</button>}
              <button type="button" className="underline underline-offset-2" onClick={() => setChoosing(true)}>Make new versions</button>
            </div>
          )}
        </Card>
      )}
    </>
  )
}

function ChapterRow({ p, active, onWatch }: { p: LecturePart; active: boolean; onWatch: () => void }) {
  const ready = p.status === 'ready'
  const working = p.status === 'planning' || p.status === 'working'
  return (
    <li className={cx('flex min-w-0 items-center gap-3 rounded-lg border px-3 py-2.5', active ? 'border-accent bg-accent-soft' : 'border-line bg-surface')}>
      <span className={cx('flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold', ready ? 'bg-accent text-on-accent' : 'bg-sunken text-text-2')}>{ready ? <Check aria-hidden className="size-4" /> : p.part + 1}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{p.title}</span>
        <span className="block text-sm text-text-3">
          {ready ? `${minutes(p.seconds)} min` : working ? (p.total ? `Making: ${p.ready} of ${p.total} scenes` : 'Planning') : p.status === 'failed' ? 'Could not be made' : 'Waiting'}
        </span>
      </span>
      {working && <Spinner className="size-4 text-accent" />}
      {p.status === 'failed' && <Badge tone="error">Failed</Badge>}
      {ready && <Button size="sm" variant={active ? 'secondary' : 'primary'} onClick={onWatch}>{active ? 'Watching' : 'Watch'}</Button>}
    </li>
  )
}

function Chapter({ documentId, part, title, onEnded, autoStart }: { documentId: string; part: number; title: string; onEnded?: () => void; autoStart: boolean }) {
  const recap = useQuery({
    queryKey: ['recap', documentId, part],
    queryFn: () => api.recap(documentId, part),
    refetchInterval: (q) => (q.state.data && ['ready', 'failed'].includes(q.state.data.status) ? false : 1800),
  })
  return (
    <section aria-label={title} className="mb-8">
      <h2 className="mb-3 text-xl font-semibold">{title}</h2>
      {recap.error ? <ErrorState error={recap.error} retry={() => void recap.refetch()} /> : !recap.data ? <Skeleton className="aspect-video w-full rounded-xl" />
        : recap.data.status === 'ready' ? <Ready data={recap.data} documentId={documentId} part={part} onEnded={onEnded} autoStart={autoStart} />
        : recap.data.status === 'failed' ? <Failed retry={() => void api.startRecap(documentId, true, part).then(() => recap.refetch())} />
        : <Making data={recap.data} what="chapter" />}
    </section>
  )
}

/* ─── the player, with music and the tutor ─── */

function Ready({ data, documentId, part, redo, onEnded, autoStart = false }: { data: RecapData; documentId: string; part?: number; redo?: () => void; onEnded?: () => void; autoStart?: boolean }) {
  const player = useRef<PlayerRef>(null)
  const frame = useRef<HTMLDivElement>(null)
  const scenes = data.scenes
  const starts = useMemo(() => sceneStarts(scenes), [scenes])
  const [current, setCurrent] = useState(0)
  const [open, setOpen] = useState(false)
  const [asking, setAsking] = useState<string | null>(null)       // the narration at the moment the student asked
  const endedRef = useRef(onEnded)
  endedRef.current = onEnded
  // background music, made in the browser; it follows the video's play and pause
  const [music, setMusic] = useStored('lysify:recap-music', { on: true, volume: 0.5 })
  const synth = useRef(createMusic(music.volume))
  const wanted = useRef(music.on)
  wanted.current = music.on
  useEffect(() => {
    const p = player.current
    if (!p) return
    const begin = () => { if (wanted.current) synth.current.start() }
    const end = () => synth.current.stop()
    const finished = () => { synth.current.stop(); endedRef.current?.() }
    p.addEventListener('play', begin)
    p.addEventListener('pause', end)
    p.addEventListener('ended', finished)
    const engine = synth.current
    if (autoStart) void p.play()
    return () => { p.removeEventListener('play', begin); p.removeEventListener('pause', end); p.removeEventListener('ended', finished); engine.dispose() }
  }, [autoStart])
  useEffect(() => {
    synth.current.setVolume(music.volume)
    if (!music.on) synth.current.stop()
    else if (player.current?.isPlaying()) synth.current.start()
  }, [music])

  useEffect(() => {
    const p = player.current
    if (!p) return
    const onFrame = ({ detail }: { detail: { frame: number } }) => {
      let i = starts.length - 1
      while (i > 0 && (starts[i] ?? 0) > detail.frame) i--
      setCurrent(i)
    }
    p.addEventListener('frameupdate', onFrame)
    return () => p.removeEventListener('frameupdate', onFrame)
  }, [starts])

  const jump = (i: number) => {
    frame.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })   // on a phone the list is below the picture
    player.current?.seekTo(starts[i] ?? 0)
    void player.current?.play()
  }
  const ask = () => {
    player.current?.pause()
    if (player.current?.isFullscreen()) player.current.exitFullscreen()
    synth.current.stop()
    setAsking(scenes[current]?.narration ?? '')
  }
  const resume = () => { setAsking(null); void player.current?.play() }
  const sample = documentId === 'sample'

  return (
    <>
      <div ref={frame} onPointerDownCapture={() => synth.current.prime()} className="relative scroll-mt-16 overflow-hidden rounded-xl border border-line bg-surface shadow-float">
        <Player
          ref={player}
          component={RecapVideo}
          inputProps={{ scenes, media: sample ? null : `/api/documents/${encodeURIComponent(documentId)}/recap`, query: part === undefined ? '' : `?part=${part}`, part }}
          durationInFrames={totalFrames(scenes)}
          compositionWidth={1280}
          compositionHeight={720}
          fps={FPS}
          controls
          clickToPlay
          doubleClickToFullscreen
          spaceKeyToPlayOrPause
          acknowledgeRemotionLicense
          style={{ width: '100%', aspectRatio: '16 / 9' }}
        />
        {!sample && asking === null && (
          <button type="button" onClick={ask} aria-label="Ask the tutor a question about this part"
            className="absolute right-3 top-3 inline-flex min-h-10 items-center gap-2 rounded-full border-2 border-accent bg-white px-4 text-sm font-semibold text-accent shadow-float transition-transform hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2">
            <Mic aria-hidden className="size-4" /> Ask the tutor
          </button>
        )}
      </div>
      {asking !== null && (
        <div className="mt-3 overflow-hidden rounded-xl border border-accent">
          <VoiceView compact title="Ask the tutor" document_id={documentId} lesson_id={null} mode="video" watching={asking} onClose={resume} />
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        {!sample && asking === null && (
          <Button variant="primary" onClick={ask}><Mic aria-hidden className="size-4" /> Have a doubt? Ask the tutor</Button>
        )}
        {!sample && <ShareVideo documentId={documentId} part={part} title={data.title} />}
        <button type="button" aria-pressed={music.on} onClick={() => { synth.current.prime(); setMusic({ ...music, on: !music.on }) }}
          className="inline-flex min-h-9 items-center gap-2 rounded-full border border-line-strong bg-surface px-3.5 text-sm font-medium hover:bg-hover">
          {music.on ? <MusicIcon aria-hidden className="size-4 text-accent" /> : <VolumeX aria-hidden className="size-4 text-text-3" />}
          Music {music.on ? 'on' : 'off'}
        </button>
        {music.on && (
          <label className="flex items-center gap-2 text-sm text-text-2">
            Volume
            <input type="range" min={0} max={1} step={0.05} value={music.volume} aria-label="Music volume" onChange={(e) => setMusic({ ...music, volume: Number(e.target.value) })} className="w-28 accent-[var(--accent)]" />
          </label>
        )}
      </div>
      <p className="mt-3 flex items-start gap-2 text-sm text-text-2"><Lightbulb aria-hidden className="mt-0.5 size-4 shrink-0 text-accent" />On the “pause and think” scenes, answer in your head before the answer appears. That is what makes it stick. Not clear? Press “Ask the tutor” and just talk.</p>

      <div className="mt-6 grid gap-6 md:grid-cols-[minmax(0,1fr)_280px]">
        <Card title="Scenes">
          <ol className="grid gap-1 sm:grid-cols-2">
            {scenes.map((s, i) => (
              <li key={s.index}>
                <button type="button" onClick={() => jump(i)} aria-current={i === current ? 'true' : undefined}
                  className={cx('flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-hover', i === current && 'bg-accent-soft')}>
                  <span className={cx('flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold', i === current ? 'bg-accent text-on-accent' : 'bg-sunken text-text-2')}>{i + 1}</span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{NAMES[s.block] ?? 'Scene'}</span>
                    {s.extra && <span className="block text-xs text-accent-text">Beyond your notes</span>}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </Card>
        <div className="space-y-4">
          <Card title="Now test yourself">
            <div className="grid gap-2">
              <ButtonLink to={`/app/quiz?document=${documentId}`} variant="primary">Take a quiz</ButtonLink>
              <ButtonLink to={`/app/flashcards?document=${documentId}`}>Make flashcards</ButtonLink>
              {!sample && part === undefined && <ButtonLink to={`/app/recap/${documentId}`}><GraduationCap aria-hidden className="size-4" /> Watch the full video</ButtonLink>}
            </div>
          </Card>
          <div className="flex flex-col items-start gap-2">
            <button type="button" onClick={() => setOpen((v) => !v)} className="text-sm text-text-2 underline underline-offset-2">{open ? 'Hide' : 'Show'} what the voice says</button>
            {redo && <button type="button" onClick={redo} className="text-sm text-text-2 underline underline-offset-2">Make a new version</button>}
          </div>
        </div>
      </div>
      {open && (
        <Card className="mt-4" title="Transcript">
          <ol className="space-y-3 text-text-2">{scenes.map((s) => <li key={s.index}>{s.narration || '—'}</li>)}</ol>
          {!sample && hasExtra(scenes) && <p className="mt-4 text-sm text-text-3">Scenes marked “Beyond your notes” come from the web and general knowledge, not from your material. Check them before relying on them.</p>}
        </Card>
      )}
    </>
  )
}

const hasExtra = (scenes: { extra: boolean }[]) => scenes.some((s) => s.extra)
