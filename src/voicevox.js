// VOICEVOX:雨晴はう. Look up the real style ID instead of guessing.
export const credit = "VOICEVOX:雨晴はう";
export const styles = {
  sweet: {
    speedScale: 1.01,
    pitchScale: 0.028,
    intonationScale: 1.13,
    pauseLengthScale: 0.91,
  },
  play: {
    speedScale: 1.075,
    pitchScale: 0.043,
    intonationScale: 1.25,
    pauseLengthScale: 0.82,
  },
  night: {
    speedScale: 0.93,
    pitchScale: 0.009,
    intonationScale: 0.97,
    pauseLengthScale: 1.05,
  },
};
export function createSynth(
  base = process.env.VOICEVOX_URL || "http://127.0.0.1:50021",
) {
  let speaker;
  const cached = new Map();
  async function call(path, init = {}, signal) {
    const res = await fetch(new URL(path, base), {
      ...init,
      signal: AbortSignal.any([
        AbortSignal.timeout(25000),
        ...(signal ? [signal] : []),
      ]),
    });
    if (!res.ok) throw Error("VOICEVOX");
    return res;
  }
  async function resolve(signal) {
    if (speaker !== undefined) return speaker;
    const speakers = await (await call("/speakers", {}, signal)).json();
    const hau = speakers.find((s) => s.name === "雨晴はう");
    const voice =
      hau?.styles.find((s) => s.name === "ノーマル") ||
      hau?.styles.find((s) => !s.type || s.type === "talk");
    if (!voice) throw Error("NO_HAU");
    speaker = voice.id;
    return speaker;
  }
  async function speak(text, mood = "sweet", signal, cache = false) {
    const key = mood + ":" + text;
    if (cache && cached.has(key)) return cached.get(key);
    const id = await resolve(signal);
    const qs = new URLSearchParams({ text, speaker: id });
    const query = await (
      await call("/audio_query?" + qs, { method: "POST" }, signal)
    ).json();
    Object.assign(query, styles[mood] || styles.sweet, {
      volumeScale: 0.94,
      prePhonemeLength: 0.055,
      postPhonemeLength: 0.11,
      outputSamplingRate: 48000,
      outputStereo: true,
    });
    const wav = await call(
      "/synthesis?speaker=" + id + "&enable_interrogative_upspeak=true",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(query),
      },
      signal,
    );
    const bytes = Buffer.from(await wav.arrayBuffer());
    if (bytes.toString("ascii", 0, 4) !== "RIFF") throw Error("WAV");
    if (cache && cached.size < 20) cached.set(key, bytes);
    return bytes;
  }
  return { resolve, speak };
}
