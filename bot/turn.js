// Only the most recent utterance may speak. A new voice interrupts stale work.
export class Turn {
  #pending;
  constructor(stopAudio) {
    this.stopAudio = stopAudio;
  }
  interrupt() {
    this.#pending?.abort();
    this.#pending = null;
    this.stopAudio();
  }
  async run(produce, play) {
    this.interrupt();
    const controller = new AbortController();
    this.#pending = controller;
    const { signal } = controller;
    try {
      const answer = await produce(signal);
      if (!signal.aborted && answer) await play(answer, signal);
    } catch (e) {
      if (!signal.aborted) throw e;
    } finally {
      if (this.#pending === controller) this.#pending = null;
    }
  }
}
