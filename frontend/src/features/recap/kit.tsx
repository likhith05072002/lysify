import { createContext, useContext, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { spring, useCurrentFrame, useVideoConfig } from 'remotion'

/* What every animated block shares: the colours, the timing helpers and the frame a block sits in.
   Fixed colours, so a recap looks the same in light and dark mode. */

/* The colours are CSS variables, set per scene by `themeVars`, so a recap can change its look from scene to scene
   (paper, sand, mint, night) while every block keeps writing C.paper, C.ink and so on. */
const KEYS = ['paper', 'ink', 'ink2', 'ink3', 'accent', 'soft', 'line', 'good', 'goodSoft', 'warn', 'warnSoft', 'white'] as const
export const C = Object.fromEntries(KEYS.map((k) => [k, `var(--r-${k})`])) as Record<(typeof KEYS)[number], string>

export type ThemeName = 'paper' | 'sand' | 'mint' | 'night'
const THEMES: Record<ThemeName, Record<(typeof KEYS)[number], string>> = {
  paper: { paper: '#faf9f6', ink: '#1c1b19', ink2: '#55524c', ink3: '#6d6a63', accent: '#4f3fc4', soft: '#eeecfa', line: '#e4e0d8', good: '#1d6b45', goodSoft: '#e5f2ea', warn: '#b02a22', warnSoft: '#fbe9e6', white: '#ffffff' },
  sand: { paper: '#f6efe3', ink: '#1f1a14', ink2: '#5a5246', ink3: '#6e6555', accent: '#b04a1f', soft: '#f3e0d0', line: '#e4d5c0', good: '#1d6b45', goodSoft: '#e1efe5', warn: '#a62b22', warnSoft: '#f7e1dc', white: '#fffaf2' },
  mint: { paper: '#eef7f3', ink: '#13241d', ink2: '#42584e', ink3: '#587064', accent: '#136f52', soft: '#d6ece2', line: '#c8dfd4', good: '#136f52', goodSoft: '#d6ece2', warn: '#b0362c', warnSoft: '#f9e4e0', white: '#fbfffd' },
  night: { paper: '#12121c', ink: '#f4f2ff', ink2: '#cbc7e4', ink3: '#a8a3c8', accent: '#a99bff', soft: '#26234a', line: '#38345f', good: '#5fd39a', goodSoft: '#173528', warn: '#ff8f80', warnSoft: '#3b201d', white: '#1c1b30' },
}
export const themeVars = (name: ThemeName): CSSProperties =>
  Object.fromEntries(KEYS.map((k) => [`--r-${k}`, THEMES[name][k]])) as CSSProperties

const FIXED = new Set(['title', 'pipeline', 'layers', 'custom', 'image', 'recall', 'chart', 'equation'])   // looks that depend on their own colours
const VARIED: ThemeName[] = ['paper', 'sand', 'paper', 'mint', 'paper', 'night']
/** The look of a scene: a few kinds always have one; the rest take turns so a recap does not look the same all through. */
export function themeFor(block: string, index: number): ThemeName {
  if (block === 'statement' || block === 'code') return 'night'
  if (block === 'sketch') return 'sand'
  if (FIXED.has(block)) return 'paper'
  return VARIED[index % VARIED.length]!
}
export const SANS = "'Instrument Sans Variable', ui-sans-serif, system-ui, sans-serif"
export const SERIF = "'Source Serif 4 Variable', ui-serif, Georgia, serif"

/* eslint-disable @typescript-eslint/no-explicit-any */
export type D = Record<string, any>

/** Room kept under every picture for the paragraph that is spoken (see Video.tsx). */
export const CAPTION_SPACE = 196

/** How far along the n-th part is (0 to 1): parts arrive one after another across the first 70% of the scene. */
export function useAppear(index: number, count: number, lead = 16): number {
  const frame = useCurrentFrame()
  const { fps, durationInFrames } = useVideoConfig()
  const span = Math.max(1, (durationInFrames * 0.68 - lead) / Math.max(1, count))
  return spring({ frame: frame - (lead + index * span), fps, config: { damping: 200 }, durationInFrames: 22 })
}
/** The same as useAppear for a whole row of parts at once: parts [offset, offset + count) of `total`. */
export function useAppearAll(count: number, total: number, lead = 16, offset = 0): number[] {
  const frame = useCurrentFrame()
  const { fps, durationInFrames } = useVideoConfig()
  const span = Math.max(1, (durationInFrames * 0.68 - lead) / Math.max(1, total))
  return Array.from({ length: count }, (_, i) => spring({ frame: frame - (lead + (offset + i) * span), fps, config: { damping: 200 }, durationInFrames: 22 }))
}
export const rise = (p: number): CSSProperties => ({ opacity: p, transform: `translateY(${(1 - p) * 26}px)` })

export function useIntro(delay = 0) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  return spring({ frame: frame - delay, fps, config: { damping: 200 }, durationInFrames: 24 })
}

