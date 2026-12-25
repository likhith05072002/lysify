import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '@/api'
import { errorText } from '@/components/format'
import { Button } from '@/components/ui'
import { queryClient } from '@/app/session'
import { source } from '@/app/source'

/** Into the app without an account: one tick and one button. */
export function GuestStart({ minutes }: { minutes: number }) {
  const [agreed, setAgreed] = useState(false)
  const [asked, setAsked] = useState(false)          // pressed before ticking
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const start = () => {
    if (!agreed) return setAsked(true)
    setBusy(true)
    setError(null)
    api.startAsGuest(source()).then((user) => queryClient.setQueryData(['me'], user)).catch((e) => { setError(errorText(e)); setBusy(false) })
  }
  return (
    <div>
      <label className="flex cursor-pointer items-start gap-3 text-[15px] leading-snug">
        <input type="checkbox" checked={agreed} onChange={(e) => { setAgreed(e.target.checked); setAsked(false) }} aria-describedby={asked ? 'agree-first' : undefined} className="mt-0.5 size-5 shrink-0 accent-[var(--accent)]" />
        <span>I am 13 or older and accept the <Link className="underline underline-offset-2" to="/terms">Terms</Link> and <Link className="underline underline-offset-2" to="/privacy">Privacy Policy</Link>.</span>
      </label>
      {asked && <p id="agree-first" role="alert" className="mt-2 text-sm text-error">Tick the box to continue.</p>}
      <Button variant="primary" size="lg" busy={busy} className="mt-5 w-full" onClick={start}>{busy ? 'Opening…' : 'Start now, no account'}</Button>
      <p className="mt-2 text-center text-sm text-text-3">{minutes} minutes of tutor time to try it. No card.</p>
      {error && <p role="alert" className="mt-3 text-sm text-error">{error}</p>}
    </div>
  )
}
