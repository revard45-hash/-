// Берёт звук с микрофона и отдаёт кусочками по 40 мс: 16 кГц, 16 бит
class Pcm extends AudioWorkletProcessor {
  constructor() { super(); this.step = sampleRate / 16000; this.pos = 0; this.sum = 0; this.n = 0; this.out = []; }
  process(inputs) {
    const ch = inputs[0][0];
    if (!ch) return true;
    for (const v of ch) {
      this.sum += v; this.n++; this.pos++;
      if (this.pos >= this.step) {
        this.pos -= this.step;
        this.out.push(Math.max(-1, Math.min(1, this.sum / this.n)) * 32767);
        this.sum = 0; this.n = 0;
        if (this.out.length === 640) {
          const b = Int16Array.from(this.out).buffer;
          this.port.postMessage(b, [b]);
          this.out = [];
        }
      }
    }
    return true;
  }
}
registerProcessor('pcm', Pcm);
