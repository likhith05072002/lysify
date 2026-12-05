import { BookOpen, FileText, Pause, Play } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Badge, cx } from '@/components/ui'
import { useMediaQuery } from '@/components/hooks'

/** A scripted preview built from the product's own styles. Sample content only. */
const STEPS = ['Upload', 'Lesson plan', 'Lesson', 'Interrupt', 'Quiz'] as const

const Row = ({ n, title, min, on }: { n: number; title: string; min: number; on?: boolean }) => (
  <li className={cx('flex gap-3 rounded-md px-3 py-2', on && 'bg-accent-soft font-semibold text-accent-text')}>
    <span className="tabular-nums text-text-3">{n}</span><span className="flex-1">{title}</span><span className="text-text-3">{min} min</span>
  </li>
)

function Screen({ step }: { step: number }) {
  if (step === 0)
    return (
      <div className="flex h-full flex-col justify-center gap-4">
        <div className="flex items-center gap-4 rounded-lg border border-dashed border-line-strong p-5">
          <FileText aria-hidden className="size-8 text-accent" strokeWidth={1.5} />
          <div className="min-w-0"><p className="font-semibold">Cell Biology textbook.pdf</p><p className="text-sm text-text-3">512 pages · finding chapters</p></div>
        </div>
        <div className="h-1 rounded-full bg-hover"><div className="h-full w-3/5 rounded-full bg-accent" /></div>
      </div>
    )
  if (step === 1)
    return (
      <div>
        <p className="mb-2 text-sm font-semibold text-text-3">Chapter 1 · Energy and metabolism</p>
        <ol className="text-sm"><Row n={1} title="Why cells need ATP" min={9} on /><Row n={2} title="Glycolysis: splitting glucose" min={12} /><Row n={3} title="The Krebs cycle" min={14} /><Row n={4} title="The electron transport chain" min={15} /></ol>
      </div>
    )
  if (step === 2)
    return (
      <div className="reading">
        <p>Every cell has to pay for its work. <span className="sentence" data-current="true">It rarely pays with glucose directly.</span> Instead it uses a small molecule called adenosine triphosphate, or ATP.</p>
        <p className="mt-4 flex items-center gap-2 font-sans text-sm font-medium text-accent-text"><span className="size-2 rounded-full bg-accent" /> Your tutor is speaking · p. 42</p>
      </div>
    )
  if (step === 3)
    return (
      <div className="space-y-3 text-sm">
        <p className="ml-auto w-fit rounded-lg bg-sunken px-3 py-2 font-medium">Wait, why does splitting it release energy?</p>
        <div className="space-y-2 border-l-2 border-accent pl-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-accent-text"><BookOpen aria-hidden className="size-3.5" /> From your material</p>
          <p>ADP and phosphate are more stable than ATP and water. The difference is released.</p>
          <span className="inline-block rounded-sm border border-line-strong px-2 py-0.5 text-xs font-semibold">p. 43</span>
          <p className="font-medium">Can you guess why three phosphates in a row are crowded?</p>
        </div>
      </div>
    )
  return (
    <div className="text-sm">
      <p className="mb-3 text-base font-semibold">What is the net ATP gain of glycolysis?</p>
      {['1', '2', '4', '36'].map((c) => <p key={c} className={cx('mb-1.5 rounded-md border px-3 py-2', c === '2' ? 'border-success bg-success-soft font-semibold' : 'border-line')}>{c}{c === '2' && ' · Correct'}</p>)}
      <p className="text-text-2">Four are made, two are spent.</p>
    </div>
  )
}

export function Demo() {
  const [step, setStep] = useState(0)
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [playing, setPlaying] = useState(true)
  useEffect(() => {
    if (!playing || reduced) return
    const t = window.setTimeout(() => setStep((s) => (s + 1) % STEPS.length), 3800)
    return () => window.clearTimeout(t)
  }, [step, playing, reduced])
  return (
    <figure aria-label="Product demo" className="overflow-hidden rounded-lg border border-line-strong bg-surface shadow-float">
      <div className="flex items-center justify-between gap-2 border-b border-line bg-sunken px-4 py-2">
        <Badge>Demo · sample content</Badge>
        {!reduced && (
          <button type="button" onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pause demo' : 'Play demo'} className="flex size-9 items-center justify-center rounded-md hover:bg-hover">
            {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
          </button>
        )}
      </div>
      <div className="h-72 overflow-hidden p-5"><div key={step} className="h-full animate-[rise_0.35s_ease-out]"><Screen step={step} /></div></div>
      <div role="group" aria-label="Demo steps" className="grid grid-cols-5 border-t border-line">
        {STEPS.map((label, i) => (
          <button key={label} type="button" aria-pressed={i === step} onClick={() => { setStep(i); setPlaying(false) }} className={cx('min-h-12 border-t-2 px-0.5 text-[11px] font-semibold sm:text-xs', i === step ? 'border-accent text-accent-text' : 'border-transparent text-text-3')}>
            {label}
          </button>
        ))}
      </div>
    </figure>
  )
}
