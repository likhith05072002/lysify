import { Camera, Check, ClipboardPaste, Coffee, FileUp, Hand, Headphones, MessageSquare, Mic, Pause, Target, Text, Volume2 } from 'lucide-react'
import { lazy, Suspense, useEffect } from 'react'
import { useLocation } from 'react-router'
import { hours, money } from '@/components/format'
import { useTitle } from '@/components/hooks'
import { ButtonLink, cx, ErrorState, Skeleton } from '@/components/ui'
import { usePlans } from '@/app/session'
import { SiteFrame } from './Chrome'

const Examples = lazy(() => import('./Examples'))       // brings the video player with it, so it waits its turn

const FEATURES = [
  { icon: Hand, title: 'Interrupt by just talking', text: 'No button, no wake word. Start speaking and it stops mid-sentence, answers you, then picks up where it was.' },
  { icon: Headphones, title: 'Works on the train', text: 'It learns your voice as you go, so announcements, traffic and people nearby don’t stop it. Only you do.' },
  { icon: Text, title: 'Read along', text: 'Your material is on screen while you listen, with the part being explained highlighted.' },
  { icon: Target, title: 'Taught the way you need', text: 'Preparing for an interview? An exam? Tell it in your own words and it teaches, quizzes and corrects you that way.' },
  { icon: ClipboardPaste, title: 'Anything you’re studying', text: 'Upload a PDF or slides, paste a page from an online course, even one behind a login, or take a photo of a page or whiteboard.' },
  { icon: Coffee, title: 'Breaks when you need them', text: 'Say “wait three minutes” and it goes quiet, then asks if you’re ready to carry on.' },
]

const STEPS = [
  { icon: FileUp, title: 'Add what you’re learning', text: 'A book, notes, slides, a web page or a photo. It becomes a course in under a minute.' },
  { icon: Volume2, title: 'Listen to it explained', text: 'A tutor explains it in plain words with everyday examples, not reading it out.' },
  { icon: MessageSquare, title: 'Talk back', text: 'Ask anything at any time. It asks you questions too, and tells you what you got right and what you missed.' },
]

const USES = [
  ['Interview prep', '“Explain each topic, then have me explain it back like in an interview and correct me.”'],
  ['Exams', '“Quiz me on chapter 4 and go over what I get wrong.”'],
  ['Online courses', '“Teach me this module I paid for; I’ll paste each lesson.”'],
  ['Work', '“Walk me through this 40-page policy on my commute.”'],
]

/** A still of the class screen: the product, not an illustration of it. */
function ClassPreview() {
  return (
    <div aria-hidden className="overflow-hidden rounded-2xl border border-line bg-surface shadow-float">
      <div className="flex items-center gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">How caching works</p>
          <p className="text-xs text-text-3">Part 2 of 4</p>
        </div>
        <span className="rounded-md border border-line-strong px-2.5 py-1 text-xs font-medium">End</span>
      </div>
      <div className="flex h-[3px] gap-0.5"><span className="flex-1 bg-accent" /><span className="flex-1 bg-accent" /><span className="flex-1 bg-line" /><span className="flex-1 bg-line" /></div>
      <div className="grid sm:grid-cols-[1fr_200px]">
        <div className="reading space-y-2 px-5 py-4 text-[15px] leading-relaxed text-text-2">
          <p className="font-sans text-base font-semibold text-text">Cache hits and misses</p>
          <p>A cache stores the results of expensive work so the next request is fast.</p>
          <p className="-mx-2 rounded-md bg-accent-soft px-2 py-1 text-text">When the answer is already in the cache it is a hit. When it is not, it is a miss: the system computes it and stores it.</p>
          <p>When a cache is full, LRU removes the item nobody has asked for in the longest time.</p>
        </div>
        <div className="hidden space-y-2.5 border-l border-line bg-sunken/50 p-3 text-xs leading-relaxed sm:block">
          <p className="text-text-2">Think of it like a notebook of answers you already worked out.</p>
          <p className="ml-4 rounded-2xl rounded-br-md bg-accent px-3 py-2 text-on-accent">Wait, what happens when it’s full?</p>
          <p className="text-text-2">Good question. Something has to go, usually what you haven’t looked at in ages.</p>
        </div>
      </div>
      <div className="flex items-center gap-3 border-t border-line px-4 py-3">
        <span className="relative flex size-9 items-center justify-center">
          <span className="absolute inset-0 animate-ping rounded-full bg-accent/20" />
          <span className="size-7 rounded-full border-2 border-accent bg-accent-soft" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-tight">Answering</p>
          <p className="truncate text-xs text-text-3">Talk any time to interrupt</p>
        </div>
        <span className="flex size-9 items-center justify-center rounded-md text-text-2"><Mic className="size-4" /></span>
        <span className="flex size-9 items-center justify-center rounded-md text-text-2"><Pause className="size-4" /></span>
        <span className="flex items-center gap-1.5 rounded-md bg-accent px-3.5 py-2 text-sm font-medium text-on-accent"><Hand className="size-4" /> Ask</span>
      </div>
    </div>
  )
}

