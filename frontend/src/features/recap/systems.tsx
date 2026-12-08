import type { ReactNode } from 'react'
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { C, SANS, Stage, type D } from './kit'

/* The two blocks that show how a system works: a pipeline (things flow through it, and each stage opens up to
   show what happens inside) and layers (a stack with traffic going between the layers). */

const W = 1128, H = 404

/** Words wrapped onto lines of at most `max` characters; the rest is cut with an ellipsis. */
export function wrap(text: string, max: number, lines = 3): string[] {
  const out: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    if ((line + ' ' + word).trim().length > max && line) {
      out.push(line)
      line = word
    } else line = (line + ' ' + word).trim()
  }
  if (line) out.push(line)
  if (out.length > lines) {
    out.length = lines
    out[lines - 1] = out[lines - 1]!.replace(/[ ,.;:]*\S*$/, '') + '…'
  }
  return out
}
function Lines({ x, y, text, max, size, color = C.ink2, weight = 400, anchor = 'middle', lines = 3, gap = 1.28 }: { x: number; y: number; text: string; max: number; size: number; color?: string; weight?: number; anchor?: 'start' | 'middle'; lines?: number; gap?: number }) {
  return <>{wrap(text, max, lines).map((l, i) => <text key={i} x={x} y={y + i * size * gap} textAnchor={anchor} fontSize={size} fontWeight={weight} fill={color} fontFamily={SANS}>{l}</text>)}</>
}

