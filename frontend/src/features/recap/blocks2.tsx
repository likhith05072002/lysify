import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { C, rise, SANS, SERIF, Stage, useAppear, useAppearAll, type D } from './kit'
import { wrap } from './systems'

/* The newer blocks, made to look less like slides: points with their meanings (cards), one bold line of
   animated type (statement), code lit up step by step (code), a comparison grid (table), a worked example
   solved line by line (steps), overlapping ideas (venn) and a whiteboard sketch that draws itself (sketch).
   Same rule as the others: the server fills the fields, these only draw them. */

const MONO = "ui-monospace, 'JetBrains Mono', 'Cascadia Code', Menlo, Consolas, monospace"

/* ─── cards: each main point with what it is ─── */
export function Cards({ data, extra }: { data: D; extra?: boolean }) {
  const cards: D[] = data.cards
  const cols = cards.length <= 3 ? cards.length : cards.length === 4 ? 2 : 3
  const small = cards.length >= 5
  return (
    <Stage title={data.title} extra={extra} center={!data.title}>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: small ? 16 : 22 }}>
        {cards.map((card, i) => <CardTile key={i} i={i} n={cards.length} card={card} small={small} />)}
      </div>
    </Stage>
  )
}
function CardTile({ i, n, card, small }: { i: number; n: number; card: D; small: boolean }) {
  const p = useAppear(i, n)
  return (
    <div style={{ ...rise(p), position: 'relative', overflow: 'hidden', background: C.white, border: `2px solid ${C.line}`, borderRadius: 22, padding: small ? '16px 20px 14px' : '22px 26px 20px', transform: `translateY(${(1 - p) * 30}px) scale(${0.96 + 0.04 * p})` }}>
      <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 7, background: C.accent, transform: `scaleY(${p})`, transformOrigin: 'top' }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: small ? 6 : 10 }}>
        <span style={{ flexShrink: 0, width: small ? 30 : 38, height: small ? 30 : 38, borderRadius: '50%', background: C.soft, color: C.accent, fontWeight: 800, fontSize: small ? 17 : 21, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</span>
        <div style={{ fontSize: small ? 25 : 31, fontWeight: 700, lineHeight: 1.1 }}>{card.term}</div>
      </div>
      <div style={{ fontSize: small ? 18 : 22, lineHeight: 1.34, color: C.ink2 }}>{card.meaning}</div>
      {card.example && <div style={{ marginTop: small ? 6 : 10, fontSize: small ? 16 : 19, lineHeight: 1.3, color: C.accent, fontStyle: 'italic' }}>{card.example}</div>}
    </div>
  )
}

