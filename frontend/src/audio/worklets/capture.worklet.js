// Microphone -> 16 kHz mono PCM16, posted in 40 ms frames.
class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.ratio = sampleRate / 16000
    this.pos = 0
    this.sum = 0
    this.count = 0
    this.out = new Int16Array(640)
    this.i = 0
    this.energy = 0
  }
  process(inputs) {
    const input = inputs[0] && inputs[0][0]
    if (!input) return true
    for (let n = 0; n < input.length; n++) {
      this.sum += input[n]
      this.count++
      this.pos++
      if (this.pos >= this.ratio) {
        this.pos -= this.ratio
        const s = Math.max(-1, Math.min(1, this.sum / this.count))
        this.sum = 0
        this.count = 0
        this.energy += s * s
        this.out[this.i++] = s < 0 ? s * 0x8000 : s * 0x7fff
        if (this.i === this.out.length) {
          const level = Math.min(1, Math.sqrt(this.energy / this.i) * 4)
          this.port.postMessage({ pcm: this.out.buffer, level }, [this.out.buffer])
          this.out = new Int16Array(640)
          this.i = 0
          this.energy = 0
        }
      }
    }
    return true
  }
}
registerProcessor('lysifi-capture', CaptureProcessor)
