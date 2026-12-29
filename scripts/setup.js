import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { writeFile, readFile, access } from "node:fs/promises";
import { parseEnv } from "node:util";

if (!process.stdin.isTTY) {
  console.error("Jalankan di Terminal atau PowerShell interaktif.");
  process.exit(1);
}
const envFile = new URL("../.env", import.meta.url);
let existing = "";
try {
  await access(envFile);
  existing = await readFile(envFile, "utf8");
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
const current = parseEnv(existing);
let muted = false;
const output = new Writable({
  write(buf, _, cb) {
    if (!muted) process.stdout.write(buf);
    cb();
  },
});
const rl = createInterface({
  input: process.stdin,
  output,
  terminal: true,
  historySize: 0,
});
async function field(key, label, pattern, optional = false, secret = false) {
  for (;;) {
    process.stdout.write(
      label +
        (current[key]
          ? " [Enter untuk mempertahankan]"
          : optional
            ? " [boleh kosong]"
            : "") +
        (secret ? " (tersembunyi)" : "") +
        " > ",
    );
    muted = secret;
    const value = (await rl.question("")).trim() || current[key] || "";
    muted = false;
    if (secret) console.log();
    if ((optional && !value) || pattern.test(value)) return value;
    console.log("Format belum sesuai. Coba lagi.");
  }
}
try {
  console.log("Koharu • Pengaturan lokal. Token hanya masuk ke .env di laptop.");
  const config = {};
  const webOnly = process.argv.includes("--web");
  if (!webOnly) {
    console.log(
      "Buat aplikasi khusus Koharu di https://discord.com/developers/applications → Bot.",
    );
    const token = await field(
      "DISCORD_TOKEN",
      "Token bot Discord",
      /^[a-zA-Z0-9_.-]{30,}$/,
      false,
      true,
    );
    try {
      const res = await fetch("https://discord.com/api/v10/users/@me", {
        headers: { Authorization: "Bot " + token },
        signal: AbortSignal.timeout(9000),
      });
      if (res.ok) {
        const bot = await res.json();
        if (!bot.bot) throw Error();
        console.log("Undang bot ini ke server privat Ell melalui link berikut.");
        console.log(
          "https://discord.com/oauth2/authorize?client_id=" +
            bot.id +
            "&permissions=3146752&scope=bot%20applications.commands",
        );
      } else
        console.log("Token belum terverifikasi. Periksa kembali lewat npm run check.");
    } catch {
      console.log(
        "Tidak bisa memeriksa Discord. Undang bot lewat menu Installation di Portal Discord.",
      );
    }
    console.log(
      "Discord → Advanced → Developer Mode. Klik kanan server lalu Copy Server ID. Klik profil sendiri lalu Copy User ID.",
    );
    Object.assign(config, {
      DISCORD_TOKEN: token,
      DISCORD_GUILD_ID: await field(
        "DISCORD_GUILD_ID",
        "ID server Discord",
        /^\d{16,21}$/,
      ),
      DISCORD_OWNER_ID: await field("DISCORD_OWNER_ID", "ID akun Ell", /^\d{16,21}$/),
    });
  }
  Object.assign(config, {
    GROQ_API_KEY: await field(
      "GROQ_API_KEY",
      "API key Groq dari https://console.groq.com/keys",
      /^[A-Za-z0-9_.-]{15,}$/,
      true,
      true,
    ),
  });
  if (!webOnly)
    config.DATABASE_URL = await field(
      "DATABASE_URL",
      "URL Neon khusus Koharu dengan sslmode=require",
      /^postgres(?:ql)?:\/\/[^\s"'#]+[?&]sslmode=(require|verify-full)(&[^\s"'#]*)?$/,
      true,
      true,
    );
  if (!webOnly) {
    const more = await field(
      "",
      "Pakai suara Azure Speech? Balasan dikirim ke Azure dan bisa memakai kuota. Ketik ya atau tekan Enter untuk melewati",
      /^(ya|tidak)$/i,
      true,
    );
    if (more.toLowerCase() === "ya") {
      config.AZURE_SPEECH_REGION = await field(
        "AZURE_SPEECH_REGION",
        "Region Speech di Azure",
        /^[a-z0-9]{2,40}$/,
      );
      config.AZURE_SPEECH_KEY = await field(
        "AZURE_SPEECH_KEY",
        "Kunci Azure Speech",
        /^[a-zA-Z0-9_-]{20,}$/,
        false,
        true,
      );
    }
  }
  const other = existing
    .split(/\r?\n/)
    .filter(
      (line) =>
        !Object.keys(config).some((k) =>
          new RegExp("^\\s*(export\\s+)?" + k + "\\s*=").test(line),
        ),
    );
  const lines = Object.entries(config).map(([k, v]) => k + "=" + v);
  await writeFile(envFile, [...other, ...lines, ""].join("\n").trimStart(), {
    mode: 0o600,
  });
  console.log("Tersimpan di .env. Jangan kirim file ini ke siapa pun.");
  if (webOnly) console.log("Buka http://127.0.0.1:3100 saat studio siap.");
} finally {
  rl.close();
}
