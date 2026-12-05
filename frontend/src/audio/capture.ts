import workletUrl from './worklets/capture.worklet.js?url&no-inline'

export interface Capture { setMuted(muted: boolean): void; getLevel(): number; stop(): void }

/** Throws a DOMException named NotAllowedError when the microphone is blocked. */
export async function startCapture(onFrame: (pcm: ArrayBuffer) => void): Promise<Capture> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  })
  const context = new AudioContext()
  await context.audioWorklet.addModule(workletUrl)
  const node = new AudioWorkletNode(context, 'lysify-capture')
  context.createMediaStreamSource(stream).connect(node)
  let muted = false
  let level = 0
  node.port.onmessage = (e: MessageEvent<{ pcm: ArrayBuffer; level: number }>) => {
    level = muted ? 0 : e.data.level
    if (!muted) onFrame(e.data.pcm)
  }
  return {
    setMuted(value) {
      muted = value
      stream.getAudioTracks().forEach((t) => (t.enabled = !value))
    },
    getLevel: () => level,
    stop() {
      stream.getTracks().forEach((t) => t.stop())
      node.disconnect()
      void context.close()
    },
  }
}
