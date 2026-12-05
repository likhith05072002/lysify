import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Bookmark, Headphones, Highlighter, ListTree, Maximize2, MessageCircleQuestion, MessagesSquare, Mic, PanelLeft, PanelRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { api, type Citation, type Sentence, type VoiceMode } from '@/api'
import { useMediaQuery, useStored, useTitle } from '@/components/hooks'
import { Button, ButtonLink, cx, ErrorState, IconButton, Modal, Segmented, Skeleton } from '@/components/ui'
import { queryClient, useUsage } from '@/app/session'
import { usePlayer } from '@/features/player/context'
import { MiniPlayer } from '@/features/player/MiniPlayer'
import { TimeMeter } from '@/features/billing/TimeMeter'
import { TutorPanel, type TutorHandle } from '@/features/tutor/TutorPanel'
import { VoiceView } from '@/features/voice/VoiceView'
import { LessonView } from './LessonView'
import { OutlinePanel } from './OutlinePanel'
import { Resizer } from './Resizer'
import { SourceView } from './SourceView'

export default function Workspace() {
  const { documentId = '', lessonId = '' } = useParams()
  // Remount per lesson so tutor context and selection never leak between lessons.
  return <WorkspaceForLesson key={`${documentId}/${lessonId}`} documentId={documentId} lessonId={lessonId} />
}

