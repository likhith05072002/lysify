import type { Document } from '@/api'
import { cx } from '@/components/ui'

/** "apply_all_plan" reads as a filename; show it as a title. */
export function courseTitle(title: string) {
  const clean = title.replace(/\s*\(sample\)$/i, '').replace(/[_]+|(?<=\w)-(?=\w)/g, ' ').replace(/\s+/g, ' ').trim()
  return clean.charAt(0).toUpperCase() + clean.slice(1)
}

// Calm, distinct colours: indigo, teal, forest, amber, rose, plum, slate blue, terracotta.
const HUES = [248, 186, 152, 36, 350, 290, 216, 14]

/** FNV-1a, so similar ids still land on different colours. */
function hue(id: string) {
  let h = 2166136261
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return HUES[(h >>> 0) % HUES.length]!
}

function initials(title: string) {
  const words = courseTitle(title).split(/\s+/).filter((w) => /[a-z0-9]/i.test(w))
  return (words.length > 1 ? words[0]![0]! + words[1]![0]! : (words[0] ?? '?').slice(0, 2)).toUpperCase()
}

/** A deterministic cover so courses can be told apart at a glance. */
export function CourseArt({ doc, className }: { doc: Pick<Document, 'id' | 'title'>; className?: string }) {
  const h = hue(doc.id)
  return (
    <div
      aria-hidden
      className={cx('relative overflow-hidden', className)}
      style={{ background: `linear-gradient(135deg, hsl(${h} 42% 30%), hsl(${(h + 28) % 360} 48% 44%))` }}
    >
      <svg viewBox="0 0 200 120" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full">
        <g fill="none" stroke="white" strokeOpacity="0.14">
          {[24, 44, 64, 84, 104, 124].map((r) => <circle key={r} cx="180" cy="118" r={r} />)}
        </g>
      </svg>
      <span className="absolute bottom-3 left-4 text-3xl font-semibold tracking-tight text-white/90">{initials(doc.title)}</span>
    </div>
  )
}

/** The same cover, as a small square for lists. */
export function CourseThumb({ doc, className }: { doc: Pick<Document, 'id' | 'title'>; className?: string }) {
  const h = hue(doc.id)
  return (
    <span
      aria-hidden
      className={cx('flex shrink-0 items-center justify-center rounded-lg text-sm font-semibold text-white/95', className ?? 'size-12')}
      style={{ background: `linear-gradient(135deg, hsl(${h} 42% 32%), hsl(${(h + 28) % 360} 48% 46%))` }}
    >
      {initials(doc.title)}
    </span>
  )
}
