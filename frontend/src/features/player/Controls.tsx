import { Pause, Play, RotateCcw, RotateCw } from 'lucide-react'
import { api } from '@/api'
import { cx, IconButton, Spinner } from '@/components/ui'
import { queryClient, useMe } from '@/app/session'
import { usePlayer } from './context'

export const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2]

export function SpeedSelect() {
  const { player, snapshot } = usePlayer()
  const me = useMe()
  return (
    <select
      aria-label="Playback speed"
      className="min-h-9 rounded-md border border-line bg-surface px-1 text-sm tabular-nums max-md:min-h-11"
      value={snapshot.speed}
      onChange={(e) => {
        const speed = Number(e.target.value)
        player.setSpeed(speed)
        if (me.data) void api.updateProfile({ playback_speed: speed }).then((u) => queryClient.setQueryData(['me'], u))
      }}
    >
      {SPEEDS.map((s) => (
        <option key={s} value={s}>
          {s}×
        </option>
      ))}
    </select>
  )
}

export function Transport({ large }: { large?: boolean }) {
  const { player, snapshot, loading } = usePlayer()
  return (
    <div className={cx('flex items-center', large ? 'gap-6' : 'gap-0.5')}>
      <IconButton label="Back 15 seconds" onClick={() => player.skip(-15000)}>
        <RotateCcw className={large ? 'size-7' : 'size-5'} />
      </IconButton>
      <button type="button" aria-label={snapshot.playing ? 'Pause' : 'Play'} disabled={loading} onClick={() => player.toggle()} className={cx('flex shrink-0 items-center justify-center rounded-full bg-accent text-on-accent hover:bg-accent-strong', large ? 'size-16' : 'size-10 max-md:size-11')}>
        {loading ? <Spinner /> : snapshot.playing ? <Pause className="size-5" /> : <Play className="size-5 translate-x-px" />}
      </button>
      <IconButton label="Forward 15 seconds" onClick={() => player.skip(15000)}>
        <RotateCw className={large ? 'size-7' : 'size-5'} />
      </IconButton>
    </div>
  )
}
