// Offline check of the playback worklet: length follows the speed, pitch does not change,
// and a speed change in the middle takes effect at once.  node scripts/playback-check.mjs
import { readFileSync } from 'node:fs'
let Processor
globalThis.AudioWorkletProcessor = class { constructor() { this.port = { postMessage() {}, onmessage: null } } }
globalThis.registerProcessor = (_name, cls) => (Processor = cls)
new Function(readFileSync(new URL('../src/audio/worklets/playback.worklet.js', import.meta.url), 'utf8'))()

const R = 24000
const tone = Float32Array.from({ length: R * 4 }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 220 * i) / R))
function play(rate, changeTo) {
  const p = new Processor()
  p.port.onmessage({ data: { rate } })
  for (let i = 0; i < tone.length; i += 1000) p.port.onmessage({ data: tone.slice(i, i + 1000) })
  const out = []
  let quiet = 0
  for (let n = 0; n < 4000 && quiet < 20; n++) {
    if (changeTo && out.length >= R && out.length < R + 128) p.port.onmessage({ data: { rate: changeTo } })
    const block = new Float32Array(128)
    p.process([], [[block]])
    quiet = block.every((v) => v === 0) ? quiet + 1 : 0
    for (const v of block) out.push(v)
  }
  while (out.length && out.at(-1) === 0) out.pop()
  let crossings = 0, jump = 0
  for (let i = 1; i < out.length; i++) {
    if (out[i - 1] < 0 && out[i] >= 0) crossings++
    jump = Math.max(jump, Math.abs(out[i] - out[i - 1]))
  }
  return { seconds: out.length / R, hz: crossings / (out.length / R), jump }
}
for (const [rate, change] of [[1], [0.75], [1.5], [2], [1, 2]]) {
  const r = play(rate, change)
  const expected = change ? 128 * Math.ceil(R / 128) / R + (4 - 1) / change : 4 / rate
  console.log(`${rate}x${change ? ` -> ${change}x after 1 s` : ''}: ${r.seconds.toFixed(2)} s (expected ~${expected.toFixed(2)}), pitch ${r.hz.toFixed(0)} Hz, biggest step ${r.jump.toFixed(3)}`)
}
