import katex from 'katex'
import 'katex/dist/katex.min.css'
import { useContext, useLayoutEffect, useRef, type ComponentType, type ReactNode } from 'react'
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { C, CAPTION_SPACE, rise, SANS, SceneContext, SERIF, Stage, useAppear, useIntro, type D } from './kit'
import { Cards, Code, Sketch, Statement, Steps, Table, Venn } from './blocks2'
import { Layers, Pipeline } from './systems'

/* The animated blocks. Each takes the fields the server filled in (see backend/app/recap.py) and draws
   them over the length of its scene, with the parts appearing in the order the voice reaches them.
   They use fixed colours so a recap looks the same in light and dark mode. */

/* ─── title ─── */
function Title({ data }: { data: D }) {
  const { part } = useContext(SceneContext)
  const a = useIntro(4), b = useIntro(16), c = useIntro(10)
  return (
    <div style={{ position: 'absolute', inset: 0, background: C.accent, fontFamily: SANS, color: C.white, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: `0 110px ${CAPTION_SPACE - 90}px`, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', right: -140, top: -140, width: 520, height: 520, borderRadius: '50%', background: 'rgba(255,255,255,0.08)', transform: `scale(${0.6 + 0.4 * a})` }} />
      <div style={{ position: 'absolute', right: 120, bottom: -190, width: 380, height: 380, borderRadius: '50%', background: 'rgba(255,255,255,0.07)', transform: `scale(${0.6 + 0.4 * b})` }} />
      <p style={{ ...rise(a), fontSize: 28, letterSpacing: '0.14em', textTransform: 'uppercase', fontWeight: 600, opacity: a * 0.8, margin: 0 }}>{part === undefined ? 'Recap' : 'Lesson'}</p>
      <h1 style={{ ...rise(c), fontFamily: SERIF, fontSize: 92, lineHeight: 1.05, fontWeight: 600, margin: '18px 0 0', maxWidth: 1000 }}>{data.title}</h1>
      <div style={{ height: 6, width: 220 * b, background: C.white, borderRadius: 3, margin: '34px 0 28px' }} />
      {data.subtitle && <p style={{ ...rise(b), fontSize: 34, lineHeight: 1.3, margin: 0, maxWidth: 900, opacity: b * 0.92 }}>{data.subtitle}</p>}
    </div>
  )
}

/* ─── bullets ─── */
function Bullets({ data, extra }: { data: D; extra?: boolean }) {
  const items: D[] = data.items
  const words = items.reduce((n, it) => n + String(it.head ?? '').length + String(it.text ?? '').length, 0)
  const dense = items.length >= 3 && words > 150            // keep a long list clear of the caption
  return (
    <Stage title={data.title} extra={extra} center={!data.title}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: dense ? 14 : 22 }}>
        {items.map((item, i) => <BulletRow key={i} i={i} n={items.length} item={item} dense={dense} />)}
      </div>
    </Stage>
  )
}
function BulletRow({ i, n, item, dense }: { i: number; n: number; item: D; dense?: boolean }) {
  const p = useAppear(i, n)
  return (
    <div style={{ ...rise(p), display: 'flex', alignItems: 'center', gap: 26, background: C.white, border: `2px solid ${C.line}`, borderRadius: 22, padding: dense ? '12px 26px' : '20px 30px' }}>
      <span style={{ flexShrink: 0, width: dense ? 44 : 54, height: dense ? 44 : 54, borderRadius: '50%', background: C.accent, color: C.white, fontSize: 28, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', transform: `scale(${0.6 + 0.4 * p})` }}>{i + 1}</span>
      <div>
        {item.head && <div style={{ fontSize: dense ? 28 : 34, fontWeight: 700, lineHeight: 1.15 }}>{item.head}</div>}
        {item.text && <div style={{ fontSize: dense ? 23 : item.head ? 28 : 34, color: item.head ? C.ink2 : C.ink, lineHeight: 1.3, marginTop: item.head ? 4 : 0 }}>{item.text}</div>}
      </div>
    </div>
  )
}

/* ─── definition ─── */
function Definition({ data, extra }: { data: D; extra?: boolean }) {
  const a = useAppear(0, 3), b = useAppear(1, 3), c = useAppear(2, 3)
  return (
    <Stage extra={extra} center>
      <div style={{ ...rise(a) }}>
        <div style={{ fontSize: 24, letterSpacing: '0.12em', textTransform: 'uppercase', color: C.accent, fontWeight: 700 }}>Key idea</div>
        <h1 style={{ fontFamily: SERIF, fontSize: 76, lineHeight: 1.08, margin: '8px 0 0', fontWeight: 600, display: 'inline-block', position: 'relative' }}>
          {data.term}
          <span style={{ position: 'absolute', left: 0, bottom: -8, height: 8, borderRadius: 4, background: C.accent, width: `${a * 100}%` }} />
        </h1>
      </div>
      <p style={{ ...rise(b), fontSize: 40, lineHeight: 1.35, margin: '44px 0 0', maxWidth: 1000 }}>{data.meaning}</p>
      {data.example && (
        <div style={{ ...rise(c), marginTop: 40, background: C.soft, borderLeft: `8px solid ${C.accent}`, borderRadius: 14, padding: '22px 30px', maxWidth: 1000 }}>
          <div style={{ fontSize: 22, fontWeight: 700, color: C.accent, marginBottom: 6 }}>For example</div>
          <div style={{ fontSize: 31, lineHeight: 1.35 }}>{data.example}</div>
        </div>
      )}
    </Stage>
  )
}

/* ─── flow ─── */
function Flow({ data, extra }: { data: D; extra?: boolean }) {
  const steps: D[] = data.steps
  const frame = useCurrentFrame()
  const { durationInFrames } = useVideoConfig()
  const span = (durationInFrames * 0.68 - 16) / steps.length
  const active = Math.min(steps.length - 1, Math.max(0, Math.floor((frame - 16) / span)))
  const wide = steps.length <= 4
  return (
    <Stage title={data.title} extra={extra} center>
      <div style={{ display: 'flex', alignItems: 'stretch', justifyContent: 'center', gap: 0 }}>
        {steps.map((s, i) => (
          <FlowStep key={i} i={i} n={steps.length} s={s} on={i === active} wide={wide} last={i === steps.length - 1} />
        ))}
      </div>
    </Stage>
  )
}
function FlowStep({ i, n, s, on, wide, last }: { i: number; n: number; s: D; on: boolean; wide: boolean; last: boolean }) {
  const p = useAppear(i, n)
  const arrow = useAppear(i + 0.55, n)
  return (
    <>
      <div style={{ ...rise(p), flex: 1, minWidth: 0, background: on ? C.accent : C.white, color: on ? C.white : C.ink, border: `3px solid ${on ? C.accent : C.line}`, borderRadius: 24, padding: wide ? '30px 26px' : '24px 16px', transition: 'none', boxShadow: on ? '0 14px 30px rgba(79,63,196,0.28)' : 'none' }}>
        <div style={{ width: 52, height: 52, borderRadius: '50%', background: on ? C.white : C.soft, color: C.accent, fontWeight: 700, fontSize: 28, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</div>
        <div style={{ fontSize: wide ? 36 : 30, fontWeight: 700, lineHeight: 1.15, marginTop: 20 }}>{s.label}</div>
        {s.detail && <div style={{ fontSize: wide ? 25 : 22, lineHeight: 1.3, marginTop: 12, color: on ? 'rgba(255,255,255,0.9)' : C.ink2 }}>{s.detail}</div>}
      </div>
      {!last && (
        <svg width={wide ? 56 : 40} height={60} viewBox="0 0 56 60" style={{ alignSelf: 'center', flexShrink: 0, opacity: arrow }}>
          <path d="M8 30 H44 M32 16 L46 30 L32 44" fill="none" stroke={C.accent} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </>
  )
}

/* ─── cycle ─── */
function Cycle({ data, extra }: { data: D; extra?: boolean }) {
  const steps: D[] = data.steps
  const n = steps.length
  const cx = 540, cy = 215, rx = 340, ry = 150
  const at = (i: number) => {
    const t = -Math.PI / 2 + (i * 2 * Math.PI) / n
    return { x: cx + rx * Math.cos(t), y: cy + ry * Math.sin(t) }
  }
  return (
    <Stage title={data.title} extra={extra}>
      <svg viewBox="0 0 1080 430" style={{ width: '100%', flex: 1 }}>
        {steps.map((_, i) => <CycleArc key={`a${i}`} i={i} n={n} from={at(i)} to={at((i + 1) % n)} cx={cx} cy={cy} />)}
        {steps.map((s, i) => <CycleNode key={i} i={i} n={n} s={s} pos={at(i)} />)}
        <text x={cx} y={cy + 12} textAnchor="middle" fontSize={34} fontWeight={700} fill={C.ink3} fontFamily={SANS}>repeats</text>
      </svg>
    </Stage>
  )
}
function CycleNode({ i, n, s, pos }: { i: number; n: number; s: D; pos: { x: number; y: number } }) {
  const p = useAppear(i, n)
  const w = Math.max(190, s.label.length * 17 + 50)
  return (
    <g style={{ opacity: p }} transform={`translate(${pos.x} ${pos.y}) scale(${0.7 + 0.3 * p})`}>
      <rect x={-w / 2} y={-34} width={w} height={68} rx={34} fill={C.white} stroke={C.accent} strokeWidth={4} />
      <text textAnchor="middle" y={11} fontSize={28} fontWeight={700} fill={C.ink} fontFamily={SANS}>{s.label}</text>
      <circle cx={-w / 2 + 2} cy={-30} r={20} fill={C.accent} />
      <text x={-w / 2 + 2} y={-22} textAnchor="middle" fontSize={22} fontWeight={700} fill={C.white} fontFamily={SANS}>{i + 1}</text>
    </g>
  )
}
function CycleArc({ i, n, from, to, cx, cy }: { i: number; n: number; from: { x: number; y: number }; to: { x: number; y: number }; cx: number; cy: number }) {
  const p = useAppear(i + 0.6, n)
  const mx = (from.x + to.x) / 2, my = (from.y + to.y) / 2
  const k = 1.18                                            // bend the line outwards, away from the centre
  const qx = cx + (mx - cx) * k, qy = cy + (my - cy) * k
  // stop short of the next box, and put an arrowhead pointing along the end of the curve
  const dx = to.x - qx, dy = to.y - qy, len = Math.hypot(dx, dy) || 1
  const ux = dx / len, uy = dy / len
  const tip = { x: to.x - ux * 62, y: to.y - uy * 46 }
  const d = `M ${from.x + (qx - from.x) * 0.12} ${from.y + (qy - from.y) * 0.12} Q ${qx} ${qy} ${tip.x} ${tip.y}`
  const head = `M ${tip.x - ux * 22 - uy * 13} ${tip.y - uy * 22 + ux * 13} L ${tip.x} ${tip.y} L ${tip.x - ux * 22 + uy * 13} ${tip.y - uy * 22 - ux * 13}`
  return (
    <g opacity={0.8}>
      <path d={d} fill="none" stroke={C.accent} strokeWidth={5} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - p} />
      <path d={head} fill="none" stroke={C.accent} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" opacity={p > 0.9 ? 1 : 0} />
    </g>
  )
}

/* ─── timeline ─── */
function Timeline({ data, extra }: { data: D; extra?: boolean }) {
  const events: D[] = data.events
  const line = useAppear(0, 1, 8)
  return (
    <Stage title={data.title} extra={extra} center>
      <div style={{ position: 'relative', height: 360 }}>
        <div style={{ position: 'absolute', left: 0, top: 178, height: 8, width: `${line * 100}%`, background: C.accent, borderRadius: 4 }} />
        {events.map((e, i) => <TimelineEvent key={i} i={i} n={events.length} e={e} />)}
      </div>
    </Stage>
  )
}
function TimelineEvent({ i, n, e }: { i: number; n: number; e: D }) {
  const p = useAppear(i, n)
  const left = n === 1 ? 50 : 8 + (84 * i) / (n - 1)
  const above = i % 2 === 0
  return (
    <div style={{ position: 'absolute', left: `${left}%`, top: 0, width: 0, height: 360, opacity: p }}>
      <div style={{ position: 'absolute', left: -17, top: 165, width: 34, height: 34, borderRadius: '50%', background: C.white, border: `8px solid ${C.accent}`, transform: `scale(${0.4 + 0.6 * p})` }} />
      <div style={{ position: 'absolute', left: -150, width: 300, textAlign: 'center', ...(above ? { bottom: 214 } : { top: 214 }), transform: `translateY(${(1 - p) * (above ? 16 : -16)}px)` }}>
        <div style={{ fontSize: 34, fontWeight: 700, color: C.accent }}>{e.when}</div>
        <div style={{ fontSize: 27, lineHeight: 1.25, marginTop: 6 }}>{e.label}</div>
      </div>
    </div>
  )
}

/* ─── compare ─── */
function Compare({ data, extra }: { data: D; extra?: boolean }) {
  const sides = [data.left, data.right]
  const rows = Math.max(data.left.points.length, data.right.points.length)
  return (
    <Stage title={data.title} extra={extra} center>
      <div style={{ display: 'flex', gap: 36, alignItems: 'stretch', position: 'relative' }}>
        {sides.map((s, k) => <CompareSide key={k} k={k} s={s} rows={rows} />)}
        <div style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', width: 70, height: 70, borderRadius: '50%', background: C.ink, color: C.white, fontSize: 28, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>vs</div>
      </div>
    </Stage>
  )
}
function CompareSide({ k, s, rows }: { k: number; s: D; rows: number }) {
  const head = useAppear(0, rows + 1)
  return (
    <div style={{ flex: 1, background: k === 0 ? C.soft : C.white, border: `3px solid ${k === 0 ? C.soft : C.accent}`, borderRadius: 26, padding: '28px 36px', ...rise(head) }}>
      <div style={{ fontSize: 40, fontWeight: 700, color: C.accent, marginBottom: 14 }}>{s.name}</div>
      {s.points.map((point: string, i: number) => <ComparePoint key={i} i={i + 1} n={rows + 1} text={point} lag={k * 0.4} />)}
    </div>
  )
}
function ComparePoint({ i, n, text, lag }: { i: number; n: number; text: string; lag: number }) {
  const p = useAppear(i + lag, n)
  return (
    <div style={{ ...rise(p), display: 'flex', gap: 16, alignItems: 'flex-start', fontSize: 30, lineHeight: 1.3, marginTop: 16 }}>
      <span style={{ flexShrink: 0, marginTop: 11, width: 14, height: 14, borderRadius: '50%', background: C.accent }} />{text}
    </div>
  )
}

/* ─── equation ─── */
function Equation({ data, extra }: { data: D; extra?: boolean }) {
  const steps: D[] = data.steps
  return (
    <Stage title={data.title} extra={extra} center>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        {steps.map((s, i) => <EquationLine key={i} i={i} n={steps.length} s={s} />)}
      </div>
    </Stage>
  )
}
/** LaTeX that KaTeX cannot read, shown as plain words and symbols instead of an error. */
function plainMath(latex: string): string {
  const arrows: Record<string, string> = { Rightarrow: '⇒', rightarrow: '→', uparrow: '↑', downarrow: '↓', leftarrow: '←', times: '×', cdot: '·', approx: '≈', neq: '≠', leq: '≤', geq: '≥' }
  return latex
    .replace(/\\(?:text|mathrm|mathbf|operatorname)\{([^}]*)\}/g, '$1')
    .replace(/\\([a-zA-Z]+)/g, (_, name: string) => arrows[name] ?? '')
    .replace(/[{}_^\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}
function EquationLine({ i, n, s }: { i: number; n: number; s: D }) {
  const p = useAppear(i, n)
  let html = ''
  try { html = katex.renderToString(s.latex, { displayMode: false, throwOnError: true }) } catch { html = '' }
  return (
    <div style={{ ...rise(p), background: C.white, border: `2px solid ${C.line}`, borderRadius: 20, padding: '16px 34px', display: 'flex', alignItems: 'center', gap: 34 }}>
      <span style={{ flexShrink: 0, color: C.accent, fontWeight: 700, fontSize: 30 }}>{i + 1}</span>
      {html
        ? <div style={{ fontSize: 44, flex: 1, minWidth: 0, overflow: 'hidden' }} dangerouslySetInnerHTML={{ __html: html }} />
        : <div style={{ fontSize: 34, flex: 1, minWidth: 0, lineHeight: 1.25 }}>{plainMath(String(s.latex))}</div>}
      {s.note && <div style={{ width: 340, fontSize: 24, lineHeight: 1.25, color: C.ink2 }}>{s.note}</div>}
    </div>
  )
}

/* ─── chart ─── */
function Chart({ data, extra }: { data: D; extra?: boolean }) {
  const pts: D[] = data.points
  const max = Math.max(...pts.map((p) => p.value), 1e-9), min = Math.min(0, ...pts.map((p) => p.value))
  const W = 1080, H = 400, pad = 60
  const x = (i: number) => pad + (i + 0.5) * ((W - pad * 2) / pts.length)
  const y = (v: number) => H - 70 - ((v - min) / (max - min || 1)) * (H - 130)
  const grow = useAppear(0, 1, 10)
  const line = pts.map((p, i) => `${i ? 'L' : 'M'} ${x(i)} ${y(p.value)}`).join(' ')
  return (
    <Stage title={data.title} extra={extra}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', flex: 1 }}>
        <line x1={pad} x2={W - pad} y1={y(0)} y2={y(0)} stroke={C.line} strokeWidth={3} />
        {data.kind === 'line' && <path d={line} fill="none" stroke={C.accent} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - grow} />}
        {pts.map((p, i) => <ChartPoint key={i} i={i} n={pts.length} p={p} x={x(i)} y0={y(0)} y1={y(p.value)} bar={data.kind !== 'line'} w={Math.min(110, ((W - pad * 2) / pts.length) * 0.6)} unit={data.unit} />)}
      </svg>
    </Stage>
  )
}
function ChartPoint({ i, n, p, x, y0, y1, bar, w, unit }: { i: number; n: number; p: D; x: number; y0: number; y1: number; bar: boolean; w: number; unit: string }) {
  const t = useAppear(i, n)
  const top = y0 + (y1 - y0) * t
  return (
    <g>
      {bar ? <rect x={x - w / 2} y={Math.min(top, y0)} width={w} height={Math.abs(top - y0)} rx={10} fill={C.accent} />
        : <circle cx={x} cy={y1} r={13 * t} fill={C.white} stroke={C.accent} strokeWidth={6} />}
      <text x={x} y={(bar ? top : y1) - 20} textAnchor="middle" fontSize={30} fontWeight={700} fill={C.ink} opacity={t} fontFamily={SANS}>{`${Math.round(p.value * t * 100) / 100}${unit ? ` ${unit}` : ''}`}</text>
      <text x={x} y={y0 + 44} textAnchor="middle" fontSize={25} fill={C.ink2} opacity={t} fontFamily={SANS}>{p.label}</text>
    </g>
  )
}

/* ─── hierarchy ─── */
function Hierarchy({ data, extra }: { data: D; extra?: boolean }) {
  const kids: D[] = data.children
  const W = 1080, H = 430
  const colW = W / kids.length
  const kx = (i: number) => colW * (i + 0.5)
  const total = 1 + kids.length + kids.reduce((a, k) => a + k.children.length, 0)
  let order = 0
  const rootP = useAppear(order++, total)
  const lines: ReactNode[] = []                      // drawn first, so no line runs over a box
  const boxes: ReactNode[] = [<Box key="root" x={W / 2} y={40} text={data.root} p={rootP} maxW={460} strong />]
  kids.forEach((k, i) => {
    const idx = order++
    lines.push(<BranchLine key={`k${i}`} i={idx} n={total} from={{ x: W / 2, y: 40 }} to={{ x: kx(i), y: 170 }} />)
    boxes.push(<BranchBox key={`kb${i}`} i={idx} n={total} x={kx(i)} y={170} text={k.label} maxW={colW - 24} />)
    k.children.forEach((leaf: string, j: number) => {
      const leafIdx = order++
      // leaves are stacked under their branch, each as wide as the column allows
      const above = { x: kx(i), y: 170 + j * 62 }, at = { x: kx(i), y: 262 + j * 62 }
      lines.push(<BranchLine key={`l${i}-${j}`} i={leafIdx} n={total} from={above} to={at} small />)
      boxes.push(<BranchBox key={`lb${i}-${j}`} i={leafIdx} n={total} x={at.x} y={at.y} text={leaf} maxW={colW - 24} small />)
    })
  })
  return (
    <Stage title={data.title} extra={extra}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', flex: 1 }}>{lines}{boxes}</svg>
    </Stage>
  )
}
/** A labelled box. The text shrinks, then wraps onto a second line, to fit the width it is given. */
function Box({ x, y, text, p, strong, small, maxW }: { x: number; y: number; text: string; p: number; strong?: boolean; small?: boolean; maxW: number }) {
  const base = small ? 23 : strong ? 32 : 27
  const fits = (size: number) => text.length * size * 0.56 + 40 <= maxW
  const size = fits(base) ? base : fits(base - 4) ? base - 4 : Math.max(16, base - 8)
  const words = text.split(' ')
  const wrap = !fits(size) && words.length > 1
  const lines = wrap ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [text]
  const w = Math.min(maxW, Math.max(small ? 110 : 190, Math.max(...lines.map((l) => l.length)) * size * 0.56 + 40))
  const h = (small ? 50 : 64) + (wrap ? size * 1.1 : 0)
  return (
    <g style={{ opacity: p }} transform={`translate(${x} ${y}) scale(${0.8 + 0.2 * p})`}>
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={16} fill={strong ? C.accent : small ? C.white : C.soft} stroke={strong ? C.accent : small ? C.line : C.accent} strokeWidth={3} />
      {lines.map((line, k) => (
        <text key={k} textAnchor="middle" y={size * 0.35 + (k - (lines.length - 1) / 2) * size * 1.1} fontSize={size} fontWeight={700} fill={strong ? C.white : C.ink} fontFamily={SANS}>{line}</text>
      ))}
    </g>
  )
}
function BranchLine({ i, n, from, to, small }: { i: number; n: number; from: { x: number; y: number }; to: { x: number; y: number }; small?: boolean }) {
  const p = useAppear(i, n)
  const top = from.y + (small ? 26 : 34), bottom = to.y - (small ? 26 : 32)
  return <path d={`M ${from.x} ${top} C ${from.x} ${(top + bottom) / 2}, ${to.x} ${(top + bottom) / 2}, ${to.x} ${bottom}`} fill="none" stroke={C.accent} strokeWidth={4} opacity={0.6} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - p} />
}
function BranchBox({ i, n, x, y, text, small, maxW }: { i: number; n: number; x: number; y: number; text: string; small?: boolean; maxW: number }) {
  return <Box x={x} y={y} text={text} p={useAppear(i, n)} small={small} maxW={maxW} />
}

/* ─── conceptmap ─── */
function ConceptMap({ data, extra }: { data: D; extra?: boolean }) {
  const nodes: D[] = data.nodes
  const n = nodes.length
  const cx = 540, cy = 215, rx = 370, ry = 150
  const mid = useAppear(0, n + 1)
  return (
    <Stage extra={extra}>
      <svg viewBox="0 0 1080 430" style={{ width: '100%', flex: 1 }}>
        {nodes.map((node, i) => <MapNode key={i} i={i + 1} n={n + 1} node={node} cx={cx} cy={cy} t={-Math.PI / 2 + (i * 2 * Math.PI) / n} rx={rx} ry={ry} />)}
        <g transform={`translate(${cx} ${cy}) scale(${0.6 + 0.4 * mid})`} style={{ opacity: mid }}>
          <ellipse rx={150} ry={74} fill={C.accent} />
          <text textAnchor="middle" y={11} fontSize={Math.max(26, 40 - data.center.length * 0.6)} fontWeight={700} fill={C.white} fontFamily={SANS}>{data.center}</text>
        </g>
      </svg>
    </Stage>
  )
}
function MapNode({ i, n, node, cx, cy, t, rx, ry }: { i: number; n: number; node: D; cx: number; cy: number; t: number; rx: number; ry: number }) {
  const p = useAppear(i, n)
  const x = cx + rx * Math.cos(t), y = cy + ry * Math.sin(t)
  const w = Math.max(190, node.label.length * 17 + 44)
  return (
    <g>
      <line x1={cx} y1={cy} x2={cx + (x - cx) * p} y2={cy + (y - cy) * p} stroke={C.accent} strokeWidth={4} opacity={0.5} />
      <g style={{ opacity: p }} transform={`translate(${x} ${y}) scale(${0.7 + 0.3 * p})`}>
        <rect x={-w / 2} y={-34} width={w} height={68} rx={20} fill={C.white} stroke={C.accent} strokeWidth={3} />
        <text textAnchor="middle" y={9} fontSize={27} fontWeight={700} fill={C.ink} fontFamily={SANS}>{node.label}</text>
        {node.note && <text textAnchor="middle" y={64} fontSize={21} fill={C.ink2} fontFamily={SANS}>{node.note}</text>}
      </g>
    </g>
  )
}

/* ─── beforeafter ─── */
function BeforeAfter({ data, extra }: { data: D; extra?: boolean }) {
  const a = useAppear(0, 3), arrow = useAppear(1, 3), b = useAppear(2, 3)
  const card = (side: D, tone: 'bad' | 'good', p: number) => (
    <div style={{ ...rise(p), flex: 1, background: tone === 'bad' ? C.warnSoft : C.goodSoft, border: `3px solid ${tone === 'bad' ? C.warn : C.good}`, borderRadius: 26, padding: '34px 38px' }}>
      <div style={{ fontSize: 36, fontWeight: 700, color: tone === 'bad' ? C.warn : C.good }}>{side.label}</div>
      <div style={{ fontSize: 32, lineHeight: 1.35, marginTop: 14 }}>{side.text}</div>
    </div>
  )
  return (
    <Stage title={data.title} extra={extra} center>
      <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
        {card(data.before, 'bad', a)}
        <svg width={80} height={70} viewBox="0 0 80 70" style={{ opacity: arrow, flexShrink: 0 }}><path d="M10 35 H62 M44 14 L64 35 L44 56" fill="none" stroke={C.ink} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" /></svg>
        {card(data.after, 'good', b)}
      </div>
    </Stage>
  )
}

/* ─── analogy ─── */
function Analogy({ data, extra }: { data: D; extra?: boolean }) {
  const pairs: D[] = data.pairs
  const h = useAppear(0, pairs.length + 1)
  return (
    <Stage title={data.title} extra={extra} center>
      <div style={{ ...rise(h), display: 'flex', justifyContent: 'space-between', fontSize: 28, fontWeight: 700, color: C.ink3, textTransform: 'uppercase', letterSpacing: '0.08em', padding: '0 20px 14px' }}>
        <span>{data.left_name || 'It is like'}</span><span>{data.right_name || 'In this topic'}</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {pairs.map((pair, i) => <AnalogyRow key={i} i={i + 1} n={pairs.length + 1} pair={pair} />)}
      </div>
    </Stage>
  )
}
function AnalogyRow({ i, n, pair }: { i: number; n: number; pair: D }) {
  const p = useAppear(i, n)
  const box = (text: string, on: boolean) => <div style={{ width: 380, background: on ? C.accent : C.white, color: on ? C.white : C.ink, border: `3px solid ${on ? C.accent : C.line}`, borderRadius: 20, padding: '20px 26px', fontSize: 32, fontWeight: 700, textAlign: 'center' }}>{text}</div>
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', opacity: p, transform: `translateX(${(1 - p) * -30}px)` }}>
      {box(pair.a, false)}
      <svg width={220} height={40} viewBox="0 0 220 40"><path d="M6 20 H190 M170 6 L194 20 L170 34" fill="none" stroke={C.accent} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - p} /></svg>
      {box(pair.b, true)}
    </div>
  )
}

/* ─── stat ─── */
function Stat({ data, extra }: { data: D; extra?: boolean }) {
  const frame = useCurrentFrame()
  const { durationInFrames } = useVideoConfig()
  const t = interpolate(frame, [10, Math.min(durationInFrames * 0.5, 70)], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) })
  const cap = useAppear(1, 2, 40)
  const value = data.value * t
  const shown = Number.isInteger(data.value) ? Math.round(value).toLocaleString() : value.toFixed(1)
  return (
    <Stage extra={extra} center>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontFamily: SERIF, fontSize: 220, lineHeight: 1, fontWeight: 600, color: C.accent }}>{data.prefix}{shown}<span style={{ fontSize: 110 }}>{data.suffix}</span></div>
        <div style={{ ...rise(cap), fontSize: 44, lineHeight: 1.3, maxWidth: 900, margin: '30px auto 0' }}>{data.caption}</div>
      </div>
    </Stage>
  )
}

