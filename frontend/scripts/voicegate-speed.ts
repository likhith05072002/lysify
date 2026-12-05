import { readFileSync } from 'node:fs'
import { embed, fbank, loadModel, SPEAKER_MODEL, Vad, VAD_MODEL } from '../src/audio/voicegate.ts'
const publicDir = new URL('../public/', import.meta.url)
const readModel = async (p: string) => new Uint8Array(readFileSync(new URL(p, publicDir)))
const models = { vad: await loadModel(VAD_MODEL, readModel), speaker: await loadModel(SPEAKER_MODEL, readModel) }
const x = new Float32Array(32000).map(() => Math.random() * 0.1 - 0.05)
for (const sec of [1.5, 2]) {
  const a = x.subarray(0, sec * 16000)
  let t = performance.now(); for (let i = 0; i < 5; i++) fbank(a); const fb = (performance.now() - t) / 5
  t = performance.now(); for (let i = 0; i < 5; i++) await embed(models.speaker, a); const em = (performance.now() - t) / 5
  console.log(`${sec}s audio: fbank ${fb.toFixed(1)} ms, whole fingerprint ${em.toFixed(1)} ms`)
}
const vad = new Vad(models.vad)
let t = performance.now(); for (let i = 0; i < 100; i++) await vad.push(x.subarray(0, 640)); console.log(`VAD per 40 ms frame: ${((performance.now() - t) / 100).toFixed(2)} ms`)
