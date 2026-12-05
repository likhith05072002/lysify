import { useEffect, useRef } from 'react'
import type { VoiceState } from '@/api'

/**
 * Three slightly irregular rings that move with the audio level.
 * Draws on canvas from an animation frame; React never re-renders for audio.
 */
export function VoiceIndicator({ state, getLevel, size }: { state: VoiceState; getLevel: () => number; size: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const stateRef = useRef(state)
  stateRef.current = state

  useEffect(() => {
    const el = canvas.current!
    const ctx = el.getContext('2d')!
    const dpr = window.devicePixelRatio || 1
    el.width = el.height = size * dpr
    ctx.scale(dpr, dpr)
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let smooth = 0
    let frame = 0
    const draw = (time: number) => {
      const s = stateRef.current
      const css = getComputedStyle(el)
      const accent = css.getPropertyValue('--accent')
      const quiet = css.getPropertyValue('--line-strong')
      smooth += (getLevel() - smooth) * 0.18
      const t = still ? 0 : time / 1000
      const level = still ? 0 : smooth
      const mid = size / 2
      const base = size * 0.28
      ctx.clearRect(0, 0, size, size)
      const tutor = s === 'speaking'
      const live = tutor || s === 'listening' || s === 'thinking' || s === 'interrupted'
      for (let ring = 0; ring < 3; ring++) {
        ctx.beginPath()
        const wobble = (tutor ? 0.16 : 0.07) * level + (s === 'thinking' ? 0.012 : 0.006)
        const radius = base * (1 + ring * 0.16 + level * (0.18 + ring * 0.07))
        for (let i = 0; i <= 90; i++) {
          const a = (i / 90) * Math.PI * 2
          const r = radius * (1 + wobble * Math.sin(a * 3 + t * (1.4 + ring * 0.5) + ring * 2) + wobble * 0.6 * Math.sin(a * 5 - t * 1.9))
          const x = mid + Math.cos(a) * r
          const y = mid + Math.sin(a) * r
          if (i) ctx.lineTo(x, y)
          else ctx.moveTo(x, y)
        }
        ctx.closePath()
        ctx.strokeStyle = live ? accent : quiet
        ctx.globalAlpha = 1 - ring * 0.32
        ctx.lineWidth = ring ? 1 : 2
        ctx.stroke()
        if (ring === 0 && tutor) {
          ctx.globalAlpha = 0.14 + level * 0.2
          ctx.fillStyle = accent
          ctx.fill()
        }
      }
      // While thinking, a point travels the inner ring so the wait reads as work.
      if (s === 'thinking') {
        const a = still ? -Math.PI / 2 : t * 3
        for (let k = 0; k < 8; k++) {
          ctx.globalAlpha = 1 - k / 8
          ctx.beginPath()
          ctx.arc(mid + Math.cos(a - k * 0.12) * base, mid + Math.sin(a - k * 0.12) * base, 4 - k * 0.35, 0, Math.PI * 2)
          ctx.fillStyle = accent
          ctx.fill()
        }
      }
      ctx.globalAlpha = 1
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [getLevel, size])

  return <canvas ref={canvas} aria-hidden style={{ width: size, height: size }} />
}
