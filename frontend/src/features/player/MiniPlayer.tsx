import { Maximize2, X } from 'lucide-react'
import { Link } from 'react-router'
import { ErrorState, IconButton, ProgressBar } from '@/components/ui'
import { usePlayer } from './context'
import { SpeedSelect, Transport } from './Controls'

export function MiniPlayer() {
  const { lesson, snapshot, close, error } = usePlayer()
  if (error)
    return (
      <div className="border-t border-line bg-surface p-2">
        <ErrorState error={error} retry={close} />
      </div>
    )
  if (!lesson) return null
  const sentence = lesson.sentences.find((s) => s.id === snapshot.sentenceId)
  return (
    <section aria-label="Lesson player" className="border-t border-line bg-surface">
      <ProgressBar value={snapshot.durationMs ? snapshot.positionMs / snapshot.durationMs : 0} label="Lesson playback position" />
      <div className="flex items-center gap-2 px-3 py-2">
        <Link to={`/app/listen/${lesson.id}`} className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{lesson.title}</p>
          <p className="truncate text-sm text-text-3">{snapshot.silent ? 'No voice in this browser · captions only' : (sentence?.text ?? lesson.chapter_title)}</p>
        </Link>
        <Transport />
        <div className="hidden items-center gap-1 sm:flex">
          <SpeedSelect />
          <Link to={`/app/listen/${lesson.id}`} aria-label="Open full player" className="inline-flex size-10 items-center justify-center rounded-md text-text-2 hover:bg-hover">
            <Maximize2 className="size-4" />
          </Link>
        </div>
        <IconButton label="Close player" onClick={close}>
          <X className="size-4" />
        </IconButton>
      </div>
    </section>
  )
}
