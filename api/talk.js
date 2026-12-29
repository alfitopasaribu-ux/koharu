import { timingSafeEqual } from "node:crypto";
import { reply, recognize, remembered } from "../src/groq.js";
import { createSynth } from "../src/voicevox.js";
import { makeMemory } from "../src/memory.js";

const synth = createSynth();
const valid = (a, b) => {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return y.length >= 16 && x.length === y.length && timingSafeEqual(x, y);
};
let bucket = [];
const local = (req) => Boolean(req.koharuLocal) && !process.env.VERCEL;
export default async function handler(req, res) {
  const send = (status, data) => {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(data));
  };
  res.setHeader("Cache-Control", "no-store");
  const privateLocal = local(req);
  const configured = Boolean(
    process.env.GROQ_API_KEY && (privateLocal || process.env.KOHARU_ACCESS?.length >= 16),
  );
  const unlocked =
    privateLocal ||
    valid(
      req.headers.authorization?.replace(/^Bearer /, "") || "",
      process.env.KOHARU_ACCESS || "",
    );
  if (req.method === "GET")
    return send(200, {
      configured,
      live: configured && unlocked,
      local: privateLocal,
      storage: unlocked && Boolean(process.env.DATABASE_URL),
    });
  if (req.method !== "POST") return send(405, { error: "METHOD" });
  if (!unlocked) return send(401, { error: "LOCKED" });
  if (!req.headers["content-type"]?.startsWith("application/json"))
    return send(415, { error: "JSON" });
  const now = Date.now();
  bucket = bucket.filter((t) => t > now - 60000);
  if (bucket.length >= 45) return send(429, { error: "RATE" });
  bucket.push(now);
  try {
    const input = req.body || {};
    const mood = ["play", "sweet", "night"].includes(input.mood) ? input.mood : "auto";
    if (input.action === "voice" && privateLocal) {
      if (typeof input.ja !== "string" || input.ja.length > 160 || !input.ja.trim())
        return send(400, { error: "LENGTH" });
      const wave = await synth.speak(input.ja, mood);
      res.setHeader("Content-Type", "audio/wav");
      res.end(wave);
      return;
    }
    const scope = "web:owner";
    if (input.action === "forget") {
      await makeMemory().clear(scope);
      return send(200, { cleared: true });
    }
    if (!configured) return send(503, { error: "NO_KEY" });
    let text = typeof input.text === "string" ? input.text.trim() : "";
    let detected = "";
    if (input.audio) {
      if (
        typeof input.audio !== "string" ||
        input.audio.length > 3200000 ||
        !["audio/webm", "audio/mp4", "audio/ogg", "audio/wav"].includes(input.mime)
      )
        return send(400, { error: "AUDIO" });
      ({ text, detected } = await recognize(
        Buffer.from(input.audio, "base64"),
        undefined,
        input.mime,
      ));
    }
    if (!text || text.length > 600) return send(400, { error: "LENGTH" });
    let history = Array.isArray(input.history)
      ? input.history
          .slice(-6)
          .filter(
            (t) =>
              t &&
              typeof t.said === "string" &&
              typeof t.reply === "string" &&
              t.said.length <= 600 &&
              t.reply.length <= 180,
          )
      : [];
    const memory =
      input.remember === true && process.env.DATABASE_URL ? makeMemory() : null;
    if (memory) history = await memory.read(scope);
    const answer = await reply(text, history, undefined, mood, detected, input.language);
    if (memory) await memory.save(scope, text, remembered(answer));
    return send(200, { text, answer });
  } catch (e) {
    const code = ["RATE", "KEY", "GROQ", "FORMAT", "NO_KEY", "NO_HAU"].includes(e.message)
      ? e.message
      : "SERVICE";
    return send(code === "RATE" ? 429 : 502, { error: code });
  }
}
