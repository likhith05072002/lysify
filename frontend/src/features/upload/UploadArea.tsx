import { Camera, Check, ClipboardPaste, FileUp, ImagePlus, ListChecks, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { api, type NewDocument } from '@/api'
import { extractFile, shrinkPhoto, type Extracted } from '@/api/extract'
import { errorText } from '@/components/format'
import { Button, cx, Field, inputClass, ProgressBar, Spinner } from '@/components/ui'
import { queryClient, useDocuments } from '@/app/session'

const ACCEPT = ['pdf', 'docx', 'pptx', 'txt', 'md', 'markdown']

type Photo = { id: number; status: 'reading' | 'done' | 'failed'; read?: Extracted; error?: string; file?: File }

export function UploadArea() {
  const navigate = useNavigate()
  const limits = useDocuments().data?.limits
  const input = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [mode, setMode] = useState<'choose' | 'text' | 'photos' | 'plan'>('choose')
  const [text, setText] = useState('')
  const [title, setTitle] = useState('')
  const [plan, setPlan] = useState('')
  const [readingPlan, setReadingPlan] = useState(false)
  const planFile = useRef<HTMLInputElement>(null)
  const [brief, setBrief] = useState('')
  const [photos, setPhotos] = useState<Photo[]>([])
  const [progress, setProgress] = useState<{ name: string; percent: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const mb = limits && Math.round(limits.max_bytes / 1024 / 1024)

  async function submit(doc: NewDocument, name: string) {
    setError(null)
    if ('file' in doc) {
      const ext = doc.file.name.split('.').pop()?.toLowerCase() ?? ''
      if (!ACCEPT.includes(ext)) return setError(`“${doc.file.name}” is not a supported type. Use a PDF, Word, PowerPoint, text or Markdown file, or take photos.`)
      if (limits && doc.file.size > limits.max_bytes) return setError(`“${doc.file.name}” is too large. The limit is ${mb} MB.`)
    }
    setProgress({ name, percent: 0 })
    try {
      const created = await api.createDocument({ ...doc, brief: brief.trim() || undefined }, (percent) => setProgress({ name, percent }))
      void queryClient.invalidateQueries({ queryKey: ['documents'] })
      void navigate(`/app/documents/${created.id}`)
    } catch (e) {
      setError(errorText(e))
      setProgress(null)
    }
  }

  const pickFile = (file: File | undefined) => file && void submit({ file }, file.name)

  /** Each photo is read by the AI as soon as it's taken; the pages become one course. */
  function addPhotos(files: FileList | null) {
    if (!files?.length) return
    setMode('photos')
    for (const file of Array.from(files)) {
      const id = Date.now() + Math.random()
      setPhotos((all) => [...all, { id, status: 'reading' }])
      shrinkPhoto(file)
        .then(async (small) => ({ small, read: await extractFile(small) }))
        .then(({ small, read }) => setPhotos((all) => all.map((p) => (p.id === id ? { ...p, status: 'done', read, file: small } : p))))
        .catch((e: unknown) => setPhotos((all) => all.map((p) => (p.id === id ? { ...p, status: 'failed', error: e instanceof Error ? e.message : 'I couldn’t read it.' } : p))))
    }
  }
  /** A plan that is a file or a photo: read it into the box, so it can be checked before building. */
  async function addPlanFile(file: File | undefined) {
    if (!file) return
    setError(null)
    setReadingPlan(true)
    try {
      const read = await extractFile(file.type.startsWith('image/') ? await shrinkPhoto(file) : file)
      setPlan((now) => [now.trim(), read.text].filter(Boolean).join('\n\n'))
    } catch (e) {
      setError(errorText(e))
    } finally {
      setReadingPlan(false)
    }
  }

  const done = photos.filter((p) => p.status === 'done')
  const pages = done.map((p) => p.read!.text)

  const pickers = (
    <>
      <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-label="Take a photo" onChange={(e) => { addPhotos(e.target.files); e.target.value = '' }} />
      <input ref={gallery} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-label="Choose photos" onChange={(e) => { addPhotos(e.target.files); e.target.value = '' }} />
    </>
  )

  return (
    <section aria-label="Add material">
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true) }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          const dropped = e.dataTransfer.files
          if (dropped[0]?.type.startsWith('image/')) addPhotos(dropped)
          else { setMode('choose'); pickFile(dropped[0]) }
        }}
        className={cx('rounded-xl transition-colors', over && 'bg-accent-soft ring-2 ring-accent ring-offset-2 ring-offset-surface')}
      >
        {progress ? (
          <div role="status">
            <p className="mb-3 break-words font-medium">Uploading {progress.name}… {progress.percent}%</p>
            <ProgressBar value={progress.percent / 100} label="Upload progress" />
          </div>
        ) : mode === 'choose' ? (
          <div className="space-y-2.5">
            <OptionRow icon={ListChecks} title="Teach me a study plan" text="Just list your topics. Lysify writes the lessons">
              <Button onClick={() => setMode('plan')}>Add topics</Button>
            </OptionRow>
            <OptionRow icon={FileUp} title="Upload a file" text={`PDF, Word, PowerPoint or text${limits ? ` · up to ${mb} MB` : ''}`}>
              <Button variant="primary" onClick={() => input.current?.click()}>Choose file</Button>
              <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label="Choose a file to upload" accept={ACCEPT.map((e) => `.${e}`).join(',')} onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = '' }} />
            </OptionRow>
            <OptionRow icon={ClipboardPaste} title="Paste from a website" text="Works for courses behind a login too">
              <Button onClick={() => setMode('text')}>Paste text</Button>
            </OptionRow>
            <OptionRow icon={Camera} title="Take photos" text="Book pages, whiteboards, handwritten notes">
              <Button onClick={() => camera.current?.click()}><Camera aria-hidden className="size-4" /> Camera</Button>
              <Button variant="secondary" onClick={() => gallery.current?.click()}>Photos</Button>
              {pickers}
            </OptionRow>
          </div>
        ) : mode === 'plan' ? (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void submit({ text: plan, title: title.trim(), fromPlan: true }, title.trim() || 'your study plan') }}>
            <div>
              <h2 className="font-semibold">Your study plan or topics</h2>
              <p className="mt-1 text-sm text-text-2">Type or paste what you want to learn. Lysify arranges it into lessons in your order, writes notes for each one, and then you can take the class or make videos.</p>
            </div>
            <Field label="Plan or topics">
              <textarea required rows={9} autoFocus maxLength={12000} className={cx(inputClass, 'py-2')} value={plan} onChange={(e) => setPlan(e.target.value)} placeholder={'For example:\nWeek 1: variables, loops, functions\nWeek 2: lists and dictionaries\nWeek 3: classes and objects'} />
            </Field>
            <input ref={planFile} type="file" className="sr-only" tabIndex={-1} aria-label="Choose a file or photo of your plan" accept={`image/*,${ACCEPT.map((e) => `.${e}`).join(',')}`} onChange={(e) => { void addPlanFile(e.target.files?.[0]); e.target.value = '' }} />
            <Button size="sm" busy={readingPlan} onClick={() => planFile.current?.click()}><FileUp aria-hidden className="size-4" /> Add it from a file or photo</Button>
            <Field label="Title (optional)"><input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Named from your topics if you leave it empty" /></Field>
            <div className="flex gap-2">
              <Button type="submit" variant="primary" disabled={!plan.trim() || readingPlan}>Build my course</Button>
              <Button variant="ghost" onClick={() => setMode('choose')}>Back</Button>
            </div>
          </form>
        ) : mode === 'text' ? (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void submit({ text, title: title.trim() }, title.trim() || 'Pasted text') }}>
            <div>
              <h2 className="font-semibold">Paste from a website</h2>
              <ol className="mt-2 space-y-1 text-sm text-text-2">
                <li><span className="font-medium text-text">1.</span> On the page, select everything: Ctrl+A (⌘A on a Mac), or on a phone press and hold, then Select all</li>
                <li><span className="font-medium text-text">2.</span> Copy it, then paste it below</li>
              </ol>
            </div>
            <Field label="Text">
              <textarea required rows={9} autoFocus className={cx(inputClass, 'py-2')} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the page here" />
            </Field>
            {'clipboard' in navigator && !text && (
              <Button size="sm" onClick={() => void navigator.clipboard.readText().then((t) => setText(t)).catch(() => setError('Your browser didn’t allow reading the clipboard. Paste into the box instead.'))}>
                <ClipboardPaste aria-hidden className="size-4" /> Paste from clipboard
              </Button>
            )}
            <Field label="Title (optional)"><input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Taken from the first line if you leave it empty" /></Field>
            <p className="text-sm text-text-3">{text.trim() ? `${text.trim().split(/\s+/).length.toLocaleString()} words` : ' '}</p>
            <div className="flex gap-2">
              <Button type="submit" variant="primary" disabled={!text.trim()}>Build lessons</Button>
              <Button variant="ghost" onClick={() => setMode('choose')}>Back</Button>
            </div>
          </form>
        ) : (
          <div className="space-y-3">
            <h2 className="font-semibold">Photos of your pages</h2>
            <p className="text-sm text-text-2">Take one photo per page, flat and well lit. Each one is read as you go.</p>
            <ol className="space-y-2">
              {photos.map((p, i) => (
                <li key={p.id} className="flex items-center gap-3 rounded-md border border-line bg-surface px-3 py-2 text-sm">
                  {p.status === 'reading' ? <Spinner /> : p.status === 'done' ? <Check aria-hidden className="size-4 text-success" /> : <X aria-hidden className="size-4 text-error" />}
                  <span className="font-medium">Page {i + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-text-3">
                    {p.status === 'reading' ? 'Reading…' : p.status === 'done' ? `${p.read!.words.toLocaleString()} words · ${p.read!.text.slice(0, 60)}` : p.error}
                  </span>
                  <button type="button" aria-label={`Remove page ${i + 1}`} className="rounded p-1 text-text-3 hover:bg-hover" onClick={() => setPhotos((all) => all.filter((x) => x.id !== p.id))}>
                    <X aria-hidden className="size-4" />
                  </button>
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => camera.current?.click()}><Camera aria-hidden className="size-4" /> Take another</Button>
              <Button variant="ghost" onClick={() => gallery.current?.click()}><ImagePlus aria-hidden className="size-4" /> Add photos</Button>
              {pickers}
            </div>
            <Field label="Title (optional)"><input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Taken from the first line if you leave it empty" /></Field>
            <div className="flex gap-2">
              <Button variant="primary" disabled={!pages.length || photos.some((p) => p.status === 'reading')} onClick={() => void submit({ text: pages.join('\n\n'), title: title.trim(), photos: done.map((p) => p.file).filter((f): f is File => !!f) }, title.trim() || 'Photos')}>
                Build lessons{pages.length ? ` from ${pages.length} ${pages.length === 1 ? 'page' : 'pages'}` : ''}
              </Button>
              <Button variant="ghost" onClick={() => { setMode('choose'); setPhotos([]) }}>Back</Button>
            </div>
          </div>
        )}
      </div>
      {!progress && (
        <div className="mt-4"><Field label="What do you want from this? (optional)">
          <textarea
            rows={3}
            className={cx(inputClass, 'py-2')}
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            placeholder="For example: I’m preparing for an interview. Explain a few topics, then ask me to explain them back the way I would in an interview, correct my mistakes, and carry on."
          />
        </Field></div>
      )}
      <p className="mt-2 text-center text-xs text-text-3">Only add material you’re allowed to use. <a href="/terms" className="underline">Terms</a></p>
      {error && <p role="alert" className="mt-2 text-sm font-medium text-error">{error}</p>}
    </section>
  )
}

/** One way to add material: icon, what it is, and its action, all on one line. Stacks on phones. */
function OptionRow({ icon: Icon, title, text, children }: { icon: typeof FileUp; title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 sm:flex-row sm:items-center sm:gap-4">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft"><Icon aria-hidden className="size-5 text-accent" strokeWidth={1.75} /></span>
      <div className="min-w-0 flex-1">
        <h2 className="font-semibold leading-snug">{title}</h2>
        <p className="text-sm text-text-3">{text}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:shrink-0">{children}</div>
    </div>
  )
}
