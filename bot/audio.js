import { clipName } from "../public/lines.js";
import { MPEGDecoder } from "mpg123-decoder";
import { readFile } from "node:fs/promises";
import OpusScript from "opusscript";
import { Readable } from "node:stream";
import { createAudioResource, StreamType } from "@discordjs/voice";

export function wav16(pcm) {
  const h = Buffer.alloc(44);
  h.write("RIFF");
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(16000, 24);
  h.writeUInt32LE(32000, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
export function fromWav(wav) {
  if (wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE")
    throw Error("WAV");
  let valid = false;
  for (let p = 12; p + 8 <= wav.length;) {
    const type = wav.toString("ascii", p, p + 4),
      size = wav.readUInt32LE(p + 4);
    p += 8;
    if (p + size > wav.length) break;
    if (type === "fmt " && size >= 16)
      valid =
        wav.readUInt16LE(p) === 1 &&
        wav.readUInt16LE(p + 2) === 2 &&
        wav.readUInt32LE(p + 4) === 48000 &&
        wav.readUInt16LE(p + 14) === 16;
    if (type === "data" && valid && size > 0) return wav.subarray(p, p + size);
    p += size + (size % 2);
  }
  throw Error("WAV");
}
const cache = new Map();
export async function clip(n, language = "ja") {
  const filename = clipName(n, language);
  if (cache.has(filename)) return cache.get(filename);
  if (!Number.isInteger(n) || n < 1 || n > 5) throw Error("CLIP");
  const decoder = new MPEGDecoder();
  await decoder.ready;
  try {
    const data = decoder.decode(
      await readFile(new URL("../public/" + filename, import.meta.url)),
    );
    if (data.sampleRate !== 48000 || data.errors.length || !data.samplesDecoded)
      throw Error("MP3");
    const pcm = Buffer.alloc(data.samplesDecoded * 4);
    data.channelData[0].forEach((v, i) => {
      const s = Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
      pcm.writeInt16LE(s, i * 4);
      pcm.writeInt16LE(s, i * 4 + 2);
    });
    cache.set(filename, pcm);
    return pcm;
  } finally {
    decoder.free();
  }
}
// Encode one 20 ms packet at a time. No external FFmpeg process.
export function* opusFrames(pcm) {
  const enc = new OpusScript(48000, 2, OpusScript.Application.AUDIO);
  try {
    enc.setBitrate(80000);
    for (let i = 0; i < pcm.length; i += 3840) {
      const block = Buffer.alloc(3840);
      pcm.copy(block, 0, i, i + 3840);
      yield enc.encode(block, 960);
    }
  } finally {
    enc.delete();
  }
}
export function resource(pcm) {
  return createAudioResource(
    Readable.from(opusFrames(pcm), { objectMode: true, highWaterMark: 3 }),
    { inputType: StreamType.Opus, silencePaddingFrames: 3 },
  );
}
// One subscription per call. A gap in network packets and quiet decoded
// frames both finish an utterance. Keep the decoder alive for the next one.
export function capture(stream, onVoice, onEnd, onError, waitMs = 780) {
  const dec = new OpusScript(16000, 1, OpusScript.Application.VOIP);
  let bytes = 0,
    voiced = 0,
    reported = false,
    finished = false,
    quiet = 0,
    timer;
  const pieces = [];
  const flush = () => {
    clearTimeout(timer);
    const wav = reported ? wav16(Buffer.concat(pieces)) : null;
    pieces.length = 0;
    bytes = voiced = quiet = 0;
    reported = false;
    if (wav && !finished) onEnd(wav);
  };
  const finish = (err) => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    dec.delete();
    pieces.length = 0;
    if (err) onError(err);
  };
  stream.on("data", (packet) => {
    if (finished) return;
    try {
      if (packet.length > 3800) throw Error("OPUS");
      const frame = dec.decode(packet);
      let power = 0;
      for (let i = 0; i < frame.length; i += 2) power += frame.readInt16LE(i) ** 2;
      pieces.push(frame);
      bytes += frame.length;
      if (power > (frame.length / 2) * 150 ** 2) {
        voiced += frame.length;
        quiet = 0;
        clearTimeout(timer);
        timer = setTimeout(flush, waitMs);
        if (!reported && voiced >= 5120) {
          reported = true;
          onVoice();
        }
      } else {
        quiet += frame.length;
        if (!reported) voiced = Math.max(0, voiced - frame.length);
      }
      if (!reported) {
        while (bytes > 12800 && pieces.length > 1) bytes -= pieces.shift().length;
      }
      if ((reported && quiet >= waitMs * 32) || bytes >= 32000 * 20) flush();
    } catch (e) {
      finish(e);
      stream.destroy();
    }
  });
  stream
    .once("error", finish)
    .once("end", () => {
      if (!finished) flush();
      finish();
    })
    .once("close", () => finish());
}
