import { useEffect, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { api } from '@/api'
import { errorText } from '@/components/format'
import { useTitle } from '@/components/hooks'
import { Button, Loading, Logo } from '@/components/ui'
import { queryClient, useMe, useSignInOptions } from '@/app/session'
import { GuestStart } from './GuestStart'

const GoogleMark = () => (
  <svg aria-hidden viewBox="0 0 24 24" className="size-5">
    <path fill="#4285F4" d="M23 12.3c0-.8-.1-1.5-.2-2.3H12v4.3h6.2a5.3 5.3 0 0 1-2.3 3.5v2.9h3.7c2.200-2 3.4-5 3.400-8.4z" />
    <path fill="#34A853" d="M12 23.500c3.100 0 5.700-1 7.600-2.800l-3.700-2.900c-1 .700-2.300 1.100-3.9 1.100-3 0-5.500-2-6.4-4.700H1.800v3A11.500 11.500 0 0 0 12 23.500z" />
    <path fill="#FBBC05" d="M5.600 14.2a6.900 6.900 0 0 1 0-4.400v-3H1.800a11.500 11.500 0 0 0 0 10.4z" />
    <path fill="#EA4335" d="M12 5.100c1.700 0 3.200.600 4.400 1.700l3.300-3.3A11.5 11.5 0 0 0 1.800 6.800l3.800 3C6.500 7.100 9 5.100 12 5.100z" />
  </svg>
)

/** Only same-origin paths may be used as a return target. */
const safeNext = (next: string | null) => (next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : '/app')

export default function SignIn() {
  useTitle('Start learning')
  const options = useSignInOptions()
  const [search] = useSearchParams()
  const me = useMe()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(search.get('error') ? 'Google sign-in didn’t finish. Please try again.' : null)
  const next = safeNext(search.get('next'))

  // Restore the button if the browser returns here from Google via the back-forward cache.
  useEffect(() => {
    const restore = () => setBusy(false)
    window.addEventListener('pageshow', restore)
    return () => window.removeEventListener('pageshow', restore)
  }, [])

  if (options.isPending || (me.isPending && !search.get('expired'))) return <Loading />
  const google = options.data?.google ?? true              // if we could not ask, offer the usual way in
  const guest = !!options.data?.guest && !search.get('expired')
  if (me.data && !search.get('expired')) return <Navigate to={next} replace />

  return (
    <div className="grid min-h-dvh md:grid-cols-[1fr_1.1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-accent p-10 text-on-accent md:flex">
        <svg aria-hidden viewBox="0 0 400 400" className="absolute -bottom-24 -right-24 size-[520px] opacity-20">
          <g fill="none" stroke="currentColor">{[60, 100, 140, 180, 220].map((r) => <circle key={r} cx="300" cy="300" r={r} />)}</g>
        </svg>
        <p className="text-lg font-semibold">Lysify</p>
        <div className="relative max-w-sm">
          <p className="text-3xl font-semibold leading-tight tracking-tight">Your own material, taught to you out loud.</p>
          <ul className="mt-6 space-y-2.5 text-[15px] opacity-90">
            <li>Interrupt any time by just talking</li>
            <li>Read along while it explains</li>
            <li>Practise explaining it back, and get corrected</li>
          </ul>
        </div>
        <p className="relative text-sm opacity-70">Books, notes, slides, photos or just a topic</p>
      </aside>
      <div className="flex flex-col px-6 py-5">
        <div className="md:hidden"><Logo /></div>
        <main id="main" className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          {search.get('expired') && <p role="status" className="mb-6 rounded-lg bg-warning-soft p-3 text-sm text-warning">Your session expired. Sign in again to pick up where you left off.</p>}
          <h1 className="text-[28px] font-semibold tracking-tight">Welcome to Lysify</h1>
          <p className="mt-2 text-text-2">{guest ? 'Try it right now. You can make an account later and keep your work.' : google ? 'Sign in, or create your free account with the same button.' : 'All of today’s free tries are taken. New ones open tomorrow.'}</p>
          {guest && <div className="mt-8"><GuestStart minutes={Math.round((options.data?.guest_seconds ?? 0) / 60)} /></div>}
          {guest && google && <p className="mt-8 flex items-center gap-3 text-sm text-text-3 before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">or, for an hour every month</p>}
          {google && <Button
            size="lg"
            busy={busy}
            className={guest ? 'mt-5 w-full' : 'mt-8 w-full'}
            onClick={() => { setBusy(true); setError(null); void api.signIn(next).then(() => (api.isMock ? queryClient.resetQueries({ queryKey: ['me'] }) : undefined)).catch((e) => { setError(errorText(e)); setBusy(false) }) }}
          >
            {!busy && <GoogleMark />}
            {busy ? 'Opening Google…' : 'Continue with Google'}
          </Button>}
          {error && <p role="alert" className="mt-3 text-sm text-error">{error}</p>}
          {api.isMock && <p className="mt-3 text-sm text-text-3">Demo mode: no Google account is contacted. You’ll be signed in as a sample student.</p>}
          {google && !guest && <p className="mt-8 text-sm text-text-3">
            By continuing you agree to our <Link className="underline underline-offset-2" to="/terms">Terms</Link> and <Link className="underline underline-offset-2" to="/privacy">Privacy Policy</Link>.
          </p>}
          {!google && options.data?.code && <button type="button" className="mt-8 self-center text-sm text-text-3 underline underline-offset-2" onClick={() => void api.signIn(next)}>I have an access code</button>}
        </main>
      </div>
    </div>
  )
}
