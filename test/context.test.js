import { test } from "node:test";
import assert from "node:assert/strict";
import { makeTurn, queryKeys, selectContext, validHistory } from "../public/context.js";
import { mergeHistory } from "../src/memory.js";
import { reply, parseReply } from "../src/groq.js";
import handler from "../api/talk.js";

const response = {
  ja: "金曜日だね。",
  id: "Hari Jumat, ya.",
  language: "id",
  mood: "sweet",
  kind: "chat",
  topics: ["ujian", "Jumat", "試験"],
};
const message = (said) =>
  makeTurn(said, { ja: "そうなんだ。", id: "Begitu, ya.", language: "id" });
const filler = (n) =>
  Array.from({ length: n }, (_, i) => message("Babak permainan nomor " + i));
const first = message("Jadwal sidang skripsiku hari Kamis.");
const second = makeTurn("Ralat, jadinya Jumat.", response, first);
const long = [first, second, ...filler(1200)];
test("Koreksi mengikuti topik setelah 1.200 pergantian, juga dalam bahasa Jepang", () => {
  const { archive, recent } = selectContext(long, "卒論の発表はいつ？");
  assert.ok(archive.some((t) => t.said === first.said));
  assert.ok(archive.some((t) => t.said === second.said));
  assert.equal(archive.at(-1).said, second.said);
  assert.equal(archive.at(-1).kind, "update");
  assert.equal(recent.at(-1).said, long.at(-1).said);
  assert.ok(!recent.some((t) => t.said === first.said));
  assert.ok(JSON.stringify([archive, recent]).length < 12000);
  assert.deepEqual(
    selectContext([first, ...filler(100)], "Mau masak pizza?").archive,
    [],
  );
});
test("Motif lama bisa dicari dengan kata kunci bebas yang diberikan model", () => {
  const t = makeTurn("Aku tadi menanam anggrek di beranda.", {
    ...response,
    topics: ["anggrek", "ラン", "bunga", "tanaman", "花"],
  });
  const { archive } = selectContext([t, ...filler(170)], "花はどうだった？");
  assert.ok(archive.includes(t));
  assert.ok(queryKeys("terus gimana?", t).includes("anggrek"));
});
test("Konteks bersih dari kode kontrol dan salinan duplikat sebelum dikirim", () => {
  const filtered = validHistory([
    null,
    undefined,
    {},
    first,
    { said: "a".repeat(601), reply: "b" },
    { said: "kata", reply: "ok", topics: ["satu", "satu", 123, "\u0000", "<xml>"] },
  ]);
  assert.equal(filtered.length, 2);
  assert.deepEqual(filtered[1].topics, ["satu"]);
  assert.deepEqual(mergeHistory([first, second], [second]), [first, second]);
  const parsed = parseReply(
    JSON.stringify({ ...response, topics: ["anggrek", "花"], kind: "update" }),
    "id",
  );
  assert.deepEqual(parsed.topics, ["anggrek", "花"]);
  assert.equal(parsed.kind, "update");
});
test("Fakta dan revisi sampai ke permintaan model, pertanyaan terakhir tetap di akhir", async (t) => {
  t.mock.property(process, "env", { GROQ_API_KEY: "fake" });
  let request;
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    request = JSON.parse(opts.body);
    return Response.json({
      choices: [{ message: { content: JSON.stringify(response) } }],
    });
  });
  const text = "卒論の発表はいつ？";
  const output = await reply(text, long);
  assert.equal(output.language, "ja");
  assert.equal(request.messages.at(-1).content, text);
  const earlier = request.messages
    .slice(1, -1)
    .map((r) => r.content)
    .join(" ");
  assert.ok(earlier.includes(first.said) && earlier.includes(second.said));
  assert.ok(earlier.indexOf(second.said) > earlier.indexOf(first.said));
  assert.ok(!earlier.includes("permainan nomor 543"));
  assert.match(request.messages[0].content, /latest user correction/);
  assert.deepEqual(output.topics, response.topics);
});
test("API web menerima topik lama terpilih dan menghasilkan riwayat baru tanpa Neon", async (t) => {
  t.mock.property(process, "env", { GROQ_API_KEY: "fake" });
  let messages;
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    if (url.endsWith("transcriptions"))
      return Response.json({
        text: "Tadi jadwal sidang gimana?",
        language: "Indonesian",
      });
    messages = JSON.parse(opts.body).messages;
    return Response.json({
      choices: [{ message: { content: JSON.stringify(response) } }],
    });
  });
  const post = async (body) => {
    const res = {
      setHeader() {},
      end(data) {
        this.data = JSON.parse(data);
      },
    };
    await handler(
      {
        koharuLocal: true,
        headers: { "content-type": "application/json" },
        method: "POST",
        body,
      },
      res,
    );
    assert.equal(res.statusCode, 200);
    return res.data;
  };
  const transcript = await post({
    action: "transcribe",
    audio: "QUJDRA==",
    mime: "audio/wav",
  });
  assert.equal(transcript.detected, "Indonesian");
  assert.equal(messages, undefined);
  const { archive, recent } = selectContext(long, transcript.text);
  const data = await post({ ...transcript, history: [...archive, ...recent] });
  assert.equal(data.turn.reply, response.id);
  assert.ok(messages.some((m) => m.content.includes(second.said)));
  assert.equal(data.offline, false);
});

test("Ajakan melanjutkan cerita membawa keputusan yang belum selesai", () => {
  const draft = makeTurn("Aku mau pilih hadiah buat temanku.", {
    ...response,
    id: "Dia punya hobi apa?",
    topics: ["hadiah", "プレゼント"],
    kind: "open",
  });
  const rows = [draft, ...filler(100)];
  for (const text of [
    "Lanjut cerita yang tadi dong",
    "さっきの話の続きをしよう",
    "Balik ke topik yang belum selesai",
  ]) {
    assert.ok(selectContext(rows, text).archive.includes(draft));
  }
});
