import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (onChange) => {
      const m = window.matchMedia(query)
      m.addEventListener('change', onChange)
      return () => m.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches,
  )
}

export function useTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · Lysify`
  }, [title])
}

/** Per-viewer convenience only (layout, drafts). Never for tokens. */
export function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key)
      return raw ? (JSON.parse(raw) as T) : initial
    } catch {
      return initial
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      /* storage blocked */
    }
  }, [key, value])
  return [value, setValue] as const
}

/**
 * A vertical swipe that starts on this element. Buttons and sliders inside keep working.
 * Give the element `touch-none` so the browser doesn't take the gesture for scrolling.
 */
export function useSwipe(direction: 'up' | 'down', onSwipe: () => void) {
  const start = useRef<{ x: number; y: number } | null>(null)
  return {
    onPointerDown: (e: React.PointerEvent) => {
      start.current = (e.target as HTMLElement).closest('button:not([data-swipe]), input, textarea, a') ? null : { x: e.clientX, y: e.clientY }
      if (start.current) e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerUp: (e: React.PointerEvent) => {
      const from = start.current
      start.current = null
      if (!from) return
      const moved = (e.clientY - from.y) * (direction === 'down' ? 1 : -1)
      if (moved > 30 && moved > Math.abs(e.clientX - from.x)) onSwipe()
    },
    onPointerCancel: () => { start.current = null },
  }
}
