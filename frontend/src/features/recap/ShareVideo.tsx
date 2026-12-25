import { Check, Link as LinkIcon } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api'
import { errorText } from '@/components/format'
import { Button } from '@/components/ui'

/** A public link to this one video. The course and the document stay private. */
export function ShareVideo({ documentId, part, title }: { documentId: string; part?: number; title: string }) {
  const [url, setUrl] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const copy = async (link: string) => {
    try { await navigator.clipboard.writeText(link); setCopied(true) } catch { setCopied(false) }
  }
  const share = async () => {
    setBusy(true)
    setError(null)
    try {
      const link = location.origin + (await api.shareVideo(documentId, part)).path
      setUrl(link)
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title, url: link }).catch(() => undefined)
      else await copy(link)
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  const stop = () => api.stopSharing(documentId, part).then(() => { setUrl(null); setCopied(false) }).catch((e) => setError(errorText(e)))

  if (!url) return (
    <>
      <Button busy={busy} onClick={() => void share()}><LinkIcon aria-hidden className="size-4" /> Share this video</Button>
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
    </>
  )
  return (
    <div className="flex min-w-0 basis-full flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-line bg-surface p-3 text-sm">
      <input readOnly value={url} aria-label="Link to this video" onFocus={(e) => e.target.select()} className="min-h-9 min-w-0 flex-1 basis-56 rounded-md bg-sunken px-3" />
      <Button size="sm" onClick={() => void copy(url)}>{copied ? <><Check aria-hidden className="size-4" /> Copied</> : 'Copy link'}</Button>
      <p className="basis-full text-text-2">Anyone with the link can watch this video. Your document stays private. <button type="button" className="underline underline-offset-2" onClick={() => void stop()}>Stop sharing</button></p>
      {error && <p role="alert" className="text-error">{error}</p>}
    </div>
  )
}
