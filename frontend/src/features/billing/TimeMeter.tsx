import { Link } from 'react-router'
import { duration, hours } from '@/components/format'
import { ProgressBar } from '@/components/ui'
import { useUsage } from '@/app/session'

/** Quiet, always visible. */
export function TimeMeter() {
  const { data, ratio, level, remaining, total } = useUsage()
  if (!data) return null
  return (
    <Link to="/app/upgrade" className="block rounded-md p-2 text-sm hover:bg-hover">
      <span className="mb-1.5 flex justify-between gap-2 text-text-2">
        <span>Tutor time</span>
        <span className="tabular-nums">{duration(remaining)} left</span>
      </span>
      <ProgressBar value={ratio} label={`Tutor time used out of ${hours(total)}`} tone={level === 'ok' ? 'accent' : level === 'warning' ? 'warning' : 'error'} />
    </Link>
  )
}