/* ─── recall ─── */
function Recall({ data, extra }: { data: D; extra?: boolean }) {
  const frame = useCurrentFrame()
  const { durationInFrames } = useVideoConfig()
  const q = useAppear(0, 1, 6)
  // the voice asks, goes quiet for a few seconds (think_from to think_to, in seconds), then gives the answer
  const think0 = data.think_from != null ? 8 + data.think_from * 30 : durationInFrames * 0.3
  const think1 = data.think_to != null ? 8 + data.think_to * 30 : durationInFrames * 0.62
  const left = interpolate(frame, [think0, think1], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const ans = spring({ frame: frame - think1, fps: 30, config: { damping: 200 }, durationInFrames: 20 })
  const thinking = frame >= think0 && frame < think1
  return (
    <Stage extra={extra} center>
      <div style={{ ...rise(q), display: 'inline-flex', alignItems: 'center', gap: 14, background: C.accent, color: C.white, borderRadius: 999, padding: '8px 26px', fontSize: 28, fontWeight: 700, alignSelf: 'flex-start' }}>Pause and think</div>
      <h1 style={{ ...rise(q), fontFamily: SERIF, fontSize: 60, lineHeight: 1.2, fontWeight: 600, margin: '28px 0 0' }}>{data.question}</h1>
      <div style={{ marginTop: 40, minHeight: 200, display: 'flex', alignItems: 'center', gap: 34 }}>
        {thinking && (
          <svg width={110} height={110} viewBox="0 0 110 110" style={{ flexShrink: 0 }}>
            <circle cx={55} cy={55} r={46} fill="none" stroke={C.line} strokeWidth={10} />
            <circle cx={55} cy={55} r={46} fill="none" stroke={C.accent} strokeWidth={10} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - left} transform="rotate(-90 55 55)" />
          </svg>
        )}
        {frame >= think1 && (
          <div style={{ ...rise(ans), background: C.goodSoft, borderLeft: `10px solid ${C.good}`, borderRadius: 16, padding: '24px 34px', fontSize: 38, lineHeight: 1.3 }}>
            <div style={{ fontSize: 24, fontWeight: 700, color: C.good, marginBottom: 6 }}>Answer</div>{data.answer}
          </div>
        )}
      </div>
    </Stage>
  )
}