function Pricing() {
  const plans = usePlans()
  if (plans.error) return <ErrorState error={plans.error} retry={() => void plans.refetch()} />
  if (!plans.data) return <Skeleton className="h-64" />
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {plans.data.items.map((p) => (
        <div key={p.id} className={cx('rounded-2xl border p-6 md:p-8', (p.price_cents > 0) === plans.data.payments_enabled ? 'border-accent bg-surface ring-1 ring-accent' : 'border-line bg-surface')}>
          <div className="flex items-baseline justify-between">
            <h3 className="text-lg font-semibold">{p.name}</h3>
            {!!p.price_cents && !plans.data.payments_enabled && <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent-text">Coming soon</span>}
          </div>
          <p className="mt-4"><span className="text-4xl font-semibold tracking-tight tabular-nums">{money(p.price_cents)}</span>{p.price_cents ? <span className="text-text-3"> / month</span> : null}</p>
          <ul className="mt-6 space-y-3 text-[15px]">
            <li className="flex gap-3"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-accent" />{hours(p.tutor_seconds_per_month)} of tutor time a month</li>
            <li className="flex gap-3"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-accent" />Every feature: voice, read-along, photos, quizzes</li>
            {p.extra && <li className="flex gap-3"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-accent" />{hours(p.extra.seconds)} more for {money(p.extra.price_cents)}</li>}
          </ul>
          {(!p.price_cents || plans.data.payments_enabled) && <ButtonLink variant="primary" size="lg" className="mt-8 w-full" to="/signin">{p.price_cents ? 'Get started' : 'Start free'}</ButtonLink>}
        </div>
      ))}
    </div>
  )
}

export default function Landing() {
  useTitle('An AI tutor you can interrupt')
  const { hash } = useLocation()
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [hash])

  return (
    <SiteFrame>
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-16 pt-12 md:grid-cols-[1fr_1.05fr] md:pb-24 md:pt-20">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-text-2">
            <span className="size-1.5 rounded-full bg-success" /> An AI tutor you can interrupt
          </p>
          <h1 className="mt-5 text-[40px] font-semibold leading-[1.05] tracking-tight md:text-[56px]">
            Your own material, <span className="text-accent">taught to you</span> out loud.
          </h1>
          <p className="mt-5 max-w-lg text-lg leading-relaxed text-text-2">
            Upload a book, paste your notes or just list the topics. Lysify explains it like a private tutor, stops the moment you speak, and checks you really got it.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink variant="primary" size="lg" to="/signin">Start learning free</ButtonLink>
            <ButtonLink variant="ghost" size="lg" to="/#how">How it works</ButtonLink>
          </div>
          <p className="mt-4 text-sm text-text-3">Free to try in your browser. No account, no card.</p>
        </div>
        <ClassPreview />
      </section>

      <section id="how" className="scroll-mt-4 border-y border-line bg-surface">
        <div className="mx-auto max-w-6xl px-5 py-16 md:py-20">
          <h2 className="text-3xl font-semibold tracking-tight">How it works</h2>
          <ol className="mt-10 grid gap-8 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <span className="flex size-11 items-center justify-center rounded-full bg-accent-soft text-accent"><s.icon aria-hidden className="size-5" /></span>
                <h3 className="mt-4 text-lg font-semibold"><span className="text-text-3">{i + 1}. </span>{s.title}</h3>
                <p className="mt-2 leading-relaxed text-text-2">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="features" className="mx-auto max-w-6xl scroll-mt-4 px-5 py-16 md:py-24">
        <h2 className="max-w-xl text-3xl font-semibold tracking-tight">Built for learning on the move, not just at a desk</h2>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-2xl border border-line bg-surface p-6">
              <f.icon aria-hidden className="size-5 text-accent" />
              <h3 className="mt-4 font-semibold">{f.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-text-2">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-y border-line bg-surface">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 md:grid-cols-2 md:py-24">
          <div>
            <p className="text-sm font-medium text-accent-text">Interview practice</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight">It doesn’t just explain. It makes you explain.</h2>
            <p className="mt-4 text-lg leading-relaxed text-text-2">Tell it you’re preparing for an interview. It teaches a topic, asks you to explain it back the way you would to an interviewer, then tells you exactly what was missing and how to say it better.</p>
          </div>
          <div className="space-y-3 rounded-2xl border border-line bg-bg p-5 text-[15px] leading-relaxed">
            <p className="text-text-2"><span className="font-medium text-text">Tutor:</span> In an interview, how would you explain what a cache is?</p>
            <p className="ml-8 rounded-2xl rounded-br-md bg-accent px-4 py-2.5 text-on-accent">It keeps results so the next time it’s quicker, and when it’s full you remove old stuff.</p>
            <p className="text-text-2"><span className="font-medium text-text">Tutor:</span> Good start. But you skipped the word that matters most: <span className="font-medium text-text">expensive</span>. A cache only pays off when the work you’re avoiding is costly, like a slow database query. Try again with that in.</p>
          </div>
        </div>
      </section>

      <Suspense fallback={null}><Examples /></Suspense>

      <section id="use-cases" className="scroll-mt-4 border-t border-line"><div className="mx-auto max-w-6xl px-5 py-16 md:py-24">
        <h2 className="text-3xl font-semibold tracking-tight">What you can use it for</h2>
        <ul className="mt-8 grid gap-4 md:grid-cols-2">
          {USES.map(([who, ask]) => (
            <li key={who} className="rounded-2xl border border-line bg-surface p-5">
              <p className="text-sm font-medium text-text-3">{who}</p>
              <p className="reading mt-1 text-lg text-text">{ask}</p>
            </li>
          ))}
        </ul>
        <div className="mt-8 flex flex-wrap gap-6 text-sm text-text-2">
          <span className="flex items-center gap-2"><FileUp aria-hidden className="size-4 text-accent" /> PDF, Word, slides, text</span>
          <span className="flex items-center gap-2"><ClipboardPaste aria-hidden className="size-4 text-accent" /> Pasted web pages</span>
          <span className="flex items-center gap-2"><Camera aria-hidden className="size-4 text-accent" /> Photos of pages and boards</span>
        </div>
      </div></section>

      <section id="pricing" className="scroll-mt-4 border-t border-line bg-surface">
        <div className="mx-auto max-w-4xl px-5 py-16 md:py-24">
          <h2 className="text-center text-3xl font-semibold tracking-tight">Simple pricing</h2>
          <p className="mt-3 text-center text-text-2">Tutor time is the time a class is running. Breaks don’t count.</p>
          <div className="mt-10"><Pricing /></div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-16 text-center md:py-24">
        <h2 className="text-3xl font-semibold tracking-tight md:text-4xl">Your next chapter, explained.</h2>
        <p className="mt-3 text-lg text-text-2">Add something you’re learning and start a class in a minute.</p>
        <ButtonLink variant="primary" size="lg" to="/signin" className="mt-8">Start learning free</ButtonLink>
      </section>
    </SiteFrame>
  )
}
