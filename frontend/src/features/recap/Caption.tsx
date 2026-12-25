import { useCurrentFrame } from 'remotion'
import type { RecapScene } from '@/api'
import { C, SANS } from './kit'

/* The words being spoken, shown under the picture and following the voice word by word, so the explanation
   can be read as well as heard. The timing is worked out from the length of the sentences, since the voice
   does not report where each sentence falls. */

export interface Segment { text: string; from: number; to: number }

const sentencesOf = (text: string) => text.split(/(?<=[.!?])\s+/).map((t) => t.trim()).filter(Boolean)

/** Each sentence with when it is spoken (seconds into the scene's audio). A "pause and think" scene is spoken as the
 *  question, a quiet gap, then the answer. */
export function segments(scene: Pick<RecapScene, 'narration' | 'seconds' | 'data' | 'block'>): Segment[] {
  const spread = (list: string[], from: number, to: number): Segment[] => {
    const total = list.reduce((a, t) => a + t.length + 8, 0) || 1
    let at = from
    return list.map((text) => {
      const span = ((text.length + 8) / total) * (to - from)
      const seg = { text, from: at, to: at + span }
      at += span
      return seg
    })
  }
  const d = scene.data as { think_from?: number; think_to?: number; answer?: string }
  if (scene.block === 'recall' && d.think_from != null && d.think_to != null && d.answer) {
    return [...spread(sentencesOf(scene.narration), 0, d.think_from), ...spread(["Here's the answer.", ...sentencesOf(d.answer)], d.think_to, scene.seconds)]
  }
  return spread(sentencesOf(scene.narration), 0, scene.seconds)
}

export function Caption({ scene, lead }: { scene: RecapScene; lead: number }) {
  const frame = useCurrentFrame()
  const list = segments(scene)
  if (!list.length) return null
  const t = (frame - lead) / 30
  let at = 0
  list.forEach((seg, i) => { if (t >= seg.from) at = i })
  const seg = list[at]!
  const progress = Math.max(0, Math.min(1, (t - seg.from) / Math.max(0.2, seg.to - seg.from)))
  const words = seg.text.split(' ')
  const spoken = t < 0 ? 0 : Math.ceil(progress * words.length)
  const thinking = scene.block === 'recall' && (scene.data as { think_from?: number; think_to?: number }).think_from != null &&
    t > (scene.data as { think_from: number }).think_from && t < (scene.data as { think_to: number }).think_to
  return (
    <div style={{ position: 'absolute', left: 76, right: 76, bottom: 30, minHeight: 112, background: C.white, border: `2px solid ${C.line}`, borderRadius: 22, padding: '16px 28px', fontFamily: SANS, display: 'flex', alignItems: 'center', boxShadow: '0 8px 24px rgba(28,27,25,0.08)' }}>
      <p style={{ margin: 0, fontSize: seg.text.length > 165 ? 24 : 29, lineHeight: 1.36, fontWeight: 500, color: C.ink3 }}>
        {thinking ? <span style={{ color: C.accent, fontWeight: 600 }}>Take a few seconds to think…</span>
          : words.map((w, i) => <span key={i} style={{ color: C.ink, opacity: i < spoken ? 1 : 0.38 }}>{w}{' '}</span>)}
      </p>
      <div aria-hidden style={{ position: 'absolute', left: 28, right: 28, bottom: 10, height: 4, borderRadius: 2, background: C.line, overflow: 'hidden' }}>
        <div style={{ width: `${Math.min(100, Math.max(0, (t / Math.max(0.1, scene.seconds)) * 100))}%`, height: '100%', background: C.accent, opacity: 0.55 }} />
      </div>
    </div>
  )
}
