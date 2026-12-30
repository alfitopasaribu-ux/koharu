import {
  Client,
  Events,
  GatewayIntentBits,
  SlashCommandBuilder,
  MessageFlags,
  ChannelType,
  PermissionFlagsBits,
} from "discord.js";
import {
  joinVoiceChannel,
  createAudioPlayer,
  entersState,
  VoiceConnectionStatus,
  NoSubscriberBehavior,
} from "@discordjs/voice";
import { capture, resource } from "./audio.js";
import { Turn } from "./turn.js";
import { reply, recognize, spoken } from "../src/groq.js";
import { createVoices } from "./voices.js";
import { makeTurn } from "../public/context.js";
import { makeMemory, mergeHistory } from "../src/memory.js";
import { greetings } from "../public/lines.js";

const {
  DISCORD_GUILD_ID: guildId,
  DISCORD_TOKEN: token,
  DISCORD_OWNER_ID: owner,
} = process.env;
if (!token || ![owner, guildId].every((v) => /^\d{16,21}$/.test(v || ""))) {
  console.error("Jalankan npm run setup untuk mengisi token dan ID Discord.");
  process.exit(1);
}
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
  allowedMentions: { parse: [] },
});
const synth = createVoices();
const db = makeMemory();
const scope = "discord:" + guildId + ":" + owner;
const messages = {
  RATE: "Batas Groq tercapai. Coba sebentar lagi.",
  KEY: "Kunci Groq tidak valid.",
  GROQ: "Layanan Groq belum menjawab.",
  NO_HAU: "Aktifkan suara 雨晴はう di VOICEVOX.",
  REQUEST: "Groq belum menerima permintaan. Coba lagi.",
  REPEAT: "Koharu belum dapat menyusun jawaban baru. Coba lagi.",
  BLOCKED: "Permintaan ini belum bisa diproses.",
  FORMAT: "Jawaban AI belum bisa dibacakan. Coba ulangi.",
};
const explain = (e) =>
  messages[e.message] ||
  "Koneksi terganggu. Cek VOICEVOX dan jalankan npm run check di laptop.";
const command = (name, desc) =>
  new SlashCommandBuilder().setName(name).setDescription(desc);
const commands = [
  command("masuk", "Panggil Koharu dan dengar sapaan. Mikrofon belum diproses."),
  command("sapa", "Putar suara asli Koharu").addIntegerOption((o) =>
    o
      .setName("pilihan")
      .setDescription("Pilih rekaman")
      .setRequired(true)
      .addChoices(
        ...[
          "Selamat pulang",
          "Hai, Koharu",
          "Istirahat",
          "Kabar baik",
          "Selamat tidur",
        ].map((name, i) => ({ name, value: i + 1 })),
      ),
  ),
  command("ngobrol", "Balas teks dengan suara Indonesia atau Jepang").addStringOption(
    (o) =>
      o
        .setName("pesan")
        .setDescription("Bahasa Indonesia atau Jepang")
        .setMaxLength(600)
        .setRequired(true),
  ),
  command(
    "dengar",
    "Setuju mengirim ucapanmu ke Groq selama sesi berdua, sampai /diam atau keluar.",
  ),
  command("bahasa", "Ikuti bahasamu atau pilih bahasa Koharu").addStringOption((o) =>
    o
      .setName("pilih")
      .setDescription("Bahasa jawaban")
      .setRequired(true)
      .addChoices(
        { name: "Otomatis per giliran", value: "auto" },
        { name: "Indonesia", value: "id" },
        { name: "日本語", value: "ja" },
      ),
  ),
  command("diam", "Hentikan pendengaran dan potong suara Koharu"),
  command("gaya", "Pilih cara bicara untuk jawaban dinamis").addStringOption((o) =>
    o
      .setName("pilih")
      .setDescription("Karakter suara")
      .setRequired(true)
      .addChoices(
        ...Object.entries({
          auto: "Otomatis",
          play: "Ceria",
          sweet: "Manis",
          night: "Teman tidur",
        }).map(([value, name]) => ({ name, value })),
      ),
  ),
  command("ingat", "Cari topik lama dan simpan teks baru di Neon selama 7 hari."),
  command(
    "privat",
    "Matikan Neon dan bersihkan ingatan sesi. Data Neon sebelumnya tetap tersimpan.",
  ),
  command("lupakan", "Hapus ingatan dan matikan penyimpanan ke Neon"),
  command("keluar", "Akhiri sesi dan keluarkan Koharu dari kanal suara"),
];
let session = null,
  joining = false;
