import { createVoices } from "../bot/voices.js";
import { createSynth } from "../src/voicevox.js";
import { makeMemory } from "../src/memory.js";
import { fromWav, clip, opusFrames } from "../bot/audio.js";
const {
  DISCORD_TOKEN: token,
  DISCORD_GUILD_ID: guild,
  DISCORD_OWNER_ID: owner,
  GROQ_API_KEY: key,
  DATABASE_URL: db,
} = process.env;
async function check(label, available, fn, hint) {
  if (!available) {
    console.log("—", label, "• belum diatur");
    return;
  }
  try {
    if (!(await fn())) throw Error();
    console.log("✓", label);
  } catch {
    console.log("×", label, "•", hint);
    process.exitCode = 1;
  }
}
const request = (url, auth) =>
  fetch(url, {
    headers: { Authorization: auth },
    signal: AbortSignal.timeout(10000),
  });
await Promise.all([
  check(
    "Sepuluh rekaman Koharu + Opus",
    true,
    async () => {
      for (const language of ["id", "ja"])
        for (let i = 1; i <= 5; i++)
          if (![...opusFrames(await clip(i, language))].length) return false;
      return true;
    },
    "Jalankan npm ci --prefix bot",
  ),
  check(
    "Bot di server Discord",
    token && guild && owner,
    async () => {
      const r = await request(
        "https://discord.com/api/v10/guilds/" + guild,
        "Bot " + token,
      );
      return r.ok && /^\d{16,21}$/.test(owner);
    },
    "Periksa token, ID server dan izin bot.",
  ),
  check(
    "Model Groq + Whisper",
    key,
    async () => {
      const r = await request("https://api.groq.com/openai/v1/models", "Bearer " + key);
      const ids = (await r.json()).data.map((m) => m.id);
      return (
        ids.includes(process.env.GROQ_MODEL || "openai/gpt-oss-20b") &&
        ids.includes("whisper-large-v3-turbo")
      );
    },
    "Cek kunci dan akses ke model.",
  ),
  check(
    "Suara lokal Indonesia dan Jepang",
    true,
    async () => {
      const voices = createVoices({ VOICEVOX_ENABLED: "false" });
      for (const language of ["id", "ja"]) {
        const { pcm } = await voices.render(
          { language, id: "Selamat pagi", ja: "おはよう" },
          "sweet",
        );
        if (!pcm.length) return false;
      }
      return true;
    },
    "Pasang dependensi dengan npm ci --prefix bot --ignore-scripts.",
  ),
  check(
    "VOICEVOX:雨晴はう (opsional)",
    process.env.VOICEVOX_ENABLED !== "false" &&
      (process.env.VOICEVOX_URL || process.env.VOICEVOX_ENABLED === "true"),
    async () => fromWav(await createSynth().speak("こんにちは。")).length > 0,
    "Buka VOICEVOX dan pasang suara 雨晴はう. Rekaman /sapa tetap bisa diputar.",
  ),
  check(
    "Neon",
    db,
    async () => Array.isArray(await makeMemory().read("check")),
    "Periksa database dan jalankan db/schema.sql di database baru Koharu.",
  ),
]);
