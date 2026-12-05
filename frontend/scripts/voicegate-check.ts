/**
 * Offline check of src/audio/voicegate.ts with the real models.
 *   node --experimental-transform-types scripts/voicegate-check.ts <clips dir>
 * Clips are raw float32 16 kHz files plus meta.json (see the test bench).
 */
import { readFileSync } from 'node:fs'
import { cosine, embed, fbank, loadModel, SPEAKER_MODEL, Vad, VAD_MODEL } from '../src/audio/voicegate.ts'

const dir = process.argv[2]!
const read = (name: string) => new Float32Array(readFileSync(`${dir}/${name}.f32`).buffer.slice(0))
const meta = JSON.parse(readFileSync(`${dir}/meta.json`, 'utf8')) as { speech: string[]; noise: string[] }
const publicDir = new URL('../public/', import.meta.url)
const readModel = async (p: string) => new Uint8Array(readFileSync(new URL(p, publicDir)))
const models = { vad: await loadModel(VAD_MODEL, readModel), speaker: await loadModel(SPEAKER_MODEL, readModel) }

// 1. Features match Kaldi (torchaudio) exactly enough
const ref = read('ref_fbank')
const mine = fbank(read('sp_am_michael_0')).data
let worst = 0
for (let i = 0; i < ref.length; i++) worst = Math.max(worst, Math.abs(ref[i]! - mine[i]!))
console.log(`fbank: ${mine.length / 80} frames vs ${ref.length / 80}, max difference ${worst.toFixed(4)}`)

// 2. Speech detector: share of 40 ms frames called speech
async function speechShare(x: Float32Array) {
  const vad = new Vad(models.vad)
  let yes = 0, n = 0
  for (let i = 0; i + 640 <= x.length; i += 640, n++) if ((await vad.push(x.subarray(i, i + 640))) >= 0.5) yes++
  return yes / n
}
const sp = await Promise.all(meta.speech.slice(0, 16).map((s) => speechShare(read(s))))
console.log(`VAD speech clips: ${sp.map((v) => v.toFixed(2)).join(' ')}`)
for (const s of meta.noise) console.log(`VAD ${s}: speech share ${(await speechShare(read(s))).toFixed(3)}`)

// 3. Voice fingerprint: same voice vs other voices, on 1 s and 2 s pieces
const voices = [...new Set(meta.speech.map((s) => s.split('_').slice(1, 3).join('_')))]
for (const len of [1.0, 1.5, 2.0]) {
  const emb: Record<string, Float32Array[]> = {}
  for (const v of voices) {
    emb[v] = []
    for (const s of meta.speech.filter((n) => n.includes(v))) {
      const x = read(s)
      const start = Math.floor(Math.max(0, x.length - len * 16000) / 2)
      emb[v]!.push(await embed(models.speaker, x.subarray(start, start + len * 16000)))
    }
  }
  // profile = mean of first 3 clips, tested on the remaining 5
  const same: number[] = [], other: number[] = []
  for (const v of voices) {
    const profile = emb[v]!.slice(0, 3).reduce((a, b) => a.map((n, i) => n + b[i]!)) as Float32Array
    const norm = Math.hypot(...profile)
    const p = profile.map((n) => n / norm)
    for (const w of voices) for (const e of emb[w]!.slice(3)) (w === v ? same : other).push(cosine(p, e))
  }
  const q = (a: number[], f: number) => [...a].sort((x, y) => x - y)[Math.floor(f * (a.length - 1))]!.toFixed(2)
  console.log(`speaker ${len}s: same voice min ${q(same, 0)} p10 ${q(same, 0.1)} median ${q(same, 0.5)} | other voices median ${q(other, 0.5)} p90 ${q(other, 0.9)} max ${q(other, 1)}`)
  for (const t of [0.3, 0.35, 0.4, 0.45, 0.5]) {
    console.log(`   threshold ${t}: student accepted ${(same.filter((s) => s >= t).length / same.length * 100).toFixed(0)}%, others let through ${(other.filter((s) => s >= t).length / other.length * 100).toFixed(1)}%`)
  }
}
