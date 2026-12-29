import test from "node:test";
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { Detector, encodeWav } from "../public/vad.js";
import { languageOf, chooseLanguage } from "../public/language.js";
import { greetings, demo } from "../public/lines.js";
import { createVoices, azureVoice } from "../bot/voices.js";
import { clip, opusFrames, capture } from "../bot/audio.js";
import { spoken, remembered } from "../src/groq.js";
import handler from "../api/talk.js";

test("Bahasa berpindah per ucapan, termasuk romaji, kutipan, dan pilihan manual", () => {
  for (const [text, expected] of [
    ["Halo, hari ini gimana?", "id"],
    ["今日はどうだった？", "ja"],
    ["Aku capek banget nih.", "id"],
    ["Koharu, genki desu ka?", "ja"],
    ["Apa artinya いただきます?", "id"],
    ["おはよう、Ell！", "ja"],
    ["Temenin gue dong", "id"],
    ["Arigatou!", "ja"],
    ["ってどういう意味？", "ja"],
  ])
    assert.equal(languageOf(text), expected);
  assert.equal(languageOf("hm", "", "はい、どうしたの？"), "ja");
  assert.equal(languageOf("Koharu", "Japanese"), "ja");
  assert.equal(languageOf("Koharu", "Indonesian"), "id");
  assert.equal(chooseLanguage("こんにちは", "Japanese", [], "id"), "id");
  assert.equal(chooseLanguage("apa kabar", "Indonesian", [], "ja"), "ja");
  assert.equal(demo("Aku pulang").language, "id");
  assert.equal(demo("ただいま").language, "ja");
});
test("Lima sapaan Indonesia utuh dengan keluaran Opus", async () => {
  for (const a of greetings.id) {
    const b = await clip(a.clip, "id");
    assert.ok(b.length > 192000 * 1.4);
    assert.ok(b.length < 192000 * 6);
    assert.notDeepEqual(b, await clip(a.clip));
    assert.ok([...opusFrames(b)].every((p) => p.length > 0 && p.length <= 1275));
  }
});
test("Mikrofon web mengabaikan klik, menyimpan awal kata, menggabungkan jeda pendek", () => {
  let starts = 0;
  const waves = [];
  const rate = 48000;
  const vad = new Detector(
    rate,
    () => starts++,
    (samples) => waves.push(encodeWav(samples, rate)),
  );
  const feed = (n, v = 0) => {
    for (let i = 0; i < n; i++) vad.push(new Float32Array(960).fill(v));
  };
  feed(160);
  feed(2, 0.1);
  feed(100);
  assert.equal(starts, 0);
  feed(10, 0.2);
  feed(14);
  feed(20, 0.1);
  assert.equal(waves.length, 0);
  feed(42);
  feed(9, 0.25);
  feed(42);
  assert.equal(starts, 2);
  assert.equal(waves.length, 2);
  for (const b of waves.map((w) => Buffer.from(w))) {
    assert.equal(b.toString("ascii", 0, 4), "RIFF");
    assert.equal(b.toString("ascii", 8, 12), "WAVE");
    assert.equal(b.readUInt32LE(24), 16000);
    assert.equal(b.readUInt32LE(40), b.length - 44);
    assert.equal(b.readUInt16LE(22), 1);
    assert.ok(b.subarray(44, 44 + 16000).some((v) => v > 0));
  }
});
test("Mikrofon web membatasi satu giliran panjang menjadi 20 detik", () => {
  const packets = [];
  const d = new Detector(
    44100,
    () => {},
    (s) => packets.push(s),
  );
  for (let i = 0; i < 1060; i++) d.push(new Float32Array(882).fill(0.1));
  assert.equal(packets.length, 1);
  assert.equal(packets[0].length, 44100 * 20);
});
test("Satu koneksi Discord memproses beberapa giliran tanpa memutus stream", async () => {
  const stream = new PassThrough({ objectMode: true });
  const turns = [];
  capture(
    stream,
    () => turns.push("speaking"),
    (b) => turns.push(b.toString("ascii", 0, 4)),
    assert.fail,
    560,
  );
  const frames = [...opusFrames((await clip(1, "id")).subarray(0, 144000))];
  for (let i = 0; i < 2; i++) {
    for (const p of frames) stream.write(p);
    await new Promise((r) => setTimeout(r, 625));
    assert.ok(!stream.destroyed);
  }
  stream.destroy();
  assert.deepEqual(turns, ["speaking", "RIFF", "speaking", "RIFF"]);
});
test("Mesin lokal menyintesis kedua bahasa sekalipun VOICEVOX gagal", async () => {
  const v = createVoices(
    {},
    {
      speak: async () => {
        throw Error();
      },
    },
  );
  for (const language of ["id", "ja"]) {
    const { pcm, source } = await v.render(
      { language, ja: "元気？", kana: "げんき？", id: "Apa kabar?" },
      "sweet",
    );
    assert.equal(source, "eSpeak NG lokal");
    assert.ok(pcm.length > 30000);
    assert.ok(pcm.some((x) => x > 10));
    assert.equal(pcm.length % 4, 0);
    assert.ok([...opusFrames(pcm)].length > 10);
  }
  await assert.rejects(
    v.render({ language: "id", id: "Tes" }, "night", AbortSignal.abort()),
    { name: "AbortError" },
  );
});
test("Azure memilih suara sesuai bahasa dan memperlakukan jawaban sebagai teks", async (t) => {
  const env = { AZURE_SPEECH_REGION: "eastasia", AZURE_SPEECH_KEY: "example" };
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url, { body, headers }) => {
    assert.equal(url, "https://eastasia.tts.speech.microsoft.com/cognitiveservices/v1");
    assert.equal(headers["X-Microsoft-OutputFormat"], "raw-48khz-16bit-mono-pcm");
    if (calls++ === 0) {
      assert.ok(body.includes("id-ID-GadisNeural"));
      assert.ok(body.includes("&lt;audio&gt; &amp;"));
    } else assert.ok(body.includes("ja-JP-NanamiNeural"));
    return new Response(Buffer.alloc(48000));
  });
  for (const language of ["id", "ja"]) {
    const buf = await azureVoice(
      { language, id: "<audio> & hai", ja: "やあ" },
      "play",
      undefined,
      env,
    );
    assert.equal(buf.length, 96000);
  }
  await assert.rejects(
    azureVoice({}, "", undefined, { ...env, AZURE_SPEECH_REGION: "a.fake" }),
  );
  assert.equal(calls, 2);
});
test("Integrasi API web dengan transkripsi tiruan mengikuti bahasa setiap giliran", async (t) => {
  t.mock.property(process, "env", {
    GROQ_API_KEY: "test-only",
    KOHARU_ACCESS: "private-code-for-testing",
  });
  const headers = {
    authorization: "Bearer " + process.env.KOHARU_ACCESS,
    "content-type": "application/json",
  };
  let lang = "id";
  const answer = {
    ja: "お帰り！",
    id: "Selamat pulang!",
    mood: "play",
    kana: "おかえり！",
  };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url.endsWith("transcriptions")) {
      assert.ok(!init.body.has("language"));
      return Response.json(
        lang === "ja"
          ? { text: "ただいま", language: "Japanese" }
          : { text: "Aku pulang", language: "Indonesian" },
      );
    }
    const prompt = JSON.parse(init.body).messages[0].content;
    assert.ok(
      prompt.includes(lang === "ja" ? "casual native Japanese" : "informal Indonesian"),
    );
    return Response.json({ choices: [{ message: { content: JSON.stringify(answer) } }] });
  });
  const history = [];
  for (lang of ["id", "ja", "id"]) {
    const res = {
      setHeader() {},
      end(v) {
        this.data = JSON.parse(v);
      },
    };
    await handler(
      {
        method: "POST",
        headers,
        body: { audio: "QUJDRA==", mime: "audio/wav", history },
      },
      res,
    );
    assert.equal(res.statusCode, 200);
    assert.equal(res.data.answer.language, lang);
    assert.equal(spoken(res.data.answer), answer[lang]);
    history.push({ said: res.data.text, reply: remembered(res.data.answer) });
  }
  assert.equal(remembered({ language: "id", id: "a".repeat(420) }).length, 420);
});