/** Soft shapes that drift slowly behind a scene, so the picture is never perfectly still while the voice talks. */
export function Drift() {
  const frame = useCurrentFrame()
  const blob = (size: number, x: number, y: number, speed: number, phase: number, color: string): CSSProperties => ({
    position: 'absolute', width: size, height: size, borderRadius: '50%', background: color, filter: 'blur(40px)',
    left: x + Math.sin(frame / speed + phase) * 46, top: y + Math.cos(frame / (speed * 1.3) + phase) * 34,
  })
  return (
    <div aria-hidden style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
      <div style={blob(420, 880, -120, 70, 0, 'rgba(79,63,196,0.10)')} />
      <div style={blob(360, -100, 420, 90, 2, 'rgba(46,125,91,0.08)')} />
    </div>
  )
}

/** Which scene is playing, the address of its picture, and the pages it drew on. */
export const SceneContext = createContext<{ image: string | null; index: number; sources: { title: string; url: string }[]; part?: number }>({ image: null, index: 0, sources: [] })

const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' } }

const ROOM = 6      // rounding, not an overflow

/** Shrinks a picture that is too tall, until it ends above the caption. Checked on every frame, as fonts can arrive late. */
function Fit({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  useLayoutEffect(() => {
    const el = box.current
    if (el && scale > 0.6 && el.scrollHeight > el.clientHeight + ROOM) setScale(scale - 0.05)
  })
  return (
    <div style={{ flex: 1, minHeight: 0 }}>
      <div ref={box} style={{ width: `${100 / scale}%`, height: `${100 / scale}%`, display: 'flex', flexDirection: 'column', transform: scale === 1 ? undefined : `scale(${scale})`, transformOrigin: '0 0' }}>{children}</div>
    </div>
  )
}

/** The frame every block sits in: a heading, and a badge on scenes that go beyond the student's own material. */
export function Stage({ title, extra, children, center }: { title?: string; extra?: boolean; children: ReactNode; center?: boolean }) {
  const p = useIntro()
  const { sources, index } = useContext(SceneContext)
  const frame = useCurrentFrame()
  const { durationInFrames } = useVideoConfig()
  const push = 1 + 0.032 * Math.min(1, frame / durationInFrames)           // the camera drifts slowly towards the picture
  const names = [...new Set(sources.map((s) => host(s.url)).filter(Boolean))].slice(0, 3)
  return (
    <div style={{ position: 'absolute', inset: 0, background: C.paper, fontFamily: SANS, color: C.ink, padding: `46px 76px ${CAPTION_SPACE}px`, display: 'flex', flexDirection: 'column' }}>
      <Drift />
      {(title || extra) && (
        <div style={{ ...rise(p), position: 'relative', display: 'flex', alignItems: 'center', gap: 20, minHeight: 60, marginBottom: 14 }}>
          {title && <h1 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: title.length > 52 ? 34 : title.length > 34 ? 40 : 48, lineHeight: 1.1, margin: 0, letterSpacing: '-0.01em' }}>{title}</h1>}
          {extra && (
            <div style={{ marginLeft: 'auto', flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
              <span style={{ border: `2px solid ${C.accent}`, color: C.accent, borderRadius: 999, padding: '6px 18px', fontSize: 22, fontWeight: 600 }}>Beyond your notes</span>
              {names.length > 0 && <span style={{ fontSize: 17, color: C.ink3 }}>From the web: {names.join(', ')}</span>}
            </div>
          )}
        </div>
      )}
      <div style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', transform: `scale(${push})`, transformOrigin: index % 2 ? '28% 30%' : '72% 30%' }}>
        <Fit>{center ? <div style={{ display: 'flex', flexDirection: 'column', marginBlock: 'auto' }}>{children}</div> : children}</Fit>
      </div>
    </div>
  )
}