function isAlone(s) {
  return (
    s.room.guild.voiceStates.cache.get(owner)?.channelId === s.room.id &&
    s.room.guild.voiceStates.cache.every(
      (v) => v.channelId !== s.room.id || v.id === owner || v.id === client.user.id,
    )
  );
}
function silence(s) {
  s.epoch++;
  s.listening = false;
  s.turn.interrupt();
  s.stream?.destroy();
  s.stream = null;
  clearTimeout(s.limit);
  s.caption = null;
}
function close(s) {
  if (s !== session) return;
  session = null;
  sendCaption(s, "Sesi berakhir. Mikrofon nonaktif.");
  silence(s);
  clearTimeout(s.timer);
  s.history = [];
  if (s.conn.state.status !== VoiceConnectionStatus.Destroyed) s.conn.destroy();
}
function refresh(s) {
  clearTimeout(s.timer);
  s.timer = setTimeout(() => close(s), 15 * 60 * 1000);
}
function sendCaption(s, text) {
  if (s.caption && Date.now() - s.caption.createdTimestamp < 14.9 * 60000)
    void s.caption
      .editReply({
        content: text.slice(0, 1850),
        allowedMentions: { parse: [] },
      })
      .catch(() => {});
}
async function perform(s, { text, audio, cue, notify }) {
  refresh(s);
  await s.turn.run(
    async (signal) => {
      let detected = "";
      if (audio)
        ({ text, detected } = await recognize(audio, signal, "audio/wav", s.language));
      if (!cue && !text) return;
      signal.throwIfAborted();
      let history = s.history;
      const persist = s.remember;
      let warning = "";
      if (!cue && persist) {
        try {
          await s.write;
          signal.throwIfAborted();
          const old = await db.read(scope, text, s.history.at(-1));
          history = mergeHistory(old, s.history);
        } catch {
          signal.throwIfAborted();
          s.remember = false;
          warning = " • Neon terputus, ingatan hanya di sesi ini";
        }
      }
      signal.throwIfAborted();
      const answer =
        cue || (await reply(text, history, signal, s.mood, detected, s.language));
      const turn = !answer.clip ? makeTurn(text, answer, history.at(-1)) : null;
      const result = { answer, turn, persist: persist && s.remember, warning };
      signal.throwIfAborted();
      try {
        const voice = await synth.render(
          answer,
          s.mood === "auto" ? answer.mood : s.mood,
          signal,
        );
        return { ...result, ...voice };
      } catch {
        signal.throwIfAborted();
        return {
          ...result,
          pcm: null,
          source: "Teks saja • periksa suara lewat npm run check",
        };
      }
    },
    async ({ answer, turn, persist, warning, pcm, source }, signal) => {
      if (s !== session || !isAlone(s)) return;
      if (pcm) s.player.play(resource(pcm));
      s.lastLanguage = answer.language;
      const note =
        (answer.language === "id" ? "Indonesia" : "日本語") + " • " + source + warning;
      const caption =
        spoken(answer) +
        (answer[answer.language === "ja" ? "id" : "ja"]
          ? "\n" + answer[answer.language === "ja" ? "id" : "ja"]
          : "") +
        "\n" +
        note;
      if (notify) await notify(caption);
      else sendCaption(s, "Mikrofon aktif • /diam untuk berhenti\n" + caption);
      if (signal.aborted || !text || answer.clip) return;
      s.history.push(turn);
      if (persist && s.remember) {
        s.write = s.write
          .then(() => db.save(scope, turn))
          .catch(() => {
            s.remember = false;
            sendCaption(s, "Neon gagal menyimpan. Ingatan daring dimatikan.");
          });
        await s.write;
      }
    },
  );
}
function listen(s, id) {
  if (id !== owner || s !== session || !s.listening || !isAlone(s) || s.stream) return;
  const stream = s.conn.receiver.subscribe(id);
  s.stream = stream;
  const epoch = s.epoch;
  const reset = () => {
    if (s.stream === stream) {
      s.stream = null;
      if (s === session && s.listening) {
        sendCaption(s, "Mikrofon terputus. Mulai lagi dengan /dengar.");
        silence(s);
      }
    }
  };
  stream.once("close", reset);
  stream.once("end", reset);
  capture(
    stream,
    () => {
      if (s === session && s.listening && s.stream === stream) s.turn.interrupt();
    },
    (audio) => {
      if (s !== session || epoch !== s.epoch || !s.listening || !isAlone(s)) return;
      perform(s, { audio }).catch((e) => sendCaption(s, explain(e)));
    },
    () => sendCaption(s, "Paket audio gagal dibaca. Coba bicara lagi."),
  );
}
async function connect(room, notify) {
  const conn = joinVoiceChannel({
    channelId: room.id,
    guildId,
    adapterCreator: room.guild.voiceAdapterCreator,
    selfDeaf: false,
    selfMute: false,
  });
  const player = createAudioPlayer({
    behaviors: { noSubscriber: NoSubscriberBehavior.Stop },
  });
  const s = {
    room,
    conn,
    player,
    listening: false,
    epoch: 0,
    stream: null,
    mood: "auto",
    language: "auto",
    lastLanguage: "ja",
    history: [],
    remember: false,
    write: Promise.resolve(),
    turn: new Turn(() => player.stop(true)),
  };
  session = s;
  conn.subscribe(player);
  refresh(s);
  player.on("error", () => sendCaption(s, "Pemutaran terhenti. Coba lagi."));
  conn.on("error", () => close(s));
  conn.on(VoiceConnectionStatus.Disconnected, () => close(s));

  try {
    await entersState(conn, VoiceConnectionStatus.Ready, 20000);
    if (session !== s || !isAlone(s)) {
      close(s);
      return notify("Gunakan kanal hanya berdua dengan Koharu.");
    }
    await perform(s, {
      cue: greetings.ja[0],
      notify: (body) =>
        notify(
          body +
            "\nMikrofon nonaktif. Coba /sapa atau /ngobrol. /dengar mengirim suaramu ke Groq. Bahasa otomatis • Indonesia / 日本語",
        ),
    });
    if (process.env.GROQ_API_KEY) void synth.warm().catch(() => {});
  } catch (e) {
    close(s);
    throw e;
  }
}
client.once(Events.ClientReady, async (ready) => {
  try {
    const guild = await ready.guilds.fetch(guildId);
    for (const spec of commands) await guild.commands.create(spec.toJSON());
    console.log("Koharu siap. Masuk ke kanal suara privat, lalu ketik /masuk.");
    if (!process.env.GROQ_API_KEY)
      console.log("Mode demo. Jalankan npm run setup untuk mengisi kunci Groq.");
  } catch {
    console.error("Gagal mendaftarkan perintah. Cek ID server dan undangan bot.");
    client.destroy();
    process.exitCode = 1;
  }
});
client.on(Events.VoiceStateUpdate, (prev, next) => {
  const s = session;
  if (!s || next.guild.id !== guildId) return;
  if ((next.id === owner || next.id === client.user.id) && next.channelId !== s.room.id) {
    close(s);
    return;
  }
  if (next.channelId === s.room.id && ![owner, client.user.id].includes(next.id)) {
    close(s);
  }
});
client.on(Events.InteractionCreate, async (i) => {
  if (!i.isChatInputCommand() || i.guildId !== guildId) return;
  const respond = (content) => i.editReply({ content, allowedMentions: { parse: [] } });
  try {
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    if (i.user.id !== owner)
      return await respond("Hanya pemilik bot yang bisa menjalankan perintah ini.");
    const cmd = i.commandName;
    const s = session;
    if (cmd === "keluar") {
      if (s) close(s);
      return await respond("Sesi selesai. Sampai nanti!");
    }
    if (cmd === "diam") {
      if (s) {
        sendCaption(s, "Mikrofon nonaktif.");
        silence(s);
      }
      return await respond("Mikrofon dan pemutaran dimatikan.");
    }
    if (cmd === "privat") {
      if (s) {
        sendCaption(s, "Mikrofon nonaktif.");
        silence(s);
        s.remember = false;
        s.history = [];
        await s.write;
      }
      return await respond(
        "Sesi baru tanpa Neon. Gunakan /dengar untuk bicara lagi. /lupakan untuk menghapus data tersimpan.",
      );
    }
    if (cmd === "lupakan") {
      if (s) {
        sendCaption(s, "Mikrofon nonaktif.");
        silence(s);
        s.remember = false;
        s.history = [];
        await s.write;
      }
      await db.clear(scope);
      return await respond("Ingatan dihapus. Mikrofon dan penyimpanan nonaktif.");
    }
    const room = i.guild.voiceStates.cache.get(owner)?.channel;
    if (!room || room.type !== ChannelType.GuildVoice)
      return await respond("Masuk dulu ke kanal suara di server ini.");
    if (cmd === "masuk") {
      if (joining || s)
        return await respond("Sesi sudah ada. Gunakan /keluar untuk mengakhiri.");
      if (!isAlone({ room }))
        return await respond("Pilih kanal kosong agar percakapan tetap privat.");
      if (
        !room
          .permissionsFor(i.guild.members.me)
          ?.has([PermissionFlagsBits.Connect, PermissionFlagsBits.Speak])
      )
        return await respond("Koharu perlu izin Connect dan Speak.");
      joining = true;
      try {
        await connect(room, respond);
      } finally {
        joining = false;
      }
      return;
    }
    if (!s || s.room.id !== room.id || joining || !isAlone(s))
      return await respond("Gunakan /masuk di kanal privat terlebih dahulu.");
    refresh(s);
    switch (cmd) {
      case "sapa":
        await perform(s, {
          cue: greetings[s.language === "auto" ? s.lastLanguage : s.language][
            i.options.getInteger("pilihan") - 1
          ],
          notify: respond,
        });
        break;
      case "ngobrol":
        await perform(s, {
          text: i.options.getString("pesan").trim(),
          notify: respond,
        });
        break;
      case "bahasa":
        s.language = i.options.getString("pilih");
        s.turn.interrupt();
        await respond(
          {
            auto: "Koharu mengikuti bahasa setiap ucapanmu.",
            id: "Koharu menjawab dalam bahasa Indonesia.",
            ja: "日本語で話すね。",
          }[s.language],
        );
        break;
      case "gaya":
        s.mood = i.options.getString("pilih");
        await respond("Gaya percakapan diubah. Rekaman sapaan tetap memakai suara asli.");
        break;
      case "ingat":
        if (!db.enabled)
          return await respond(
            "DATABASE_URL belum diatur. Percakapan hanya di memori sementara.",
          );
        s.remember = true;
        await respond(
          "Ingatan aktif. Teks baru bisa dicari selama 7 hari. Gunakan /privat untuk sesi tanpa Neon atau /lupakan untuk menghapusnya.",
        );
        break;
      case "dengar":
        if (!process.env.GROQ_API_KEY)
          return await respond(
            "Atur GROQ_API_KEY lewat npm run setup. /sapa tetap dapat dipakai.",
          );

        if (s !== session || !isAlone(s)) return await respond("Sesi telah berakhir.");
        s.caption = i;
        s.listening = true;
        listen(s, owner);
        clearTimeout(s.limit);
        s.limit = setTimeout(() => {
          if (session !== s || s.caption !== i) return;
          sendCaption(
            s,
            "Sesi mikrofon selesai. Gunakan /dengar lagi jika ingin melanjutkan.",
          );
          silence(s);
        }, 14 * 60000);
        await respond(
          "Mikrofon aktif 14 menit. Audio dikirim ke Groq. Jeda sebentar agar Koharu menjawab. Kamu bisa menyela. /bahasa untuk berganti, /diam untuk berhenti." +
            (synth.cloud ? " Teks balasan dapat dikirim ke Azure Speech." : ""),
        );
        break;
      default:
        await respond("Gunakan /sapa atau /ngobrol.");
    }
  } catch (e) {
    await respond(explain(e)).catch(() => {});
  }
});
client.on(Events.Error, () => console.error("Koneksi Discord terganggu."));
process.once("SIGINT", () => {
  if (session) close(session);
  client.destroy();
});
client.login(token).catch(() => {
  console.error("Discord menolak koneksi. Periksa token bot dan jaringan.");
  client.destroy();
  process.exitCode = 1;
});
