/// <reference lib="webworker" />
// The voice model in its own thread: a fingerprint takes ~0.2 s, and the speech detector on the
// page must never wait for it.
import { embed, loadModel, SPEAKER_MODEL } from './voicegate'

const ready = loadModel(SPEAKER_MODEL)
self.onmessage = async (e: MessageEvent<{ id: number; audio: Float32Array }>) => {
  try {
    const v = await embed(await ready, e.data.audio)
    self.postMessage({ id: e.data.id, v }, [v.buffer])
  } catch (err) {
    self.postMessage({ id: e.data.id, error: String(err) })
  }
}