/* ─── takeaways ─── */
function Takeaways({ data, extra }: { data: D; extra?: boolean }) {
  const items: string[] = data.items
  return (
    <Stage title={data.title} extra={extra} center>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
        {items.map((t, i) => <TakeRow key={i} i={i} n={items.length} text={t} />)}
      </div>
    </Stage>
  )
}
function TakeRow({ i, n, text }: { i: number; n: number; text: string }) {
  const p = useAppear(i, n)
  return (
    <div style={{ ...rise(p), display: 'flex', alignItems: 'center', gap: 26, fontSize: 36, lineHeight: 1.3 }}>
      <svg width={58} height={58} viewBox="0 0 58 58" style={{ flexShrink: 0 }}>
        <circle cx={29} cy={29} r={27} fill={C.goodSoft} stroke={C.good} strokeWidth={3} />
        <path d="M16 30 L26 40 L43 19" fill="none" stroke={C.good} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - p} />
      </svg>
      {text}
    </div>
  )
}

/* ─── custom: a picture the model drew (cleaned on the server); its parts appear one by one ─── */
function Custom({ data, extra }: { data: D; extra?: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const frame = useCurrentFrame()
  const { durationInFrames } = useVideoConfig()
  useLayoutEffect(() => {
    const parts = box.current?.querySelectorAll<SVGGElement>('.step') ?? []
    const span = Math.max(1, (durationInFrames * 0.68 - 16) / Math.max(1, parts.length))
    parts.forEach((el, i) => {
      const p = interpolate(frame, [16 + i * span, 16 + i * span + 18], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) })
      el.style.opacity = String(p)
      el.style.transform = `translateY(${(1 - p) * 18}px)`
    })
  }, [frame, durationInFrames])
  return (
    <Stage title={data.title} extra={extra}>
      <div ref={box} style={{ flex: 1, minHeight: 0, display: 'flex' }} className="recap-svg" dangerouslySetInnerHTML={{ __html: data.svg }} />
    </Stage>
  )
}

