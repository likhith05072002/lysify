import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { api, type LearningStyle, type StudyKind } from '@/api'
import { errorText } from '@/components/format'
import { useTitle } from '@/components/hooks'
import { Button, cx, Field, inputClass, Logo } from '@/components/ui'
import { queryClient, useMe } from '@/app/session'

const STUDYING: [StudyKind, string][] = [['college', 'A college subject'], ['exam', 'Exam prep'], ['professional', 'A professional skill'], ['personal', 'A personal interest']]
const STYLES: [LearningStyle, string][] = [['listening', 'Listening'], ['reading', 'Reading'], ['conversation', 'Conversation'], ['quizzes', 'Quizzes'], ['mix', 'A mix']]

const Choice = ({ on, children, onClick }: { on: boolean; children: string; onClick: () => void }) => (
  <button type="button" aria-pressed={on} onClick={onClick} className={cx('min-h-12 rounded-md border px-4 text-left font-medium', on ? 'border-accent bg-accent-soft text-accent-text' : 'border-line-strong bg-surface hover:bg-hover')}>
    {children}
  </button>
)

export default function Onboarding() {
  useTitle('Welcome')
  const me = useMe()
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [studying, setStudying] = useState<StudyKind | null>(null)
  const [goal, setGoal] = useState('')
  const [exam, setExam] = useState('')
  const [styles, setStyles] = useState<LearningStyle[]>([])
  const [age, setAge] = useState(false)
  const [terms, setTerms] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const consented = !!me.data?.age_confirmed && !!me.data.terms_accepted_at

  if (me.data?.onboarded && !busy) return <Navigate to="/app" replace />
  // Questions are skippable; age and terms are not (unless already given).
  const current = step

  async function finish() {
    setBusy(true)
    setError(null)
    try {
      const user = await api.updateProfile({ studying, goal: goal.trim() || null, exam_date: exam || null, styles, age_confirmed: true, accept_terms: true, onboarded: true })
      queryClient.setQueryData(['me'], user)
      void navigate('/app', { replace: true })
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  const toggle = (s: LearningStyle) => setStyles((all) => (all.includes(s) ? all.filter((x) => x !== s) : [...all, s]))

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col px-6 py-5">
      <div className="flex items-center justify-between">
        <Logo />
        {current < 3 && <Button variant="ghost" onClick={() => (consented ? void finish() : setStep(3))}>Skip all</Button>}
      </div>
      <main id="main" className="flex flex-1 flex-col justify-center py-10">
        <p className="text-sm font-medium text-text-3">Step {current + 1} of 4</p>
        {current === 0 && (
          <>
            <h1 className="mt-1 text-3xl font-semibold">What are you studying?</h1>
            <div className="mt-6 grid gap-2">{STUDYING.map(([k, label]) => <Choice key={k} on={studying === k} onClick={() => setStudying(k)}>{label}</Choice>)}</div>
          </>
        )}
        {current === 1 && (
          <>
            <h1 className="mt-1 text-3xl font-semibold">What’s your goal?</h1>
            <div className="mt-6 space-y-4">
              <Field label="Goal"><input className={inputClass} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Pass my biology midterm" /></Field>
              <Field label="Exam date (optional)"><input type="date" className={inputClass} value={exam} onChange={(e) => setExam(e.target.value)} /></Field>
            </div>
          </>
        )}
        {current === 2 && (
          <>
            <h1 className="mt-1 text-3xl font-semibold">How do you like to learn?</h1>
            <p className="mt-1 text-text-2">Pick any that fit.</p>
            <div className="mt-6 grid gap-2 sm:grid-cols-2">{STYLES.map(([k, label]) => <Choice key={k} on={styles.includes(k)} onClick={() => toggle(k)}>{label}</Choice>)}</div>
          </>
        )}
        {current === 3 && (
          <>
            <h1 className="mt-1 text-3xl font-semibold">Before you start</h1>
            <div className="mt-6 space-y-3">
              <label className="flex min-h-11 items-start gap-3"><input type="checkbox" className="mt-1 size-4 accent-[var(--accent)]" checked={age} onChange={(e) => setAge(e.target.checked)} />I am 13 or older.</label>
              <label className="flex min-h-11 items-start gap-3">
                <input type="checkbox" className="mt-1 size-4 accent-[var(--accent)]" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
                <span>I accept the <Link to="/terms" target="_blank" className="underline">Terms</Link> and <Link to="/privacy" target="_blank" className="underline">Privacy Policy</Link>.</span>
              </label>
            </div>
          </>
        )}
        {error && <p role="alert" className="mt-4 text-error">{error}</p>}
        <div className="mt-8 flex gap-2">
          {current > 0 && <Button variant="ghost" onClick={() => setStep(current - 1)}>Back</Button>}
          {current < 3 ? (
            <>
              <Button className="ml-auto" onClick={() => setStep(current + 1)}>Skip</Button>
              <Button variant="primary" onClick={() => setStep(current + 1)}>Continue</Button>
            </>
          ) : (
            <Button variant="primary" className="ml-auto" busy={busy} disabled={!age || !terms} onClick={() => void finish()}>Start learning</Button>
          )}
        </div>
      </main>
    </div>
  )
}
