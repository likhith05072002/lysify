import { ChartNoAxesColumn, Home, Library, TriangleAlert, User } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Navigate, NavLink, Outlet, ScrollRestoration, useLocation, useNavigate, useRouteError } from 'react-router'
import { api, ApiError } from '@/api'
import type { SessionEvent } from '@/api/client'
import { hours } from '@/components/format'
import { ButtonLink, cx, ErrorState, Loading, Logo, Modal } from '@/components/ui'
import { LimitContent } from '@/features/billing/LimitContent'
import { MiniPlayer } from '@/features/player/MiniPlayer'
import { PlayerProvider } from '@/features/player/PlayerProvider'
import { TimeMeter } from '@/features/billing/TimeMeter'
import { queryClient, useMe, useUsage } from './session'

export function DemoBadge() {
  if (!api.isMock) return null
  return (
    <span className="pointer-events-none fixed left-1/2 top-[env(safe-area-inset-top)] z-50 -translate-x-1/2 whitespace-nowrap rounded-b-sm bg-warning-soft px-2 text-[10px] font-semibold leading-4 text-warning">
      Demo data
    </span>
  )
}

export function RootLayout() {
  const navigate = useNavigate()
  useEffect(() => {
    const onSession = (event: Event) => {
      // Only a session we actually had can "expire".
      if ((event as CustomEvent<SessionEvent>).detail === 'unauthorized' && queryClient.getQueryData(['me'])) {
        queryClient.clear()
        void navigate('/signin?expired=1')
      }
    }
    window.addEventListener('lysifi:session', onSession)
    return () => window.removeEventListener('lysifi:session', onSession)
  }, [navigate])
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-surface focus:p-3">
        Skip to content
      </a>
      <DemoBadge />
      <Outlet />
      {import.meta.env.VITE_PREVIEW !== 'true' && <ScrollRestoration />}
    </>
  )
}

export function RouteError() {
  const error = useRouteError()
  return (
    <main className="mx-auto max-w-lg p-6">
      <ErrorState error={error} retry={() => location.reload()} />
    </main>
  )
}

export function RequireAuth() {
  const me = useMe()
  const { pathname, search } = useLocation()
  if (me.isPending) return <Loading label="Signing you in" />
  if (me.error) {
    if (me.error instanceof ApiError && me.error.status === 401) return <Navigate to={`/signin?next=${encodeURIComponent(pathname + search)}`} replace />
    return (
      <main className="mx-auto max-w-lg p-6">
        <ErrorState error={me.error} retry={() => void me.refetch()} />
      </main>
    )
  }
  if (!me.data.onboarded && pathname !== '/onboarding') return <Navigate to="/onboarding" replace />
  return <Outlet />
}

/** Everything behind onboarding: the audio player lives here so it survives navigation. */
export function Authed() {
  const [outOfTime, setOutOfTime] = useState(false)
  useEffect(() => {
    const on = (event: Event) => (event as CustomEvent<SessionEvent>).detail === 'out_of_time' && setOutOfTime(true)
    window.addEventListener('lysifi:session', on)
    return () => window.removeEventListener('lysifi:session', on)
  }, [])
  return (
    <PlayerProvider>
      <Outlet />
      <Modal open={outOfTime} onClose={() => setOutOfTime(false)} title="Tutor time used up">
        <LimitContent onNavigate={() => setOutOfTime(false)} />
      </Modal>
    </PlayerProvider>
  )
}

export function UsageBanner() {
  const { level, remaining } = useUsage()
  if (level === 'ok') return null
  return (
    <div role="status" className={cx('mb-6 flex flex-wrap items-center gap-3 rounded-md p-3', level === 'reached' ? 'bg-error-soft text-error' : 'bg-warning-soft text-warning')}>
      <TriangleAlert aria-hidden className="size-5 shrink-0" />
      <p className="min-w-0 flex-1">{level === 'reached' ? 'You have used all your tutor time this month. Reading and flashcards still work.' : `Over 80% of your tutor time is used. About ${hours(Math.round(remaining / 360) * 360)} left.`}</p>
      <ButtonLink size="sm" to="/app/upgrade">
        {level === 'reached' ? 'See options' : 'Plan options'}
      </ButtonLink>
    </div>
  )
}

// The same three places on a phone and on a laptop.
const NAV = [
  { to: '/app', label: 'Home', icon: Home, end: true },
  { to: '/app/library', label: 'Library', icon: Library, end: false },
  { to: '/app/progress', label: 'Progress', icon: ChartNoAxesColumn, end: false },
  { to: '/app/profile', label: 'Account', icon: User, end: false },
]

export function BottomNav() {
  return (
    <nav aria-label="Main" className="safe-bottom border-t border-line bg-surface/95 backdrop-blur md:hidden">
      <ul className="grid grid-cols-4">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <li key={to}>
            <NavLink to={to} end={end} className={({ isActive }) => cx('flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium', isActive ? 'text-accent-text' : 'text-text-3')}>
              <Icon aria-hidden className="size-5" />
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}

export function AppShell() {
  const me = useMe()
  const items = NAV.slice(0, 3) // the account link sits at the bottom of the sidebar
  return (
    <div className="md:grid md:grid-cols-[248px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface px-4 py-5 md:flex">
        <div className="px-2"><Logo to="/app" /></div>
        <nav aria-label="Main" className="mt-8 flex flex-col gap-1">
          {items.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => cx('flex min-h-10 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors', isActive ? 'bg-sunken text-text' : 'text-text-3 hover:bg-sunken hover:text-text')}>
              <Icon aria-hidden className="size-[18px]" strokeWidth={1.75} />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto space-y-2 border-t border-line pt-4">
          <TimeMeter />
          <Link to="/app/profile" className="flex items-center gap-3 rounded-md p-2 hover:bg-sunken">
            <span aria-hidden className="flex size-8 items-center justify-center rounded-full bg-text text-sm font-semibold text-bg">{me.data?.name.charAt(0)}</span>
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{me.data?.name}</span>
            <span className="text-xs text-text-3">Settings</span>
          </Link>
        </div>
      </aside>
      <div className="min-w-0">
        <main id="main" className="mx-auto w-full max-w-6xl px-4 pb-40 pt-6 md:px-12 md:pb-28 md:pt-10">
          <UsageBanner />
          <Outlet />
        </main>
        <div className="fixed inset-x-0 bottom-0 z-30 md:left-[248px]">
          <MiniPlayer />
          <BottomNav />
        </div>
      </div>
    </div>
  )
}
