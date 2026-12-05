import workletUrl from './worklets/playback.worklet.js?url&no-inline'

export interface Playback {
  push(pcm: ArrayBuffer): void
  clear(): void
  /** How fast the tutor talks (pitch unchanged); applies to audio already playing. */
  setRate(rate: number): void
  /** Turn the tutor down while the student makes a sound, and back up after. */
  duck(on: boolean): void
  pause(): void
  resume(): void
  getLevel(): number
  close(): void
}

/** Plays 24 kHz mono PCM16 as it arrives. */
export async function createPlayback(): Promise<Playback> {
  const context = new AudioContext({ sampleRate: 24000 })
  await context.audioWorklet.addModule(workletUrl)
  const node = new AudioWorkletNode(context, 'lysifi-playback', { outputChannelCount: [1] })
  const volume = context.createGain()
  node.connect(volume).connect(context.destination)
  let level = 0
  node.port.onmessage = (e: MessageEvent<number>) => (level = e.data)
  return {
    push(pcm) {
      const ints = new Int16Array(pcm)
      const floats = new Float32Array(ints.length)
      for (let i = 0; i < ints.length; i++) floats[i] = ints[i]! / 0x8000
      node.port.postMessage(floats, [floats.buffer])
    },
    clear: () => node.port.postMessage('clear'),
    setRate: (rate) => node.port.postMessage({ rate }),
    duck: (on) => volume.gain.setTargetAtTime(on ? 0.3 : 1, context.currentTime, on ? 0.03 : 0.15),
    pause: () => void context.suspend(),
    resume: () => void context.resume(),
    getLevel: () => level,
    close: () => void context.close(),
  }
}
