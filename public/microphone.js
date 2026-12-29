import { Detector } from "./vad.js";
class Recorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.port.onmessage = ({ data }) => {
      this.playing = data;
    };
    this.detector = new Detector(
      sampleRate,
      () => this.port.postMessage({ start: true }),
      (samples) => this.port.postMessage({ samples, rate: sampleRate }, [samples.buffer]),
    );
    this.frame = new Float32Array(Math.round(sampleRate * 0.02));
    this.cursor = 0;
  }
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (channel)
      for (const value of channel) {
        this.frame[this.cursor++] = value;
        if (this.cursor === this.frame.length) {
          this.cursor = 0;
          this.detector.push(this.frame, this.playing);
          this.frame = new Float32Array(this.frame.length);
        }
      }
    // Outputs are intentionally silent. Never monitor the mic through the speakers.
    return true;
  }
}
registerProcessor("koharu-conversation", Recorder);