/** A small picture of what is moving through: a document, pieces of text, vectors, a table, an image, a signal, an answer. */
export function Glyph({ kind, x, y, s = 1, o = 1 }: { kind: string; x: number; y: number; s?: number; o?: number }) {
  const common = { fill: C.white, stroke: C.ink, strokeWidth: 3, strokeLinejoin: 'round' as const }
  let body: ReactNode
  switch (kind) {
    case 'chunks':
      body = <>{[0, 1, 2].map((i) => <rect key={i} x={-20 + i * 7} y={-20 + i * 11} width={32} height={16} rx={4} {...common} fill={i === 1 ? C.soft : C.white} stroke={C.accent} />)}</>
      break
    case 'vectors':
      body = <>
        <path d="M-18 -22 H-26 V22 H-18 M18 -22 H26 V22 H18" fill="none" stroke={C.accent} strokeWidth={3} strokeLinecap="round" />
        {[-14, 0, 14].flatMap((cy) => [-9, 9].map((cx) => <circle key={`${cx}${cy}`} cx={cx} cy={cy} r={4.5} fill={C.accent} opacity={0.5 + ((cx + cy + 30) % 5) / 10} />))}
      </>
      break
    case 'records':
      body = <>
        <rect x={-24} y={-22} width={48} height={44} rx={5} {...common} />
        <path d="M-24 -7 H24 M-24 8 H24 M-4 -22 V22" stroke={C.good} strokeWidth={2.5} fill="none" />
        <rect x={-24} y={-22} width={48} height={15} rx={5} fill={C.goodSoft} stroke={C.ink} strokeWidth={3} />
      </>
      break
    case 'image':
      body = <>
        <rect x={-26} y={-20} width={52} height={40} rx={5} {...common} />
        <path d="M-22 16 L-8 -2 L2 10 L10 2 L22 16 Z" fill={C.goodSoft} stroke={C.good} strokeWidth={2.5} strokeLinejoin="round" />
        <circle cx={12} cy={-8} r={4.5} fill={C.accent} />
      </>
      break
    case 'signal':
      body = <path d="M-28 0 C-22 -22 -14 -22 -8 0 S4 22 10 0 S20 -22 28 0" fill="none" stroke={C.accent} strokeWidth={4.5} strokeLinecap="round" />
      break
    case 'answer':
      body = <>
        <path d="M-26 -20 H26 Q30 -20 30 -16 V10 Q30 14 26 14 H-6 L-18 24 V14 H-26 Q-30 14 -30 10 V-16 Q-30 -20 -26 -20 Z" fill={C.accent} />
        <path d="M-18 -8 H18 M-18 3 H8" stroke={C.white} strokeWidth={3.5} strokeLinecap="round" />
      </>
      break
    default:
      body = <>
        <path d="M-17 -24 H7 L19 -12 V24 H-17 Z" {...common} />
        <path d="M7 -24 V-12 H19" fill="none" stroke={C.ink} strokeWidth={3} strokeLinejoin="round" />
        <path d="M-10 -2 H11 M-10 7 H11 M-10 16 H4" stroke={C.ink3} strokeWidth={2.5} strokeLinecap="round" />
      </>
  }
  return <g transform={`translate(${x} ${y}) scale(${s})`} opacity={o}>{body}</g>
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const ease = Easing.inOut(Easing.cubic)

/* ─── pipeline ─── */
export function Pipeline({ data, extra }: { data: D; extra?: boolean }) {
  const frame = useCurrentFrame()
  const { durationInFrames: T } = useVideoConfig()
  const stages: D[] = data.stages
  const n = stages.length
  const trackY = 160, srcX = 70, outX = W - 88
  const x0 = 270, x1 = 840
  const xs = stages.map((_, i) => (n === 1 ? (x0 + x1) / 2 : x0 + (i * (x1 - x0)) / (n - 1)))
  const spacing = n > 1 ? (x1 - x0) / (n - 1) : 300
  const bw = Math.min(158, spacing - 26), bh = 92

  // when the stages appear, and when each one is opened up
  const reveal = (i: number) => interpolate(frame, [12 + i * 10, 28 + i * 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) })
  const opened = stages.map((st, i) => (st.inside.length ? i : -1)).filter((i) => i >= 0)
  const t0 = T * 0.24, t1 = T * 0.9
  const slice = opened.length ? (t1 - t0) / opened.length : 1
  const zoom = (i: number) => {
    const j = opened.indexOf(i)
    if (j < 0) return 0
    const a = t0 + j * slice
    return interpolate(frame, [a, a + 22, a + slice - 20, a + slice], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease })
  }
  const activeIdx = opened.find((i) => zoom(i) > 0.01) ?? -1
  const anyZoom = Math.max(0, ...opened.map(zoom))
  const reach = srcX + 60 + (xs[n - 1]! - srcX + bw) * clamp01((frame - 12) / (12 + n * 10)) + 40

  // things flowing along the track
  const L = 120, P = 7
  const particles = Array.from({ length: P }, (_, k) => {
    const t = (((frame - 20) / L + k / P) % 1 + 1) % 1
    const x = srcX + 50 + t * (outX - 40 - (srcX + 50))
    let kind = data.source.item
    stages.forEach((st, i) => { if (x > xs[i]! + bw / 2) kind = st.item })
    if (x > outX - 78) kind = data.output.item
    const inside = xs.some((sx) => Math.abs(x - sx) < bw / 2 - 6)
    return { k, x, kind, show: frame > 20 && x < reach && !inside }
  })

  return (
    <Stage title={data.title} extra={extra}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', flex: 1 }}>
        <g opacity={1 - anyZoom * 0.9} transform={`translate(${W / 2} ${H / 2}) scale(${1 + anyZoom * 0.04}) translate(${-W / 2} ${-H / 2})`}>
          {/* the track */}
          <path d={`M ${srcX + 50} ${trackY} H ${outX - 40}`} stroke={C.line} strokeWidth={8} strokeLinecap="round" />
          <path d={`M ${srcX + 50} ${trackY} H ${Math.min(outX - 40, reach)}`} stroke={C.accent} strokeWidth={4} strokeLinecap="round" strokeDasharray="2 14" opacity={0.7} />
          {/* where it starts: a heap of documents */}
          <SourceHeap x={srcX} y={trackY} kind={data.source.item} frame={frame} />
          <Lines x={srcX} y={trackY + 92} text={data.source.label} max={14} size={21} color={C.ink} weight={700} lines={3} />
          {particles.filter((p) => p.show).map((p) => <Glyph key={p.k} kind={p.kind} x={p.x} y={trackY - 2 + Math.sin((frame + p.k * 9) / 8) * 3} s={0.62} />)}
          {/* the stages */}
          {stages.map((st, i) => {
            const r = reveal(i)
            const live = i === activeIdx
            return (
              <g key={i} opacity={r} transform={`translate(0 ${(1 - r) * 20})`}>
                <rect x={xs[i]! - bw / 2} y={trackY - bh / 2} width={bw} height={bh} rx={18} fill={C.white} stroke={C.accent} strokeWidth={live ? 5 : 3.5} />
                <circle cx={xs[i]! - bw / 2 + 4} cy={trackY - bh / 2 + 4} r={17} fill={C.accent} />
                <text x={xs[i]! - bw / 2 + 4} y={trackY - bh / 2 + 11} textAnchor="middle" fontSize={20} fontWeight={700} fill={C.white} fontFamily={SANS}>{i + 1}</text>
                <Lines x={xs[i]!} y={trackY - (wrap(st.label, 13, 2).length - 1) * 11 + 6} text={st.label} max={13} size={24} color={C.ink} weight={700} lines={2} gap={1.15} />
                <Lines x={xs[i]!} y={trackY + bh / 2 + 28} text={st.detail} max={Math.max(14, Math.floor(spacing / 10.2))} size={19} lines={4} />
                {st.inside.length > 0 && <text x={xs[i]!} y={trackY - bh / 2 - 12} textAnchor="middle" fontSize={17} fill={C.accent} fontFamily={SANS} fontWeight={600} opacity={interpolate(frame, [T * 0.15, T * 0.22], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })}>look inside</text>}
              </g>
            )
          })}
          {/* where it ends up */}
          <g opacity={reveal(n)}>
            <rect x={outX - 54} y={trackY - 54} width={108} height={108} rx={22} fill={C.soft} stroke={C.accent} strokeWidth={4} />
            <Glyph kind={data.output.item} x={outX} y={trackY} s={1.3} />
            <Lines x={outX} y={trackY + 94} text={data.output.label} max={13} size={21} color={C.ink} weight={700} lines={3} />
          </g>
        </g>

        {/* a stage opening up: the box grows into a panel showing what happens inside */}
        {opened.map((i) => {
          const e = zoom(i)
          if (e <= 0.001) return null
          const st = stages[i]!
          const prev = i === 0 ? data.source.item : stages[i - 1]!.item
          const bx = xs[i]! - bw / 2, by = trackY - bh / 2
          const px = 6, py = 2, pw = W - 12, ph = H - 4
          const rx = bx + (px - bx) * e, ry = by + (py - by) * e, rw = bw + (pw - bw) * e, rh = bh + (ph - bh) * e
          const content = clamp01((e - 0.72) / 0.28)
          const j = opened.indexOf(i)
          const local = frame - (t0 + j * slice)         // frames since this stage began to open
          const steps: D[] = st.inside
          const sw = Math.min(250, (W - 80 - (steps.length - 1) * 38) / steps.length)
          const left = (W - (steps.length * sw + (steps.length - 1) * 38)) / 2
          const stepP = (k: number) => clamp01((local - 30 - k * (slice - 80) / (steps.length + 0.5)) / 16)
          const travel = clamp01((local - 24) / (slice - 70))
          const gx = left + 20 + travel * (steps.length * sw + (steps.length - 1) * 38 - 40)
          return (
            <g key={i}>
              <rect x={rx} y={ry} width={rw} height={rh} rx={18 + 10 * e} fill={C.white} stroke={C.accent} strokeWidth={4} />
              <g opacity={content}>
                <circle cx={46} cy={44} r={21} fill={C.accent} />
                <text x={46} y={52} textAnchor="middle" fontSize={24} fontWeight={700} fill={C.white} fontFamily={SANS}>{i + 1}</text>
                <text x={82} y={50} fontSize={38} fontWeight={700} fill={C.ink} fontFamily={SANS}>{st.label}</text>
                <Lines x={82} y={82} text={st.detail} max={80} size={24} anchor="start" lines={2} />
                {/* what is moving, changing as it passes the steps */}
                <path d={`M ${left} 150 H ${left + steps.length * sw + (steps.length - 1) * 38}`} stroke={C.line} strokeWidth={6} strokeLinecap="round" />
                {steps.map((s, k) => {
                  const p = stepP(k)
                  const sx = left + k * (sw + 38)
                  return (
                    <g key={k} opacity={p} transform={`translate(0 ${(1 - p) * 16})`}>
                      <rect x={sx} y={180} width={sw} height={176} rx={16} fill={C.soft} stroke={C.accent} strokeWidth={2.5} />
                      <circle cx={sx + 26} cy={208} r={16} fill={C.accent} />
                      <text x={sx + 26} y={214} textAnchor="middle" fontSize={18} fontWeight={700} fill={C.white} fontFamily={SANS}>{k + 1}</text>
                      <Lines x={sx + 52} y={215} text={s.label} max={Math.floor((sw - 40) / 13.5)} size={24} color={C.ink} weight={700} anchor="start" lines={2} gap={1.12} />
                      <Lines x={sx + 18} y={262 + (s.label.length > Math.floor((sw - 40) / 13.5) ? 14 : 0)} text={s.detail} max={Math.floor((sw - 30) / 10.4)} size={20} anchor="start" lines={4} />
                      {k < steps.length - 1 && <path d={`M ${sx + sw + 6} 268 H ${sx + sw + 30} M ${sx + sw + 21} 259 L ${sx + sw + 31} 268 L ${sx + sw + 21} 277`} fill="none" stroke={C.accent} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" opacity={0.8} />}
                    </g>
                  )
                })}
                <Glyph kind={travel > 0.5 ? st.item : prev} x={gx} y={150} s={0.85} />
                <text x={left - 6} y={128} fontSize={16} fill={C.ink3} fontFamily={SANS} fontWeight={600}>IN</text>
                <text x={left + steps.length * sw + (steps.length - 1) * 38 + 6} y={128} textAnchor="end" fontSize={16} fill={C.ink3} fontFamily={SANS} fontWeight={600}>OUT</text>
                {st.tools.length > 0 && (
                  <g opacity={clamp01((local - 40) / 20)}>
                    <text x={left} y={386} fontSize={18} fill={C.ink3} fontWeight={600} fontFamily={SANS}>TOOLS AND METHODS</text>
                    {st.tools.map((t: string, k: number) => {
                      const tx = left + 214 + st.tools.slice(0, k).reduce((a: number, b: string) => a + b.length * 11.5 + 52, 0)
                      return (
                        <g key={k}>
                          <rect x={tx} y={366} width={t.length * 11.5 + 34} height={30} rx={15} fill={C.accent} />
                          <text x={tx + 17 + (t.length * 11.5) / 2} y={387} textAnchor="middle" fontSize={18} fontWeight={600} fill={C.white} fontFamily={SANS}>{t}</text>
                        </g>
                      )
                    })}
                  </g>
                )}
              </g>
            </g>
          )
        })}
      </svg>
    </Stage>
  )
}

