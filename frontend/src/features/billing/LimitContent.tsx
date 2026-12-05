import { date, hours, money } from '@/components/format'
import { ButtonLink } from '@/components/ui'
import { usePlans, useUsage } from '@/app/session'

export function LimitContent({ onNavigate }: { onNavigate?: () => void }) {
  const usage = useUsage()
  const plans = usePlans()
  const current = plans.data?.items.find((p) => p.id === usage.data?.plan_id)
  const paid = plans.data?.items.find((p) => p.price_cents > 0)
  const extra = current?.extra
  return (
    <div className="space-y-4">
      <p className="text-text-2">
        Your lessons, notes and progress are saved. {usage.data && `Your monthly time resets on ${date(usage.data.resets_at)}.`}
      </p>
      {extra ? (
        <p>
          Need more now? Add {hours(extra.seconds)} for {money(extra.price_cents)}.
        </p>
      ) : (
        paid && (
          <p>
            The {paid.name} plan includes {hours(paid.tutor_seconds_per_month)} of tutor time a month for {money(paid.price_cents)}.
          </p>
        )
      )}
      <div className="flex flex-wrap gap-3">
        <ButtonLink variant="primary" to="/app/upgrade" onClick={onNavigate}>
          {extra ? 'Buy extra time' : 'See upgrade options'}
        </ButtonLink>
        <ButtonLink to="/app/flashcards" onClick={onNavigate}>
          Review flashcards
        </ButtonLink>
      </div>
    </div>
  )
}
