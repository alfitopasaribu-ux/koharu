// About 20 ms per block. Keep a short lead-in so a quiet first syllable survives.
export class Detector {
  constructor(sampleRate, start, end) {
    this.rate = sampleRate;
    this.start = start;
    this.end = end;
    this.floor = 0.002;
    this.reset();
  }
  reset() {
    this.active = false;
    this.blocks = [];
    this.length = 0;
    this.above = 0;
    this.quiet = 0;
  }
  push(data, playing = false) {
    let sum = 0;
    for (const n of data) sum += n * n;
    const rms = Math.sqrt(sum / data.length);
    const gate = Math.max(playing ? 0.029 : 0.009, this.floor * (playing ? 5 : 3));
    const voiced = rms > gate;
    this.blocks.push(data);
    this.length += data.length;
    if (!this.active) {
      if (!voiced) this.floor = Math.min(0.014, this.floor * 0.97 + rms * 0.03);
      this.above = voiced
        ? this.above + data.length
        : Math.max(0, this.above - 2 * data.length);
      while (this.length > this.rate * 0.4 && this.blocks.length > 1)
        this.length -= this.blocks.shift().length;
      if (this.above < this.rate * (playing ? 0.18 : 0.12)) return;
      this.active = true;
      this.start();
    }
    this.quiet = voiced ? 0 : this.quiet + data.length;
    if (this.quiet >= this.rate * 0.78 || this.length >= this.rate * 20) {
      const out = new Float32Array(Math.min(this.length, this.rate * 20));
      let pos = 0;
      for (const b of this.blocks) {
        out.set(b.subarray(0, out.length - pos), pos);
        pos += b.length;
      }
      this.reset();
      this.end(out);
    }
  }
}
export function encodeWav(samples, rate) {
  const step = rate / 16000;
  const size = Math.floor(samples.length / step);
  const bytes = new Uint8Array(size * 2 + 44);
  const view = new DataView(bytes.buffer);
  const label = (offset, str) => {
    for (const c of str) bytes[offset++] = c.charCodeAt(0);
  };
  const set = (p, v) => view.setUint32(p, v, true);
  label(0, "RIFF");
  set(4, size * 2 + 36);
  label(8, "WAVEfmt ");
  set(16, 16);
  set(20, 65537);
  set(24, 16000);
  set(28, 32000);
  set(32, 0x100002);
  label(36, "data");
  set(40, size * 2);
  for (let i = 0; i < size; i++) {
    const from = Math.floor(i * step),
      to = Math.max(from + 1, Math.floor((i + 1) * step));
    let value = 0;
    for (let j = from; j < to; j++) value += samples[j];
    view.setInt16(
      44 + i * 2,
      Math.round(32767 * Math.max(-1, Math.min(1, value / (to - from)))),
      true,
    );
  }
  return bytes;
}
