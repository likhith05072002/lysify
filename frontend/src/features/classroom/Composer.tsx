import { ArrowUp, Camera, FileText, Paperclip, X } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { extractFile } from '@/api/extract'
import { cx, IconButton, Spinner } from '@/components/ui'

const LONG_PASTE = 600 // characters: a pasted page becomes an attachment, not a question
const ACCEPT = '.pdf,.docx,.pptx,.txt,.md,image/*'

interface Attachment { name: string; text: string; words: number; photo?: File }

const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length

/** Name a pasted page after its first real line. */
function pastedName(text: string) {
  const first = text.split('\n').map((l) => l.trim()).find((l) => l.length > 3) ?? 'Pasted text'
  return first.length > 50 ? `${first.slice(0, 50)}…` : first
}

/** Type a question, paste a page from a website, or attach a file, like a chat box. */
export function Composer({ onAsk, onShare, className }: {
  onAsk: (text: string) => void
  onShare: (name: string, text: string, question: string, photos: File[]) => void
  className?: string
}) {
  const [draft, setDraft] = useState('')
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [reading, setReading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => { // grow with the text up to ~6 lines; only then scroll
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 152)}px`
    el.style.overflowY = el.scrollHeight > 152 ? 'auto' : 'hidden'
  }, [draft])

  function send() {
    const question = draft.trim()
    if (attachments.length) {
      const name = attachments.length === 1 ? attachments[0]!.name : `${attachments[0]!.name} and ${attachments.length - 1} more`
      onShare(name, attachments.map((a) => a.text).join('\n\n'), question, attachments.flatMap((a) => (a.photo ? [a.photo] : [])))
    } else if (question) onAsk(question)
    else return
    setDraft('')
    setAttachments([])
    setError(null)
  }

  async function attach(picked: File | undefined) {
    if (!picked) return
    setError(null)
    setReading(true)
    try {
      const read = await extractFile(picked)
      const photo = picked.type.startsWith('image/')
      setAttachments((all) => [...all, { ...read, name: photo && /^(image|photo|IMG|PXL)[-_\d]*$/i.test(read.name) ? 'Photo' : read.name, photo: photo ? picked : undefined }])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'I couldn’t read that file.')
    } finally {
      setReading(false)
    }
  }

  return (
    <form className={cx('border-t border-line bg-surface p-3', className)} onSubmit={(e) => { e.preventDefault(); send() }}>
      {!!attachments.length && (
        <ul className="mb-2 flex flex-wrap gap-2">
          {attachments.map((a, i) => (
            <li key={i} className="flex max-w-full items-center gap-2 rounded-md border border-line bg-sunken py-1 pl-2 pr-1 text-sm">
              <FileText aria-hidden className="size-4 shrink-0 text-accent" />
              <span className="min-w-0 truncate">{a.name}</span>
              <span className="shrink-0 text-text-3">· {a.words.toLocaleString()} words</span>
              <button type="button" aria-label={`Remove ${a.name}`} className="rounded p-1 text-text-3 hover:bg-hover" onClick={() => setAttachments((all) => all.filter((_, j) => j !== i))}>
                <X aria-hidden className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="mb-2 text-sm text-error">{error}</p>}
      {reading && <p role="status" className="mb-2 text-sm text-text-3">Reading it…</p>}
      <div className="flex items-end gap-2 rounded-md border border-line-strong bg-surface px-2 py-1 focus-within:border-accent">
        <IconButton label="Attach a file or photo (PDF, Word, PowerPoint, text, image)" disabled={reading} onClick={() => file.current?.click()}>
          {reading ? <Spinner /> : <Paperclip aria-hidden className="size-5" />}
        </IconButton>
        <IconButton label="Take a photo of a page or a board" disabled={reading} onClick={() => camera.current?.click()}>
          <Camera aria-hidden className="size-5" />
        </IconButton>
        <input ref={file} type="file" accept={ACCEPT} className="sr-only" tabIndex={-1} aria-label="Attach a file" onChange={(e) => { void attach(e.target.files?.[0]); e.target.value = '' }} />
        <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-label="Take a photo" onChange={(e) => { void attach(e.target.files?.[0]); e.target.value = '' }} />
        <textarea
          ref={box}
          rows={1}
          value={draft}
          aria-label="Ask a question, or paste text from a website"
          placeholder={attachments.length ? 'Question about it (optional)' : 'Ask or paste…'}
          className="min-h-10 min-w-0 flex-1 resize-none overflow-hidden bg-transparent py-2 leading-6 outline-none"
          onChange={(e) => setDraft(e.target.value)}
          onPaste={(e) => {
            const text = e.clipboardData.getData('text')
            if (text.length >= LONG_PASTE) { // a whole page: keep it as an attachment, like a chat app does
              e.preventDefault()
              setAttachments((all) => [...all, { name: pastedName(text), text, words: words(text) }])
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              send()
            }
          }}
        />
        <IconButton label="Send" type="submit" disabled={!draft.trim() && !attachments.length}>
          <ArrowUp aria-hidden className="size-5" />
        </IconButton>
      </div>
    </form>
  )
}
