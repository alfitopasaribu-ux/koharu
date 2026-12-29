import { createSynth, credit } from "../src/voicevox.js";
import { clip, fromWav } from "./audio.js";
import { spoken } from "../src/groq.js";

// Convert signed 16-bit mono samples into the Discord encoder's stereo PCM.
// Ramp the edges to avoid clicks at the beginning and end of an utterance.
export function stereo(samples, rate) {
  if (!samples.length || samples.length > rate * 60) throw Error("PCM");
  const size = Math.floor((samples.length * 48000) / rate);
  const output = Buffer.alloc(size * 4);
  for (let j = 0; j < size; j++) {
    const x = (j * rate) / 48000,
      k = Math.floor(x);
    const v = samples[k] + ((samples[k + 1] ?? samples[k]) - samples[k]) * (x - k);
    const value = Math.round(v * Math.min(1, j / 240, (size - 1 - j) / 240));
    output.writeInt16LE(value, j * 4);
    output.writeInt16LE(value, j * 4 + 2);
  }
  return output;
}
let pending;
export async function offlineVoice(answer, mood, signal) {
  pending ??= import("@echogarden/espeak-ng-emscripten").then(async (m) => {
    const engine = await m.default();
    return new engine.eSpeakNGWorker();
  });
  const w = await pending;
  signal?.throwIfAborted();
  const jp = answer.language === "ja";
  const text = (jp ? answer.kana || answer.ja : answer.id)
    .replace(/[<>\[\]{}*`#_]/gu, " ")
    .replace(/https?:\/\/\S+/gi, "")
    .trim();
  if (!text || w.set_voice((jp ? "ja" : "id") + "+f3") !== 0) throw Error("SPEECH");
  const [speed, pitch, range] = {
    sweet: [158, 60, 53],
    play: [170, 65, 62],
    night: [143, 54, 40],
  }[mood] || [158, 60, 53];
  w.rate = speed;
  w.pitch = pitch;
  w.range = range;
  w.volume = 85;
  const chunks = [];
  w.synthesize(text, (samples) => {
    if (samples.length)
      chunks.push(Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength));
    return false;
  });
  const data = Buffer.concat(chunks);
  return stereo(
    new Int16Array(data.buffer, data.byteOffset, data.length / 2),
    w.samplerate,
  );
}
const escapeXml = (s) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

export async function azureVoice(answer, mood, signal, env) {
  const region = env.AZURE_SPEECH_REGION;
  if (!/^[a-z0-9]{2,40}$/.test(region || "") || !env.AZURE_SPEECH_KEY)
    throw Error("CONFIG");
  const jp = answer.language === "ja",
    lang = jp ? "ja-JP" : "id-ID";
  const name = jp ? "ja-JP-NanamiNeural" : "id-ID-GadisNeural";
  const [pitch, rate] =
    mood === "play"
      ? ["+12%", "+4%"]
      : mood === "night"
        ? ["+3%", "-9%"]
        : ["+8%", "-2%"];
  const response = await fetch(
    "https://" + region + ".tts.speech.microsoft.com/cognitiveservices/v1",
    {
      method: "POST",
      redirect: "error",
      headers: {
        "Ocp-Apim-Subscription-Key": env.AZURE_SPEECH_KEY,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "raw-48khz-16bit-mono-pcm",
        "User-Agent": "KoharuVoice",
      },
      body: `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${lang}"><voice name="${name}"><prosody pitch="${pitch}" rate="${rate}">${escapeXml(spoken(answer))}</prosody></voice></speak>`,
      signal: AbortSignal.any([AbortSignal.timeout(7500), ...(signal ? [signal] : [])]),
    },
  );
  if (!response.ok) throw Error("SPEECH");
  return stereo(new Int16Array(await response.arrayBuffer()), 48000);
}

export function createVoices(env = process.env, vv = createSynth(env.VOICEVOX_URL)) {
  const cloud = Boolean(env.AZURE_SPEECH_KEY && env.AZURE_SPEECH_REGION);
  return {
    cloud,
    async render(answer, mood, signal) {
      signal?.throwIfAborted();
      if (answer.clip)
        return {
          pcm: await clip(answer.clip, answer.language),
          source: "Rekaman Koharu",
        };
      if (answer.language === "ja" && env.VOICEVOX_ENABLED !== "false") {
        try {
          return {
            pcm: fromWav(await vv.speak(answer.ja, mood, signal)),
            source: credit,
          };
        } catch {
          signal?.throwIfAborted();
        }
      }
      if (cloud) {
        try {
          return {
            pcm: await azureVoice(answer, mood, signal, env),
            source: "Azure Speech",
          };
        } catch {
          signal?.throwIfAborted();
        }
      }
      return { pcm: await offlineVoice(answer, mood, signal), source: "eSpeak NG lokal" };
    },
    async warm() {
      await offlineVoice({ language: "id", id: "Hai." }, "sweet");
      if (env.VOICEVOX_ENABLED !== "false")
        await vv.speak("こんにちは。", "sweet", undefined, true).catch(() => {});
    },
  };
}