function SourceHeap({ x, y, kind, frame }: { x: number; y: number; kind: string; frame: number }) {
  const spots = [[-26, -26], [4, -34], [30, -18], [-34, 4], [-4, 0], [26, 12], [-18, 30], [12, 34], [38, 38]]
  return (
    <g>
      {spots.map(([dx, dy], i) => <Glyph key={i} kind={kind} x={x + dx!} y={y + dy! + Math.sin((frame + i * 11) / 14) * 2.5} s={0.58} o={0.95} />)}
    </g>
  )
}

/* ─── layers ─── */
const bezier = (t: number, p: number[]) => {
  const u = 1 - t
  return [0, 1].map((k) => u * u * u * p[k]! + 3 * u * u * t * p[2 + k]! + 3 * u * t * t * p[4 + k]! + t * t * t * p[6 + k]!) as [number, number]
}

export function Layers({ data, extra }: { data: D; extra?: boolean }) {
  const frame = useCurrentFrame()
  const { fps, durationInFrames: T } = useVideoConfig()
  const layers: D[] = data.layers
  const flows: D[] = data.flows
  const n = layers.length
  const gap = 12
  const lh = Math.min(112, (H - (n - 1) * gap) / n)
  const lw = 760
  const top = (H - (n * lh + (n - 1) * gap)) / 2
  const mid = (i: number) => top + i * (lh + gap) + lh / 2
  const built = (i: number) => spring({ frame: frame - (10 + i * Math.max(8, (T * 0.3) / n)), fps, config: { damping: 200 }, durationInFrames: 22 })
  const flowStart = T * 0.38
  const orchestrator = /orchestr|control|coordinat|manager|agent|supervis|router/i

  return (
    <Stage title={data.title} extra={extra}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', flex: 1 }}>
        {layers.map((layer, i) => {
          const p = built(i)
          const hot = orchestrator.test(layer.name)
          const y = top + i * (lh + gap)
          let cx = 372
          return (
            <g key={i} opacity={p} transform={`translate(${(1 - p) * -40} 0)`}>
              <rect x={0} y={y} width={lw} height={lh} rx={18} fill={hot ? C.accent : C.white} stroke={hot ? C.accent : C.line} strokeWidth={3} />
              <text x={24} y={y + 38} fontSize={30} fontWeight={700} fill={hot ? C.white : C.ink} fontFamily={SANS}>{layer.name}</text>
              <Lines x={24} y={y + 66} text={layer.role} max={33} size={19.5} color={hot ? 'rgba(255,255,255,0.9)' : C.ink2} anchor="start" lines={3} gap={1.22} />
              {layer.parts.map((part: string, k: number) => {
                const w = Math.max(100, part.length * 12.4 + 34)
                const chipX = cx
                cx += w + 12
                if (chipX + w > lw - 12) return null
                return (
                  <g key={k}>
                    <rect x={chipX} y={y + lh / 2 - 21} width={w} height={42} rx={21} fill={hot ? C.white : C.soft} stroke={hot ? C.white : C.accent} strokeWidth={2} />
                    <text x={chipX + w / 2} y={y + lh / 2 + 7} textAnchor="middle" fontSize={20} fontWeight={600} fill={hot ? C.accent : C.ink} fontFamily={SANS}>{part}</text>
                  </g>
                )
              })}
            </g>
          )
        })}
        {flows.map((f, k) => {
          const a = mid(f.from), b = mid(f.to)
          const dx = 60 + k * 46
          const pts = [lw, a, lw + dx, a, lw + dx, b, lw, b]
          const appear = clamp01((frame - (flowStart + k * 14)) / 18)
          if (appear <= 0) return null
          const peak = bezier(0.5, pts)
          const dots = [0, 1].map((d) => {
            const t = ((((frame - flowStart - k * 14) / 80 + d * 0.5) % 1) + 1) % 1
            return bezier(t, pts)
          })
          return (
            <g key={k} opacity={appear}>
              <path d={`M ${pts[0]} ${pts[1]} C ${pts[2]} ${pts[3]}, ${pts[4]} ${pts[5]}, ${pts[6]} ${pts[7]}`} fill="none" stroke={C.accent} strokeWidth={4} strokeLinecap="round" opacity={0.55} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - appear} />
              <path d={`M ${lw + 15} ${b - 9} L ${lw + 1} ${b} L ${lw + 15} ${b + 9}`} stroke={C.accent} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              {dots.map(([x, y], d) => <circle key={d} cx={x} cy={y} r={7.5} fill={C.accent} />)}
              <g transform={`translate(${peak[0] + 10} ${peak[1]})`}>
                <rect x={0} y={-17} width={f.label.length * 9.6 + 26} height={34} rx={17} fill={C.white} stroke={C.accent} strokeWidth={2} />
                <text x={13} y={6} fontSize={18} fontWeight={600} fill={C.ink} fontFamily={SANS}>{f.label}</text>
              </g>
            </g>
          )
        })}
      </svg>
    </Stage>
  )
}