/* ─── image: a real picture found online, slowly zoomed, with what to notice beside it ─── */
function Picture({ data, extra }: { data: D; extra?: boolean }) {
  const { documentId, index, part } = useContext(SceneContext)
  const frame = useCurrentFrame()
  const { durationInFrames } = useVideoConfig()
  const p = useIntro(4)
  const points: D[] = (data.points ?? []).slice(0, 3)
  const zoom = interpolate(frame, [0, durationInFrames], [1, 1.1], { extrapolateRight: 'clamp' })
  return (
    <Stage title={data.title} extra={extra}>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 34 }}>
        <div style={{ ...rise(p), flex: '1 1 58%', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ flex: 1, minHeight: 0, background: C.white, border: `2px solid ${C.line}`, borderRadius: 22, overflow: 'hidden', display: 'flex' }}>
            {documentId && documentId !== 'sample' && (
              <img src={`/api/documents/${encodeURIComponent(documentId)}/recap/image/${index}${part === undefined ? '' : `?part=${part}`}`} alt={data.title || data.query}
                style={{ width: '100%', height: '100%', objectFit: 'contain', transform: `scale(${zoom})`, transformOrigin: '50% 50%' }} />
            )}
          </div>
          {data.credit && <div style={{ fontSize: 15, color: C.ink3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Picture: {data.credit}</div>}
        </div>
        <div style={{ flex: '1 1 42%', minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 12 }}>
          {points.map((pt, i) => <PictureNote key={i} i={i} n={points.length} pt={pt} />)}
        </div>
      </div>
    </Stage>
  )
}
function PictureNote({ i, n, pt }: { i: number; n: number; pt: D }) {
  const p = useAppear(i, n)
  return (
    <div style={{ ...rise(p), display: 'flex', gap: 16, alignItems: 'flex-start', background: C.white, border: `2px solid ${C.line}`, borderRadius: 18, padding: '10px 18px' }}>
      <span style={{ flexShrink: 0, width: 38, height: 38, borderRadius: '50%', background: C.accent, color: C.white, fontSize: 21, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</span>
      <div>
        {pt.head && <div style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.15 }}>{pt.head}</div>}
        <div style={{ fontSize: 20, color: C.ink2, lineHeight: 1.25 }}>{pt.text}</div>
      </div>
    </div>
  )
}

const BLOCKS: Record<string, ComponentType<{ data: D; extra?: boolean }>> = {
  title: Title, bullets: Bullets, definition: Definition, flow: Flow, cycle: Cycle, timeline: Timeline, compare: Compare,
  equation: Equation, chart: Chart, hierarchy: Hierarchy, conceptmap: ConceptMap, beforeafter: BeforeAfter,
  analogy: Analogy, stat: Stat, recall: Recall, takeaways: Takeaways, custom: Custom, image: Picture, pipeline: Pipeline, layers: Layers,
  cards: Cards, statement: Statement, code: Code, table: Table, steps: Steps, venn: Venn, sketch: Sketch,
}
export const BLOCK_NAMES = Object.keys(BLOCKS)

export function Block({ block, data, extra }: { block: string; data: D; extra?: boolean }) {
  const View = BLOCKS[block] ?? Bullets
  return <View data={data} extra={extra} />
}
