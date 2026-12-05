import { useTitle } from '@/components/hooks'
import { SiteFrame } from './Chrome'
export default function Contact() {
  useTitle('Contact')
  return (
    <SiteFrame>
      <div className="mx-auto max-w-2xl px-5 py-16">
        <h1 className="text-4xl font-semibold">Contact</h1>
        <p className="mt-4 rounded-md border border-dashed border-warning bg-warning-soft p-3 font-medium text-warning">Placeholder details. Replace before launch.</p>
        <dl className="mt-8 divide-y divide-line border-y border-line">
          {[['Support', '[REPLACE: support email]'], ['Privacy requests', '[REPLACE: privacy email]'], ['Mailing address', '[REPLACE: SonusLabs address]']].map(([k, v]) => (
            <div key={k} className="grid gap-1 py-4 sm:grid-cols-[180px_1fr]"><dt className="font-semibold">{k}</dt><dd className="text-text-2">{v}</dd></div>
          ))}
        </dl>
      </div>
    </SiteFrame>
  )
}
