import { useState } from 'react'
import { api, type CheckoutRequest } from '@/api'
import { date, duration, errorText, hours, money } from '@/components/format'
import { useTitle } from '@/components/hooks'
import { Badge, Button, ErrorState, PageHeader, ProgressBar, Skeleton } from '@/components/ui'
import { useMe, usePlans, useUsage } from '@/app/session'
import { GuestNote } from '@/features/auth/GuestNote'

export function PlanAndUsage() {
  const usage = useUsage()
  const plans = usePlans()
  const guest = !!useMe().data?.guest
  const [error, setError] = useState<string | null>(null)
  const error_ = usage.error ?? plans.error
  if (error_) return <ErrorState error={error_} retry={() => { void usage.refetch(); void plans.refetch() }} />
  if (!usage.data || !plans.data) return <Skeleton className="h-48" />
  const enabled = plans.data.payments_enabled
  const current = plans.data.items.find((p) => p.id === usage.data.plan_id)
  const go = (p: Promise<{ url: string }>) => p.then((r) => location.assign(r.url)).catch((e) => setError(errorText(e)))
  const buy = (request: CheckoutRequest) => void go(api.checkout(request))
  const pay = (label: string, request: CheckoutRequest) => (
    <Button variant="primary" disabled={!enabled} onClick={() => buy(request)}>{enabled ? label : `${label}: coming soon`}</Button>
  )

  return (
    <div className="space-y-8">
      <section aria-label="Usage">
        <div className="mb-2 flex flex-wrap justify-between gap-2">
          <p><strong>{guest ? 'Trying it out.' : `${current?.name} plan.`}</strong> {duration(usage.data.used_seconds)} used of {guest ? duration(usage.total) : hours(usage.total)}.</p>
          {!guest && <p className="text-text-3">Resets {date(usage.data.resets_at)}</p>}
        </div>
        <ProgressBar value={usage.ratio} label="Tutor time used" tone={usage.level === 'ok' ? 'accent' : usage.level === 'warning' ? 'warning' : 'error'} />
        {usage.level === 'reached' && <p role="status" className="mt-2 font-medium text-error">{guest ? 'That was all of the free try-out time.' : 'You’ve reached this month’s limit.'}</p>}
        <p className="mt-2 text-sm text-text-3">Tutor time is any time in a lesson, listening session or voice conversation.</p>
      </section>

      {!guest && <ul className="divide-y divide-line border-y border-line">
        {plans.data.items.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div>
              <p className="text-lg font-semibold">{p.name} {p.id === usage.data.plan_id && <Badge tone="accent">Current</Badge>}</p>
              <p className="text-text-2">{money(p.price_cents)}{p.price_cents > 0 && ' / month'} · {hours(p.tutor_seconds_per_month)} of tutor time a month</p>
              {p.extra && <p className="text-sm text-text-3">Extra time: {hours(p.extra.seconds)} for {money(p.extra.price_cents)}</p>}
            </div>
            {p.id !== usage.data.plan_id && p.price_cents > 0 && pay(`Upgrade to ${p.name}`, { product: 'plan', plan_id: p.id })}
            {p.id === usage.data.plan_id && p.extra && pay('Buy extra time', { product: 'extra_hours' })}
          </li>
        ))}
      </ul>}

      {!guest && <section>
        <h3 className="font-semibold">Billing</h3>
        <p className="mb-2 text-text-2">Payment method, invoices and cancellation.</p>
        <Button disabled={!enabled} onClick={() => void go(api.billingPortal())}>{enabled ? 'Manage billing' : 'Billing: coming soon'}</Button>
      </section>}
      {error && <p role="alert" className="text-error">{error}</p>}
    </div>
  )
}

export default function Upgrade() {
  useTitle('Plan and usage')
  return (
    <>
      <PageHeader title="Plan and usage" />
      <GuestNote className="mb-6" />
      <PlanAndUsage />
    </>
  )
}
