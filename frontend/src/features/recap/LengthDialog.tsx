import { useQuery } from '@tanstack/react-query'
import { Clapperboard, Film } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '@/api'
import { Button, ErrorState, Modal, Spinner } from '@/components/ui'

const clock = (m: number) => (m < 1.5 ? 'about a minute' : `about ${Math.round(m)} minutes`)

/** Asks how long the video should be before anything is made. The slider's shortest value is the least that can still
 * cover every topic; for the full video the length is the total, and the list shows how it is divided into videos. */
export function LengthDialog({ open, onClose, documentId, kind, onMake }: { open: boolean; onClose: () => void; documentId: string; kind: 'recap' | 'full'; onMake: (minutes: number) => void }) {
  const full = kind === 'full'
  const [minutes, setMinutes] = useState<number | null>(null)
  const [settled, setSettled] = useState<number | null>(null)          // the slider value the list was last asked for
  const ranges = useQuery({ queryKey: ['video-plan', documentId], queryFn: () => api.videoPlan(documentId), enabled: open, staleTime: 0 })
  const range = ranges.data ? (full ? ranges.data.full : ranges.data.recap) : null

  useEffect(() => { if (open && range && minutes === null) setMinutes(range.default) }, [open, range, minutes])
  useEffect(() => { if (!open) { setMinutes(null); setSettled(null) } }, [open])
  useEffect(() => {                                                    // wait for the slider to rest before asking again
    if (!full || minutes === null) return
    const timer = window.setTimeout(() => setSettled(minutes), 250)
    return () => window.clearTimeout(timer)
  }, [full, minutes])
  const split = useQuery({ queryKey: ['video-plan', documentId, settled], queryFn: () => api.videoPlan(documentId, settled ?? undefined), enabled: open && full && settled !== null, placeholderData: (previous) => previous })

  const Icon = full ? Film : Clapperboard
  const videos = split.data?.full.videos ?? []
  return (
    <Modal open={open} onClose={onClose} title={full ? 'Make the full video' : 'Make the recap'}>
      {ranges.error ? <ErrorState error={ranges.error} retry={() => void ranges.refetch()} />
        : !range || minutes === null ? <div className="flex justify-center py-8"><Spinner className="size-6 text-accent" /></div>
        : (
          <div className="space-y-5">
            <p className="text-text-2">
              {full ? `This course has ${ranges.data!.topics} ${ranges.data!.topics === 1 ? 'topic' : 'topics'}. Choose the total length; it is shared out among the videos below.`
                : `Your recap will cover all ${ranges.data!.topics === 1 ? 'the' : ranges.data!.topics} ${ranges.data!.topics === 1 ? 'topic' : 'topics'}.`}
            </p>
            <div>
              <div className="mb-2 flex items-baseline justify-between">
                <label htmlFor="video-length" className="font-medium">How long?</label>
                <output htmlFor="video-length" className="text-xl font-semibold tabular-nums text-accent-text">{minutes} min</output>
              </div>
              <input id="video-length" type="range" min={range.min} max={range.max} step={1} value={minutes}
                onChange={(e) => setMinutes(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
              <div className="mt-1 flex justify-between text-xs text-text-3">
                <span>{range.min} min · shortest that covers everything</span><span>{range.max} min</span>
              </div>
              <p className="mt-3 text-sm text-text-2">Shorter: every topic, said briefly. Longer: the same topics, explained in more depth, with examples.</p>
            </div>

            {full && (
              <div>
                <h3 className="mb-2 flex items-center gap-2 font-medium">
                  {videos.length || '…'} {videos.length === 1 ? 'video' : 'videos'}
                  {split.isFetching && <Spinner className="size-3.5 text-accent" />}
                </h3>
                <ol className="max-h-60 divide-y divide-line overflow-y-auto rounded-lg border border-line">
                  {videos.map((v) => (
                    <li key={v.part} className="flex min-w-0 items-center gap-3 px-3 py-2">
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-sunken text-xs font-semibold text-text-2">{v.part + 1}</span>
                      <span className="min-w-0 flex-1 truncate">{v.title}</span>
                      <span className="shrink-0 text-sm tabular-nums text-text-2">{v.minutes < 1 ? '<1' : Math.round(v.minutes)} min</span>
                    </li>
                  ))}
                </ol>
                <p className="mt-2 text-sm text-text-3">Chapters with more in them get more time. A very long chapter is split in two so no video drags on.</p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-text-3">Takes a few minutes to make, longer for longer videos. You can leave and come back.</p>
              <Button variant="primary" onClick={() => onMake(minutes)}>
                <Icon aria-hidden className="size-4" /> Make {clock(minutes)} of video
              </Button>
            </div>
          </div>
        )}
    </Modal>
  )
}
