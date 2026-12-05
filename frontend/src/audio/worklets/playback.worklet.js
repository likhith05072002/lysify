// Plays 24 kHz audio as it arrives, at a speed that can change at any moment without changing
// the pitch (WSOLA: overlap short pieces, each chosen to line up with the one before it).
// Messages: Float32Array (audio), 'clear' (drop everything at once), { rate } (0.5 to 2).
const HOP = 360 // 15 ms: one output step
const SEARCH = 240 // 10 ms either way to find the piece that lines up
const KEEP = 24000 // played samples kept before the buffer is trimmed

class PlaybackProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.rate = 1
    this.ticks = 0
    this.fade = Float32Array.from({ length: HOP }, (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * i) / HOP))
    this.reset()
    this.port.onmessage = (e) => {
      if (e.data === 'clear') this.reset()
      else if (e.data.rate) this.rate = Math.max(0.5, Math.min(2, e.data.rate))
      else this.append(e.data)
    }
  }
  reset() {
    this.buf = new Float32Array(48000)
    this.len = 0
    this.next = 0 // where the last piece would naturally carry on
    this.pos = 0 // where the speed says the next piece should come from
    this.out = new Float32Array(HOP)
    this.outLen = 0
    this.outAt = 0
  }
  append(chunk) {
    if (this.len + chunk.length > this.buf.length) {
      const bigger = new Float32Array(Math.max(this.buf.length * 2, this.len + chunk.length))
      bigger.set(this.buf.subarray(0, this.len))
      this.buf = bigger
    }
    this.buf.set(chunk, this.len)
    this.len += chunk.length
  }
  /** Make the next step of output; false when there is nothing left to play. */
  step() {
    const { buf, len, next } = this
    if (next >= len) return false
    const nominal = Math.round(this.pos)
    if (Math.max(next, nominal + SEARCH) + HOP > len) {
      // The end of what has arrived: play it out as it is.
      const n = Math.min(HOP, len - next)
      this.out.set(buf.subarray(next, next + n))
      this.outLen = n
      this.next = next + n
      this.pos = this.next
    } else {
      let start = next
      if (Math.abs(next - nominal) > SEARCH) {
        let best = -Infinity
        for (let s = Math.max(0, nominal - SEARCH); s <= nominal + SEARCH; s++) {
          let dot = 0
          let energy = 1e-9
          for (let i = 0; i < HOP; i += 2) {
            dot += buf[s + i] * buf[next + i]
            energy += buf[s + i] * buf[s + i]
          }
          const score = dot / Math.sqrt(energy)
          if (score > best) {
            best = score
            start = s
          }
        }
      }
      for (let i = 0; i < HOP; i++) this.out[i] = buf[next + i] * (1 - this.fade[i]) + buf[start + i] * this.fade[i]
      this.outLen = HOP
      this.next = start + HOP
      this.pos += HOP * this.rate
    }
    this.outAt = 0
    const spent = Math.floor(Math.min(this.next, this.pos - SEARCH))
    if (spent > KEEP) {
      this.buf.copyWithin(0, spent, this.len)
      this.len -= spent
      this.next -= spent
      this.pos -= spent
    }
    return true
  }
  process(_inputs, outputs) {
    const out = outputs[0][0]
    let energy = 0
    for (let i = 0; i < out.length; i++) {
      const s = this.outAt < this.outLen || this.step() ? this.out[this.outAt++] : 0
      out[i] = s
      energy += s * s
    }
    if (++this.ticks % 8 === 0) this.port.postMessage(Math.min(1, Math.sqrt(energy / out.length) * 4))
    return true
  }
}
registerProcessor('lysify-playback', PlaybackProcessor)
