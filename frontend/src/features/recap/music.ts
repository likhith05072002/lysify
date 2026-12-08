/* Soft background music for the recap, made on the spot in the browser: a slow chord pad with a quiet,
   bell-like melody over it, through a little reverb. There is no audio file, so nothing is downloaded and there is
   no licence to worry about. It sits well under the voice, and starts and stops with the video. */

const CHORDS = [   // Cmaj7, Am7, Fmaj7, G: a calm, open sequence (MIDI note numbers)
  [48, 55, 59, 64],
  [45, 52, 55, 60],
  [41, 48, 52, 57],
  [43, 50, 55, 59],
]
const CHORD_S = 6.4          // seconds per chord
const STEP_S = 0.8           // seconds between melody notes
const PATTERN = [0, 2, 1, 3, 2, 1, 3, 2]
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12)

export interface Music {
  /** Create the sound engine. Call from a tap or click, because browsers only allow sound after one. */
  prime(): void
  start(): void
  stop(): void
  setVolume(volume: number): void
  dispose(): void
}

export function createMusic(initialVolume = 0.5): Music {
  let ctx: AudioContext | null = null
  let reverb: ConvolverNode | null = null
  let bus: GainNode | null = null
  let timer: number | null = null
  let volume = initialVolume
  let nextChord = 0, nextStep = 0, chordIndex = 0, step = 0
  let playing = false

  const level = () => 0.9 * volume * volume + 0.03

  function engine(): AudioContext | null {
    if (ctx) return ctx
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    ctx = new Ctor()
    // a short, soft room: noise that fades away, used as the reverb
    const length = Math.floor(ctx.sampleRate * 3)
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate)
    for (let c = 0; c < 2; c++) {
      const data = impulse.getChannelData(c)
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2.6
    }
    reverb = ctx.createConvolver()
    reverb.buffer = impulse
    const wet = ctx.createGain()
    wet.gain.value = 0.55
    reverb.connect(wet).connect(ctx.destination)
    return ctx
  }

  function pad(c: AudioContext, out: AudioNode, note: number, when: number, length: number) {
    const filter = c.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 1100
    const env = c.createGain()
    env.gain.setValueAtTime(0.0001, when)
    env.gain.linearRampToValueAtTime(0.03, when + 2)
    env.gain.setValueAtTime(0.03, when + length - 2.2)
    env.gain.linearRampToValueAtTime(0.0001, when + length + 0.8)
    filter.connect(env).connect(out)
    for (const [type, cents] of [['triangle', -6], ['sine', 5], ['triangle', 7]] as const) {
      const osc = c.createOscillator()
      osc.type = type
      osc.frequency.value = hz(note)
      osc.detune.value = cents
      osc.connect(filter)
      osc.start(when)
      osc.stop(when + length + 1)
    }
  }

  function bell(c: AudioContext, out: AudioNode, note: number, when: number) {
    const env = c.createGain()
    env.gain.setValueAtTime(0.0001, when)
    env.gain.exponentialRampToValueAtTime(0.05, when + 0.025)
    env.gain.exponentialRampToValueAtTime(0.0001, when + 2.4)
    const pan = c.createStereoPanner()
    pan.pan.value = Math.random() * 0.8 - 0.4
    env.connect(pan).connect(out)
    for (const [mult, gain] of [[1, 1], [2, 0.28]] as const) {
      const osc = c.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = hz(note) * mult
      const g = c.createGain()
      g.gain.value = gain
      osc.connect(g).connect(env)
      osc.start(when)
      osc.stop(when + 2.6)
    }
  }

  /** Plan the notes that fall in the next second or so. */
  function schedule() {
    if (!ctx || !bus || !playing) return
    const horizon = ctx.currentTime + 1.4
    while (nextChord < horizon) {
      for (const note of CHORDS[chordIndex % CHORDS.length]!) pad(ctx, bus, note, nextChord, CHORD_S)
      nextChord += CHORD_S
      chordIndex++
    }
    while (nextStep < horizon) {
      const chord = CHORDS[Math.max(0, Math.floor((nextStep - startedAt) / CHORD_S)) % CHORDS.length]!
      if (step % 8 !== 7) bell(ctx, bus, chord[PATTERN[step % PATTERN.length]!]! + 24, nextStep)
      nextStep += STEP_S
      step++
    }
  }
  let startedAt = 0

  return {
    prime() {
      const c = engine()
      if (c && c.state === 'suspended') void c.resume()
    },
    start() {
      const c = engine()
      if (!c || playing) return
      if (c.state === 'suspended') void c.resume()
      playing = true
      bus = c.createGain()
      bus.gain.value = 0.0001
      const dry = c.createGain()
      dry.gain.value = 0.7
      bus.connect(dry).connect(c.destination)
      bus.connect(reverb!)
      bus.gain.setTargetAtTime(level(), c.currentTime, 1.2)    // fades in
      startedAt = nextChord = nextStep = c.currentTime + 0.1
      chordIndex = step = 0
      schedule()
      timer = window.setInterval(schedule, 300)
    },
    stop() {
      if (!playing || !ctx || !bus) return
      playing = false
      if (timer !== null) window.clearInterval(timer)
      timer = null
      const old = bus
      bus = null
      old.gain.cancelScheduledValues(ctx.currentTime)
      old.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.35)  // fades out
      window.setTimeout(() => { try { old.disconnect() } catch { /* already gone */ } }, 3000)
    },
    setVolume(v) {
      volume = v
      if (ctx && bus) bus.gain.setTargetAtTime(level(), ctx.currentTime, 0.2)
    },
    dispose() {
      this.stop()
      const old = ctx
      ctx = reverb = bus = null
      window.setTimeout(() => { void old?.close() }, 3200)
    },
  }
}
