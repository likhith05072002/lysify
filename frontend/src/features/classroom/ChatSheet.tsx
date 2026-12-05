import { X } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { cx, IconButton } from '@/components/ui'

const height = () => window.innerHeight * 0.85
const TAP = 6 // px: less movement than this is a tap, not a drag

/**
 * A phone drawer that follows the finger: drag up to open, drag down to close, and it
 * settles to whichever side it was heading when let go.
 */
export function useSheet() {
  const [open, setOpen] = useState(false)
  const [drag, setDrag] = useState<number | null>(null) // how far the finger has moved, while it is down
  const from = useRef<{ y: number; trail: { y: number; t: number }[] } | null>(null)

  const handlers = {
    onPointerDown: (e: PointerEvent) => {
      const control = (e.target as HTMLElement).closest('button:not([data-drag]), input, textarea, a')
      if (control || e.button > 0) return
      from.current = { y: e.clientY, trail: [{ y: e.clientY, t: e.timeStamp }] }
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerMove: (e: PointerEvent) => {
      if (!from.current) return
      const dy = e.clientY - from.current.y
      from.current.trail = [...from.current.trail.slice(-3), { y: e.clientY, t: e.timeStamp }]
      if (drag !== null || Math.abs(dy) > TAP) setDrag(dy)
    },
    onPointerUp: (e: PointerEvent) => {
      const start = from.current
      from.current = null
      setDrag(null)
      if (!start) return
      const dy = e.clientY - start.y
      if (Math.abs(dy) <= TAP) return
      const earlier = start.trail[0]! // a few moves back: the speed at the moment of letting go
      const speed = (e.clientY - earlier.y) / Math.max(1, e.timeStamp - earlier.t) // px per ms
      const flick = Math.abs(speed) > 0.25 && Math.sign(speed) === Math.sign(dy)
      if (Math.abs(dy) > height() * 0.25 || (flick && Math.abs(dy) > 30)) setOpen(dy < 0)
    },
    onPointerCancel: () => {
      from.current = null
      setDrag(null)
    },
  }
  return { open, setOpen, drag, handlers }
}

export type Sheet = ReturnType<typeof useSheet>

/** The little bar to pull on. Keyboard and screen readers can press it. */
export function Grip({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <button type="button" data-drag aria-label={label} onClick={(e) => e.detail === 0 && onPress()} className="flex h-6 w-full cursor-grab items-center justify-center active:cursor-grabbing">
      <span aria-hidden className="h-1 w-10 rounded-full bg-line-strong" />
    </button>
  )
}

export function ChatSheet({ sheet, title, children }: { sheet: Sheet; title: string; children: ReactNode }) {
  const { open, setOpen, drag, handlers } = sheet
  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [open, setOpen])

  const h = height()
  const y = Math.min(h, Math.max(0, (open ? 0 : h) + (drag ?? 0))) // 0 = fully up, h = gone
  const shown = open || drag !== null
  const moving = drag !== null
  return (
    <div className="md:hidden">
      <div
        aria-hidden
        onClick={() => setOpen(false)}
        className={cx('fixed inset-0 z-40 bg-scrim', !moving && 'transition-opacity duration-300', !shown && 'pointer-events-none')}
        style={{ opacity: 1 - y / h }}
      />
      <section
        role="dialog"
        aria-label={title}
        inert={!open}
        className={cx('fixed inset-x-0 bottom-0 z-50 flex h-[85dvh] flex-col rounded-t-2xl bg-surface shadow-float', !shown && 'invisible', !moving && 'transition-[transform,visibility] duration-300 ease-out')}
        style={{ transform: shown ? `translateY(${y}px)` : 'translateY(100%)' }}
      >
        <div {...handlers} className="touch-none select-none border-b border-line">
          <Grip label="Close the conversation" onPress={() => setOpen(false)} />
          <header className="flex items-center justify-between gap-3 pb-2 pl-5 pr-2">
            <h2 className="font-semibold">{title}</h2>
            <IconButton label="Close" onClick={() => setOpen(false)}>
              <X className="size-5" />
            </IconButton>
          </header>
        </div>
        <div className="safe-bottom flex min-h-0 flex-1 flex-col">{children}</div>
      </section>
    </div>
  )
}