function WorkspaceForLesson({ documentId, lessonId }: { documentId: string; lessonId: string }) {
  const [search] = useSearchParams()
  const navigate = useNavigate()
  const wide = useMediaQuery('(min-width: 1024px)')
  const doc = useQuery({ queryKey: ['document', documentId], queryFn: () => api.document(documentId) })
  const outline = useQuery({ queryKey: ['outline', documentId], queryFn: () => api.outline(documentId) })
  const lesson = useQuery({ queryKey: ['lesson', lessonId], queryFn: () => api.lesson(lessonId), staleTime: Infinity })
  const { player, lesson: playing, snapshot, play } = usePlayer()
  const usage = useUsage()

  const [tab, setTab] = useState<'lesson' | 'source'>(search.get('page') ? 'source' : 'lesson')
  const [page, setPage] = useState(Number(search.get('page')) || 0)
  const [cited, setCited] = useState<Citation | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const [selection, setSelection] = useState<{ text: string; sentenceId: string | null } | null>(null)
  const [bookmarks, setBookmarks] = useState<string[]>([])
  const [highlights, setHighlights] = useState<string[]>([])
  const [left, setLeft] = useStored('lysify-ws-left', { open: true, width: 268 })
  const [right, setRight] = useStored('lysify-ws-right', { open: true, width: 372 })
  const [sheet, setSheet] = useState<'contents' | 'tutor' | null>(null)
  const [voice, setVoice] = useState<VoiceMode | null>(null)
  const tutor = useRef<TutorHandle>(null)
  const pendingAsk = useRef<string | null>(null)
  const content = useRef<HTMLDivElement>(null)

  const data = lesson.data
  useTitle(data?.title ?? 'Lesson')

  useEffect(() => {
    if (!data) return
    setBookmarks(data.bookmarked_sentence_ids)
    setHighlights(data.highlighted_sentence_ids)
    setPicked((p) => p ?? data.position_sentence_id)
    setPage((p) => p || data.sentences[0]?.page || 1)
  }, [data])

  const isPlayingThis = playing?.id === lessonId
  const currentId = (isPlayingThis ? snapshot.sentenceId : picked) ?? data?.sentences[0]?.id ?? null
  const current = data?.sentences.find((s) => s.id === currentId)

  useEffect(() => {
    const onSelect = () => {
      const s = window.getSelection()
      const text = s?.toString().trim() ?? ''
      if (!s || !text || !content.current?.contains(s.anchorNode)) return setSelection(null)
      const el = (s.anchorNode instanceof Element ? s.anchorNode : s.anchorNode?.parentElement)?.closest<HTMLElement>('[data-sentence]')
      setSelection({ text: text.slice(0, 600), sentenceId: el?.dataset.sentence ?? null })
    }
    document.addEventListener('selectionchange', onSelect)
    return () => document.removeEventListener('selectionchange', onSelect)
  }, [])

  // On small screens the tutor mounts with its sheet, so deliver the question once it exists.
  useEffect(() => {
    if (!pendingAsk.current || !tutor.current) return
    const text = pendingAsk.current
    pendingAsk.current = null
    tutor.current.ask({ intent: 'explain_selection', text: `Explain this: “${text.length > 90 ? `${text.slice(0, 90)}…` : text}”`, selection: text })
  })

  const explain = () => {
    if (!selection) return
    pendingAsk.current = selection.text
    if (selection.sentenceId) setPicked(selection.sentenceId)
    window.getSelection()?.removeAllRanges()
    setSelection(null)
    setVoice(null)
    if (wide) setRight((r) => ({ ...r, open: true }))
    else setSheet('tutor')
  }

  const toggleIn = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id])
  const save = (patch: Parameters<typeof api.saveLessonProgress>[1]) => api.saveLessonProgress(lessonId, patch).then(() => queryClient.invalidateQueries({ queryKey: ['lesson', lessonId] }))
  const bookmark = () => {
    if (!currentId) return
    const next = toggleIn(bookmarks, currentId)
    setBookmarks(next)
    void save({ bookmarked_sentence_ids: next })
  }
  const highlight = () => {
    const id = selection?.sentenceId
    if (!id) return
    const next = toggleIn(highlights, id)
    setHighlights(next)
    void save({ highlighted_sentence_ids: next })
    window.getSelection()?.removeAllRanges()
  }

  const pick = (s: Sentence) => {
    setPicked(s.id)
    if (isPlayingThis) player.seekSentence(s.id)
    else void api.saveLessonProgress(lessonId, { sentence_id: s.id })
  }
  const goToSentence = (id: string) => {
    const s = data?.sentences.find((x) => x.id === id)
    if (!s) return
    setTab('lesson')
    pick(s)
    requestAnimationFrame(() => document.querySelector(`[data-sentence="${id}"]`)?.scrollIntoView({ block: 'center' }))
  }
  const openCitation = (c: Citation) => {
    setCited(c)
    setPage(c.page)
    setTab('source')
    setSheet(null)
  }
  const listen = () => {
    setVoice(null)
    if (isPlayingThis) player.toggle()
    else void play(lessonId, picked ?? undefined)
  }
  // Talking happens in the live class: one voice experience everywhere (it interrupts, checks you, reads along).
  const startVoice = (_mode: VoiceMode) => {
    player.pause()
    setSheet(null)
    void navigate(`/app/class/${documentId}/${lessonId}`)
  }

  const lessons = outline.data?.chapters.flatMap((c) => c.lessons) ?? []
  const next = lessons[lessons.findIndex((l) => l.id === lessonId) + 1]
  const status = lessons.find((l) => l.id === lessonId)?.status

  const error = lesson.error ?? outline.error ?? doc.error
  if (error) return <main className="mx-auto max-w-lg p-6"><ErrorState error={error} retry={() => void queryClient.refetchQueries()} /><ButtonLink to="/app" className="mt-4">Back to home</ButtonLink></main>

  const outlinePanel = outline.data ? (
    <OutlinePanel title={doc.data?.title ?? ''} outline={outline.data} lesson={data} bookmarks={bookmarks} onBookmark={goToSentence} onNavigate={() => setSheet(null)} />
  ) : <div className="space-y-2 p-4"><Skeleton className="h-6" /><Skeleton className="h-40" /></div>

  const tutorPanel = (
    <TutorPanel handle={tutor} documentId={documentId} lessonId={lessonId} sentenceId={currentId} context={data && `${data.title}${current ? ` · page ${current.page}` : ''}`} onCitation={openCitation} onVoice={() => startVoice('conversation')} />
  )

  const dock = voice && (
    <VoiceView
      key={voice}
      compact
      document_id={documentId}
      lesson_id={lessonId}
      mode={voice}
      title={data?.title ?? ''}
      onClose={() => { setVoice(null); void queryClient.invalidateQueries({ queryKey: ['outline', documentId] }) }}
      onCitation={openCitation}
      onExpand={
        <Link to={`/app/voice/${documentId}?lesson=${lessonId}&mode=${voice}`} aria-label="Open full screen" title="Open full screen" className="inline-flex size-10 items-center justify-center rounded-md text-text-2 hover:bg-hover">
          <Maximize2 className="size-4" />
        </Link>
      }
    />
  )

  return (
    <div className="flex h-dvh flex-col">
      <div className="flex min-h-0 flex-1">
        {wide && left.open && (
          <>
            <aside style={{ width: left.width }} className="flex shrink-0 flex-col bg-sunken">
              <Link to="/app" className="flex items-center gap-2 px-5 py-3 text-sm font-medium text-text-2 hover:text-text"><ArrowLeft aria-hidden className="size-4" /> Home</Link>
              <div className="min-h-0 flex-1">{outlinePanel}</div>
              <div className="border-t border-line p-2"><TimeMeter /></div>
            </aside>
            <Resizer label="Resize contents panel" width={left.width} direction={1} onWidth={(width) => setLeft({ ...left, width })} />
          </>
        )}

        <main id="main" className="flex min-w-0 flex-1 flex-col">
          <header className="safe-top flex flex-wrap items-center gap-x-1 gap-y-1 border-b border-line px-2 py-1.5">
            {wide ? (
              <IconButton label={left.open ? 'Hide contents' : 'Show contents'} onClick={() => setLeft({ ...left, open: !left.open })}><PanelLeft className="size-5" /></IconButton>
            ) : (
              <Link to="/app" aria-label="Back to home" className="inline-flex size-11 items-center justify-center rounded-md text-text-2"><ArrowLeft className="size-5" /></Link>
            )}
            <div className="min-w-0 flex-1 px-1">
              <h1 className="truncate font-semibold">{data?.title ?? 'Loading…'}</h1>
              <p className="truncate text-xs text-text-3">{data?.chapter_title}</p>
            </div>
            <Segmented label="View" value={tab} onChange={setTab} options={[{ value: 'lesson', label: 'Lesson' }, { value: 'source', label: 'Source' }]} />
            <IconButton label={currentId && bookmarks.includes(currentId) ? 'Remove bookmark' : 'Bookmark this sentence'} active={!!currentId && bookmarks.includes(currentId)} onClick={bookmark}><Bookmark className="size-5" /></IconButton>
            {wide && (
              <>
                <Button variant="primary" size="sm" disabled={usage.level === 'reached'} onClick={listen}><Headphones aria-hidden className="size-4" /> {isPlayingThis && snapshot.playing ? 'Pause lesson' : 'Hear lesson'}</Button>
                <IconButton label={right.open ? 'Hide tutor' : 'Show tutor'} onClick={() => setRight({ ...right, open: !right.open })}><PanelRight className="size-5" /></IconButton>
              </>
            )}
          </header>

          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
            <div ref={content} className="mx-auto max-w-[68ch] px-5 py-8 xl:px-4">
              {!data ? (
                <div className="space-y-3"><Skeleton className="h-8 w-2/3" /><Skeleton className="h-32" /><Skeleton className="h-32" /></div>
              ) : tab === 'lesson' ? (
                <>
                  <LessonView lesson={data} currentId={currentId} highlighted={new Set(highlights)} follow={isPlayingThis && snapshot.playing} onPick={pick} onPage={(n) => { setPage(n); setTab('source') }} />
                  <footer className="mt-12 border-t border-line pt-6">
                    <h2 className="text-lg font-semibold">Check what you understood</h2>
                    <p className="mt-1 text-text-2">Answer out loud, or take a short quiz on this lesson.</p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button variant="primary" onClick={() => startVoice('oral_check')}><Mic aria-hidden className="size-4" /> Oral check</Button>
                      <ButtonLink to={`/app/quiz?document=${documentId}&lesson=${lessonId}`}>Quiz</ButtonLink>
                      <Button disabled={status === 'learned'} onClick={() => void save({ status: 'learned' }).then(() => queryClient.invalidateQueries())}>{status === 'learned' ? 'Marked as learned' : 'Mark as learned'}</Button>
                      {next && <ButtonLink variant="ghost" to={`/app/learn/${documentId}/${next.id}`}>Next: {next.title}</ButtonLink>}
                    </div>
                  </footer>
                </>
              ) : (
                <SourceView documentId={documentId} page={page || 1} onPage={setPage} cited={cited} />
              )}
            </div>
          </div>

          {selection && (
            <div role="toolbar" aria-label="Selected text" className="mx-auto mb-2 flex gap-1 rounded-lg border border-line bg-surface p-1 shadow-float" onMouseDown={(e) => e.preventDefault()} onPointerDown={(e) => e.preventDefault()}>
              <Button variant="primary" size="sm" onClick={explain}><MessageCircleQuestion aria-hidden className="size-4" /> Explain this</Button>
              {tab === 'lesson' && selection.sentenceId && <Button size="sm" variant="ghost" onClick={highlight}><Highlighter aria-hidden className="size-4" /> {highlights.includes(selection.sentenceId) ? 'Remove highlight' : 'Highlight'}</Button>}
            </div>
          )}

          {!wide && dock}
          <MiniPlayer />
          {!wide && (
            <nav aria-label="Lesson tools" className="safe-bottom grid grid-cols-4 border-t border-line bg-surface">
              {[
                { label: 'Contents', icon: ListTree, on: () => setSheet('contents') },
                { label: isPlayingThis && snapshot.playing ? 'Pause' : 'Listen', icon: Headphones, on: listen },
                { label: 'Class', icon: Mic, on: () => startVoice('conversation') },
                { label: 'Tutor', icon: MessagesSquare, on: () => setSheet('tutor') },
              ].map(({ label, icon: Icon, on }) => (
                <button key={label} type="button" onClick={on} className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium text-text-2">
                  <Icon aria-hidden className={cx('size-5', label === 'Class' && 'text-accent')} /> {label}
                </button>
              ))}
            </nav>
          )}
        </main>

        {wide && (right.open || voice) && (
          <>
            <Resizer label="Resize tutor panel" width={right.width} direction={-1} min={300} max={560} onWidth={(width) => setRight({ ...right, width })} />
            <aside aria-label="Tutor" style={{ width: right.width }} className="flex shrink-0 flex-col bg-surface">
              <h2 className="border-b border-line px-4 py-3 font-semibold">Your tutor</h2>
              {tutorPanel}
              {dock}
            </aside>
          </>
        )}
      </div>

      {!wide && (
        <>
          <Modal side="bottom" title="Contents" open={sheet === 'contents'} onClose={() => setSheet(null)}>{outlinePanel}</Modal>
          {/* Kept mounted so the conversation survives closing the sheet. */}
          <TutorSheet open={sheet === 'tutor'} onClose={() => setSheet(null)}>{tutorPanel}</TutorSheet>
        </>
      )}
    </div>
  )
}

function TutorSheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} aria-label="Tutor" onClose={onClose} className="mb-0 mt-auto h-[85dvh] max-h-[85dvh] w-full max-w-full flex-col rounded-t-lg bg-surface p-0 text-text shadow-float backdrop:bg-scrim open:flex">
      <div className="flex items-center justify-between border-b border-line pl-4 pr-2">
        <h2 className="font-semibold">Your tutor</h2>
        <Button variant="ghost" onClick={onClose}>Close</Button>
      </div>
      {children}
    </dialog>
  )
}
