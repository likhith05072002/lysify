import { api } from '@/api'
import { Button } from '@/components/ui'
import { useMe, useSignInOptions } from '@/app/session'

/** Tells a guest what happens to their work, and how to keep it. */
export function GuestNote({ className }: { className?: string }) {
  const me = useMe()
  const options = useSignInOptions()
  if (!me.data?.guest || !options.data) return null
  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-4 text-sm">
        <p className="min-w-0 flex-1 basis-64 text-text-2">
          <span className="font-medium text-text">You’re trying Lysify as a guest.</span>{' '}
          {options.data.google ? 'Sign in to keep your courses and get an hour of tutor time every month.' : 'Your courses stay in this browser for 30 days.'}
        </p>
        {options.data.google && <Button size="sm" variant="primary" onClick={() => void api.signIn(location.pathname + location.search)}>Continue with Google</Button>}
      </div>
    </div>
  )
}