/* ─── statement: one big line of type, word by word ─── */
export function Statement({ data, extra }: { data: D; extra?: boolean }) {
  const words = String(data.statement).split(' ')
  const marked = new Set<string>((data.emphasis ?? []).flatMap((e: string) => e.toLowerCase().split(' ')))
  const size = data.statement.length < 60 ? 84 : data.statement.length < 100 ? 66 : 54
  const cap = useAppear(1, 2, 54)
  return (
    <Stage extra={extra} center>
      <div style={{ textAlign: 'center', padding: '0 30px' }}>
        <div style={{ fontFamily: SERIF, fontWeight: 600, fontSize: size, lineHeight: 1.16, letterSpacing: '-0.01em' }}>
          {words.map((w, i) => <Word key={i} i={i} n={words.length} word={w} hot={marked.has(w.toLowerCase().replace(/[.,;:!?"')]+$/g, '').replace(/^["'(]+/, ''))} />)}
        </div>
        {data.caption && <div style={{ ...rise(cap), marginTop: 30, fontSize: 30, lineHeight: 1.3, color: C.ink2, maxWidth: 880, marginInline: 'auto' }}>{data.caption}</div>}
      </div>
    </Stage>
  )
}
function Word({ i, n, word, hot }: { i: number; n: number; word: string; hot: boolean }) {
  const frame = useCurrentFrame()
  const { fps, durationInFrames } = useVideoConfig()
  const at = 8 + (i / n) * Math.min(durationInFrames * 0.5, n * 5)
  const p = spring({ frame: frame - at, fps, config: { damping: 14, stiffness: 140 }, durationInFrames: 22 })
  return (
    <span style={{ display: 'inline-block', marginRight: '0.28em', opacity: Math.min(1, p * 1.6), transform: `translateY(${(1 - p) * 34}px) scale(${0.85 + 0.15 * p})`, color: hot ? C.accent : C.ink, position: 'relative' }}>
      {word}
      {hot && <span style={{ position: 'absolute', left: 0, bottom: -4, height: 7, borderRadius: 4, background: C.accent, width: `${Math.max(0, Math.min(1, (p - 0.6) * 2.5)) * 100}%`, opacity: 0.45 }} />}
    </span>
  )
}

/* ─── code: lines lit up one step at a time ─── */
export function Code({ data, extra }: { data: D; extra?: boolean }) {
  const frame = useCurrentFrame()
  const { durationInFrames } = useVideoConfig()
  const lines: string[] = String(data.code).split('\n')
  const steps: D[] = data.steps ?? []
  const lineH = Math.max(22, Math.min(34, Math.floor(330 / lines.length)))
  const size = Math.max(14, Math.min(22, lineH - 8))
  const reveal = interpolate(frame, [6, Math.min(durationInFrames * 0.3, 70)], [0, lines.length], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const span = (durationInFrames * 0.72 - 40) / Math.max(1, steps.length)
  const current = steps.length ? Math.max(-1, Math.min(steps.length - 1, Math.floor((frame - 40) / span))) : -1
  const lit = new Set<number>(current >= 0 ? steps[current]!.lines : [])
  return (
    <Stage title={data.title} extra={extra}>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 28 }}>
        <div style={{ flex: '1 1 62%', minWidth: 0, background: C.white, border: `2px solid ${C.line}`, borderRadius: 20, padding: '16px 0', overflow: 'hidden', alignSelf: 'flex-start' }}>
          <div style={{ padding: '0 22px 8px', fontSize: 15, letterSpacing: '0.1em', textTransform: 'uppercase', color: C.ink3, fontFamily: SANS, fontWeight: 600 }}>{data.language}</div>
          {lines.map((ln, i) => (
            <div key={i} style={{ display: 'flex', height: lineH, alignItems: 'center', fontFamily: MONO, fontSize: size, whiteSpace: 'pre', opacity: Math.max(0, Math.min(1, reveal - i)) * (current < 0 || lit.has(i + 1) ? 1 : 0.38), background: lit.has(i + 1) ? C.soft : 'transparent', borderLeft: `5px solid ${lit.has(i + 1) ? C.accent : 'transparent'}`, transition: 'none' }}>
              <span style={{ width: 46, textAlign: 'right', paddingRight: 16, color: C.ink3, flexShrink: 0 }}>{i + 1}</span>
              <span style={{ color: C.ink }}>{ln}</span>
            </div>
          ))}
        </div>
        <div style={{ flex: '1 1 38%', minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 12 }}>
          {steps.map((st, i) => <CodeNote key={i} i={i} current={current} note={st.note} />)}
        </div>
      </div>
    </Stage>
  )
}
function CodeNote({ i, current, note }: { i: number; current: number; note: string }) {
  const on = i === current
  return (
    <div style={{ opacity: i <= current ? 1 : 0.0, transform: `translateX(${i <= current ? 0 : 24}px)`, display: 'flex', gap: 14, alignItems: 'flex-start', background: on ? C.soft : C.white, border: `2px solid ${on ? C.accent : C.line}`, borderRadius: 16, padding: '10px 16px' }}>
      <span style={{ flexShrink: 0, width: 32, height: 32, borderRadius: '50%', background: C.accent, color: C.paper, fontWeight: 800, fontSize: 18, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</span>
      <span style={{ fontSize: 22, lineHeight: 1.3, color: C.ink }}>{note}</span>
    </div>
  )
}

/* ─── table: a comparison grid, row by row ─── */
export function Table({ data, extra }: { data: D; extra?: boolean }) {
  const cols: string[] = data.columns
  const rows: D[] = data.rows
  const grid = `minmax(170px, 0.9fr) repeat(${cols.length}, 1fr)`
  const head = useAppear(0, rows.length + 2)
  const mark = useAppear(rows.length + 1, rows.length + 2)
  return (
    <Stage title={data.title} extra={extra} center>
      <div style={{ ...rise(head), display: 'grid', gridTemplateColumns: grid, gap: 10, padding: '0 22px 10px', fontSize: 21, fontWeight: 700, color: C.accent, textTransform: 'uppercase', letterSpacing: '0.07em' }}>
        <span />{cols.map((c, i) => <span key={i}>{c}</span>)}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {rows.map((r, i) => <TableRow key={i} i={i + 1} n={rows.length + 2} row={r} grid={grid} hot={data.highlight === i} mark={mark} dense={rows.length >= 5} />)}
      </div>
    </Stage>
  )
}
function TableRow({ i, n, row, grid, hot, mark, dense }: { i: number; n: number; row: D; grid: string; hot: boolean; mark: number; dense: boolean }) {
  const p = useAppear(i, n)
  return (
    <div style={{ ...rise(p), display: 'grid', gridTemplateColumns: grid, gap: 10, alignItems: 'center', background: hot && mark > 0.5 ? C.soft : C.white, border: `2px solid ${hot && mark > 0.5 ? C.accent : C.line}`, borderRadius: 16, padding: dense ? '9px 22px' : '15px 22px' }}>
      <span style={{ fontSize: dense ? 22 : 26, fontWeight: 700 }}>{row.label}</span>
      {(row.cells as string[]).map((c, k) => <span key={k} style={{ fontSize: dense ? 18 : 22, lineHeight: 1.25, color: C.ink2 }}>{c}</span>)}
    </div>
  )
}

/* ─── steps: a worked example, line by line ─── */
export function Steps({ data, extra }: { data: D; extra?: boolean }) {
  const steps: D[] = data.steps
  const n = steps.length + 2
  const top = useAppear(0, n)
  const done = useAppear(n - 1, n)
  const dense = steps.length >= 4
  const tight = steps.length >= 6
  return (
    <Stage title={data.title} extra={extra}>
      {data.problem && (
        <div style={{ ...rise(top), background: C.accent, color: C.paper, borderRadius: 18, padding: tight ? '6px 22px' : dense ? '10px 22px' : '14px 26px', fontSize: tight ? 22 : dense ? 24 : 28, fontWeight: 600, marginBottom: dense ? 10 : 16 }}>{data.problem}</div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: tight ? 6 : dense ? 8 : 12 }}>
        {steps.map((st, i) => <StepRow key={i} i={i + 1} n={n} step={st} k={i + 1} dense={dense} tight={tight} />)}
      </div>
      {data.result && (
        <div style={{ ...rise(done), marginTop: dense ? 10 : 16, display: 'flex', alignItems: 'center', gap: 16, background: C.goodSoft, border: `2px solid ${C.good}`, borderRadius: 18, padding: dense ? '8px 22px' : '12px 26px' }}>
          <svg width={32} height={32} viewBox="0 0 32 32"><path d="M6 17 L13 24 L26 8" fill="none" stroke={C.good} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - done} /></svg>
          <span style={{ fontSize: dense ? 25 : 30, fontWeight: 700, color: C.good }}>{data.result}</span>
        </div>
      )}
    </Stage>
  )
}
function StepRow({ i, n, step, k, dense, tight }: { i: number; n: number; step: D; k: number; dense: boolean; tight: boolean }) {
  const p = useAppear(i, n)
  return (
    <div style={{ ...rise(p), display: 'flex', alignItems: 'center', gap: 18, background: C.white, border: `2px solid ${C.line}`, borderRadius: 16, padding: tight ? '5px 16px' : dense ? '8px 18px' : '12px 20px' }}>
      <span style={{ flexShrink: 0, width: tight ? 28 : dense ? 32 : 40, height: tight ? 28 : dense ? 32 : 40, borderRadius: '50%', background: C.soft, color: C.accent, fontWeight: 800, fontSize: dense ? 17 : 21, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{k}</span>
      <span style={{ flex: '1 1 52%', fontFamily: SERIF, fontSize: tight ? 22 : dense ? 25 : 31, fontWeight: 600, lineHeight: 1.15 }}>{step.line}</span>
      {step.why && <span style={{ flex: '1 1 40%', fontSize: tight ? 16 : dense ? 17 : 20, lineHeight: 1.2, color: C.ink2 }}>{step.why}</span>}
    </div>
  )
}

/* ─── venn: overlapping ideas ─── */
export function Venn({ data, extra }: { data: D; extra?: boolean }) {
  const sets: D[] = data.sets
  const shared: string[] = data.shared ?? []
  const three = sets.length === 3
  const R = three ? 118 : 160
  const centers: [number, number][] = three ? [[564, 140], [474, 260], [654, 260]] : [[484, 214], [644, 214]]
  const labels: [number, number, 'start' | 'middle' | 'end'][] = three
    ? [[700, 84, 'start'], [340, 300, 'end'], [800, 300, 'start']]
    : [[484, 38, 'middle'], [644, 38, 'middle']]
  const onlyAt: [number, number][] = three ? [[564, 104], [424, 292], [704, 292]] : [[404, 214], [724, 214]]
  const centroid: [number, number] = three ? [564, 222] : [564, 214]
  const tint = [C.accent, C.good, C.warn]
  const grow = useAppearAll(sets.length, sets.length + 2)
  const items = useAppear(sets.length, sets.length + 2)
  const mid = useAppear(sets.length + 1, sets.length + 2)
  const stack = (list: string[], x: number, y: number, size: number, max: number, o: number, color: string) => {
    const rows = list.flatMap((t) => wrap(t, max, 3))
    return rows.map((l, i) => <text key={`${l}${i}`} x={x} y={y + (i - (rows.length - 1) / 2) * size * 1.25 + size * 0.35} textAnchor="middle" fontSize={size} fontWeight={600} fill={color} fontFamily={SANS} opacity={o}>{l}</text>)
  }
  return (
    <Stage title={data.title} extra={extra} center>
      <svg viewBox="0 0 1128 400" style={{ width: '100%', maxHeight: 400 }}>
        {sets.map((_, i) => <circle key={i} cx={centers[i]![0]} cy={centers[i]![1]} r={R * grow[i]!} fill={tint[i]} fillOpacity={0.16} stroke={tint[i]} strokeWidth={4} />)}
        {sets.map((s, i) => (
          <g key={i}>
            <text x={labels[i]![0]} y={labels[i]![1]} textAnchor={labels[i]![2]} fontSize={28} fontWeight={800} fill={tint[i]} fontFamily={SANS} opacity={grow[i]}>{s.name}</text>
            {stack(s.only, onlyAt[i]![0], onlyAt[i]![1], three ? 18 : 20, three ? 14 : 13, items, C.ink)}
          </g>
        ))}
        {shared.length > 0 && !three && <text x={centroid[0]} y={centroid[1] - 62} textAnchor="middle" fontSize={15} fontWeight={800} fill={C.ink3} fontFamily={SANS} opacity={mid} letterSpacing="0.12em">BOTH</text>}
        {shared.length > 0 && !three && stack(shared, centroid[0], centroid[1], 17, 13, mid, C.ink)}
        {shared.length > 0 && three && (
          <g opacity={mid}>
            <line x1={centroid[0]} y1={centroid[1]} x2={880} y2={170} stroke={C.ink3} strokeWidth={2} strokeDasharray="5 5" />
            <circle cx={centroid[0]} cy={centroid[1]} r={6} fill={C.ink} />
            <rect x={880} y={120} width={220} height={36 + shared.length * 28} rx={14} fill={C.white} stroke={C.line} strokeWidth={2} />
            <text x={896} y={144} fontSize={15} fontWeight={800} fill={C.ink3} fontFamily={SANS} letterSpacing="0.1em">IN ALL THREE</text>
            {shared.map((t, i) => <text key={i} x={896} y={172 + i * 28} fontSize={19} fontWeight={600} fill={C.ink} fontFamily={SANS}>{t}</text>)}
          </g>
        )}
      </svg>
    </Stage>
  )
}

/* ─── sketch: a whiteboard diagram that draws itself ─── */
const jitter = (seed: number, k: number) => {
  const x = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453
  return (x - Math.floor(x)) * 2 - 1
}
function rough(points: [number, number][], seed: number, amount = 3): string {
  return points.map(([x, y], i) => `${i ? 'L' : 'M'}${(x + jitter(seed, i * 2) * amount).toFixed(1)} ${(y + jitter(seed, i * 2 + 1) * amount).toFixed(1)}`).join(' ')
}
function outline(shape: string, cx: number, cy: number, w: number, h: number, seed: number): string {
  if (shape === 'circle') {
    const pts: [number, number][] = Array.from({ length: 29 }, (_, i) => [cx + Math.cos((i / 28) * Math.PI * 2 - 1.2) * w * 0.5, cy + Math.sin((i / 28) * Math.PI * 2 - 1.2) * h * 0.5])
    return rough(pts, seed, 2.2)
  }
  if (shape === 'cylinder') {
    const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2 + 10, y1 = cy + h / 2 - 10
    const top = Array.from({ length: 21 }, (_, i): [number, number] => [cx + Math.cos((i / 20) * Math.PI * 2) * w / 2, y0 + Math.sin((i / 20) * Math.PI * 2) * 11])
    return `${rough(top, seed, 1.6)} M${x0} ${y0} L${x0 + jitter(seed, 50) * 2} ${y1} Q${cx} ${y1 + 22} ${x1} ${y1} L${x1} ${y0}`
  }
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2
  return rough([[x0, y0], [cx, y0 - 1], [x1, y0], [x1, cy], [x1, y1], [cx, y1 + 1], [x0, y1], [x0, cy], [x0 + 1, y0 - 2]], seed, 3)
}
export function Sketch({ data, extra }: { data: D; extra?: boolean }) {
  const nodes: D[] = data.nodes
  const links: D[] = data.links
  const n = nodes.length
  const total = n + links.length + 1
  const perRow = n <= 3 ? n : Math.ceil(n / 2)
  const pos = nodes.map((_, i): [number, number] => {
    if (n <= 3) return [(1128 / (n + 1)) * (i + 1), 190]
    const row = i < perRow ? 0 : 1
    const col = row === 0 ? i : n - 1 - i
    const inRow = row === 0 ? perRow : n - perRow
    const span = 1128 / (perRow + 1)
    const x0 = row === 0 ? span : span + (span * (perRow - inRow)) / 2
    return [x0 + (col * span), row === 0 ? 100 : 290]
  })
  const BW = 164, BH = 80
  const prog = useAppearAll(n, total, 10)
  const lp = useAppearAll(links.length, total, 10, n)
  const ink = C.ink
  return (
    <Stage title={data.title} extra={extra}>
      <div style={{ flex: 1, minHeight: 0, background: C.white, border: `2px solid ${C.line}`, borderRadius: 20, overflow: 'hidden', position: 'relative' }}>
        <svg viewBox="0 0 1128 392" style={{ width: '100%', height: '100%' }}>
          <defs><marker id="sk-arrow" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M1 1 L10 6 L1 11" fill="none" stroke={C.accent} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" /></marker></defs>
          {links.map((ln, j) => {
            const [ax, ay] = pos[ln.from]!, [bx, by] = pos[ln.to]!
            const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 1
            const cut = (w: number, h: number) => Math.min(Math.abs(dx) > 1 ? (w / 2) / Math.abs(dx / d) : 1e9, Math.abs(dy) > 1 ? (h / 2) / Math.abs(dy / d) : 1e9) + 8
            const sx = ax + (dx / d) * cut(BW, BH), sy = ay + (dy / d) * cut(BW, BH)
            const ex = bx - (dx / d) * cut(BW, BH), ey = by - (dy / d) * cut(BW, BH)
            const bend = jitter(j + 3, 1) * 16
            const mx = (sx + ex) / 2 - (dy / d) * bend, my = (sy + ey) / 2 + (dx / d) * bend
            return (
              <g key={j}>
                <path d={`M${sx.toFixed(1)} ${sy.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`} fill="none" stroke={C.accent} strokeWidth={4} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - lp[j]!} markerEnd={lp[j]! > 0.97 ? 'url(#sk-arrow)' : undefined} />
                {ln.label && (
                  <g opacity={Math.max(0, lp[j]! * 2 - 1)} transform={Math.abs(by - ay) > Math.abs(bx - ax) * 1.5 ? `translate(${-(ln.label.length * 4.6 + 26)} 22)` : undefined}>
                    <rect x={mx - ln.label.length * 4.6 - 8} y={my - 34} width={ln.label.length * 9.2 + 16} height={26} rx={13} fill={C.white} stroke={C.line} strokeWidth={1.5} />
                    <text x={mx} y={my - 15} textAnchor="middle" fontSize={17} fontStyle="italic" fontWeight={600} fill={C.accent} fontFamily={SERIF}>{ln.label}</text>
                  </g>
                )}
              </g>
            )
          })}
          {nodes.map((nd, i) => {
            const [cx, cy] = pos[i]!
            return (
              <g key={i}>
                <path d={outline(nd.shape, cx, cy, BW, BH, i + 1)} fill="none" stroke={ink} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - Math.min(1, prog[i]! * 1.15)} />
                <text x={cx} y={cy + 8} textAnchor="middle" fontSize={26} fontWeight={700} fill={ink} fontFamily={SANS} opacity={Math.max(0, prog[i]! * 2 - 1)}>{nd.label}</text>
                {nd.note && wrap(nd.note, 24, 2).map((l, k) => <text key={k} x={cx} y={cy + BH / 2 + 28 + k * 21} textAnchor="middle" fontSize={17} fill={C.ink2} fontStyle="italic" fontFamily={SERIF} opacity={Math.max(0, prog[i]! * 2 - 1)}>{l}</text>)}
              </g>
            )
          })}
        </svg>
      </div>
    </Stage>
  )
}
