import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { api } from '@/api'
import { errorText } from '@/components/format'
import { useTitle } from '@/components/hooks'
import { Button, Field, inputClass } from '@/components/ui'
import { SiteFrame } from './Chrome'

export default function Contact() {
  useTitle('Contact')
  const [params] = useSearchParams()
  const about = params.get('about')
  const [message, setMessage] = useState('')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const send = () => {
    setBusy(true)
    setError(null)
    api.contact(about ? `About ${about}\n\n${message}` : message, email).then(() => setSent(true)).catch((e) => setError(errorText(e))).finally(() => setBusy(false))
  }
  return (
    <SiteFrame>
      <div className="mx-auto max-w-xl px-5 py-16">
        <h1 className="text-4xl font-semibold tracking-tight">{about ? 'Report a video' : 'Contact'}</h1>
        {sent ? <p role="status" className="mt-6 text-lg">Thank you. We read every message{email && ', and will write back to the address you gave'}.</p> : (
          <>
            <p className="mt-3 text-text-2">{about ? 'Tell us what is wrong with it.' : 'A question, a fault, a privacy request or an idea: write it here.'}</p>
            <form className="mt-8 space-y-5" onSubmit={(e) => { e.preventDefault(); send() }}>
              <Field label="Message"><textarea required rows={6} maxLength={4000} value={message} onChange={(e) => setMessage(e.target.value)} className={`${inputClass} py-2`} /></Field>
              <Field label="Your email" hint="Only if you want a reply."><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} /></Field>
              <Button type="submit" variant="primary" size="lg" busy={busy}>Send</Button>
              {error && <p role="alert" className="text-sm text-error">{error}</p>}
            </form>
          </>
        )}
      </div>
    </SiteFrame>
  )
}
