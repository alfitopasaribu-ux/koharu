import test from "node:test";
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { once } from "node:events";
import { demo, cues } from "../public/lines.js";
import { reply, parseReply, transcribe } from "../src/groq.js";
import { createSynth } from "../src/voicevox.js";
import {
  fromWav,
  clip,
  opusFrames,
  wav16,
  capture,
  resource,
} from "../bot/audio.js";
import { Turn } from "../bot/turn.js";
import handler from "../api/talk.js";

test("Demo menangani sapaan Indonesia dan Jepang", () => {
  assert.deepEqual(
    ["Aku pulang", "Hai", "Capek", "Lulus!", "おやすみ"].map(
      (t) => demo(t).clip,
    ),
    [1, 2, 3, 4, 5],
  );
});
test("Semua MP3 utuh dan bisa dikirim sebagai paket Opus 20 ms", async () => {
  for (const cue of cues) {
    const pcm = await clip(cue.clip);
    assert.ok(pcm.length / 192000 > 3.5 && pcm.length / 192000 < 6);
    const data = [...opusFrames(pcm)];
    assert.equal(data.length, Math.ceil(pcm.length / 3840));
    assert.ok(data.every((d) => d.length > 0 && d.length <= 1275));
    const audio = resource(pcm);
    const first = await once(audio.playStream, "data");
    assert.ok(first[0].length);
    audio.playStream.destroy();
  }
});
test("Audio Discord ditransformasikan menjadi WAV mono 16 kHz", async () => {
  const pipe = new PassThrough({ objectMode: true });
  let wav,
    starts = 0;
  capture(
    pipe,
    () => starts++,
    (bytes) => (wav = bytes),
    (e) => assert.fail(e),
  );
  const end = once(pipe, "end");
  for (const p of opusFrames(await clip(1))) pipe.write(p);
  pipe.end();
  await end;
  assert.equal(starts, 1);
  assert.equal(wav.readUInt32LE(24), 16000);
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.length - 44, wav.readUInt32LE(40));
  assert.ok(wav.length > 120000);
});
test("Diam dan rekaman yang dibatalkan tidak diteruskan", async () => {
  for (const cancel of [true, false]) {
    const pipe = new PassThrough({ objectMode: true });
    let sent = false;
    capture(
      pipe,
      () => {},
      () => (sent = true),
      (e) => assert.fail(e),
    );
    const closed = once(pipe, "close");
    for (const p of opusFrames(cancel ? await clip(2) : Buffer.alloc(192000)))
      pipe.write(p);
    if (cancel) pipe.destroy();
    else pipe.end();
    await closed;
    assert.equal(sent, false);
  }
});
test("Balasan lama dibuang saat disela", async () => {
  let stops = 0,
    release;
  const played = [];
  const turn = new Turn(() => stops++);
  const earlier = turn.run(
    () => new Promise((resolve) => (release = resolve)),
    (x) => played.push(x),
  );
  await turn.run(
    async () => "baru",
    (x) => played.push(x),
  );
  release("lama");
  await earlier;
  assert.deepEqual(played, ["baru"]);
  assert.equal(stops, 2);
});
test("Respon VOICEVOX harus PCM stereo 48 kHz", () => {
  const b = wav16(Buffer.alloc(3840));
  assert.throws(() => fromWav(b));
  b.writeUInt16LE(2, 22);
  b.writeUInt32LE(48000, 24);
  assert.equal(fromWav(b).length, 3840);
  assert.throws(() => fromWav(b.subarray(0, 72)));
});
test("Kontrak VOICEVOX memilih ID suara dan memakai preset malam", async (t) => {
  let times = 0;
  t.mock.method(globalThis, "fetch", async (uri, init) => {
    times++;
    if (uri.pathname === "/speakers")
      return Response.json([
        { name: "雨晴はう", styles: [{ name: "ノーマル", id: 456 }] },
      ]);
    assert.equal(uri.searchParams.get("speaker"), "456");
    if (uri.pathname === "/audio_query")
      return Response.json({ accent_phrases: [] });
    const query = JSON.parse(init.body);
    assert.equal(query.outputSamplingRate, 48000);
    assert.equal(query.outputStereo, true);
    assert.ok(query.speedScale < 1);
    return new Response(wav16(Buffer.alloc(48)));
  });
  const vv = createSynth();
  await vv.speak("夜", "night", undefined, true);
  await vv.speak("夜", "night", undefined, true);
  assert.equal(times, 3);
});
test("Groq menolak hasil tidak valid dan membatasi konteks", async (t) => {
  assert.throws(() => parseReply('{"ja":"nope","id":"ah"}'));
  t.mock.property(process, "env", { GROQ_API_KEY: "fake-key" });
  t.mock.method(globalThis, "fetch", async (uri, init) => {
    if (uri.endsWith("/transcriptions")) {
      assert.equal(init.body.get("model"), "whisper-large-v3-turbo");
      return Response.json({
        text: "ini sunyi",
        segments: [{ no_speech_prob: 0.9 }],
      });
    }
    const json = JSON.parse(init.body);
    assert.equal(json.messages.length, 14);
    return Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              ja: "おかえり",
              id: "Selamat pulang",
              mood: "unknown",
            }),
          },
        },
      ],
    });
  });
  assert.equal(
    (await reply("halo", Array(10).fill({ said: "a", reply: "b" }))).mood,
    "sweet",
  );
  assert.equal(await transcribe(Buffer.alloc(40)), "");
});
test("Rute publik tidak membuka Groq, Neon, atau konfigurasi rahasia", async (t) => {
  t.mock.property(process, "env", {
    GROQ_API_KEY: "sentinel",
    KOHARU_ACCESS: "0123456789abcdef0123456789",
  });
  const res = {
    setHeader() {},
    end(data) {
      this.body = data;
    },
  };
  await handler({ method: "GET", headers: {} }, res);
  assert.equal(JSON.parse(res.body).live, false);
  assert.ok(!res.body.includes("sentinel"));
  await handler(
    { method: "POST", body: { action: "forget" }, headers: {} },
    res,
  );
  assert.equal(res.statusCode, 401);
  const headers = {
    "content-type": "application/json",
    authorization: "Bearer " + process.env.KOHARU_ACCESS,
  };
  await handler(
    { method: "POST", body: { text: "a".repeat(601) }, headers },
    res,
  );
  assert.equal(res.statusCode, 400);
  await handler({ method: "GET", headers }, res);
  assert.equal(JSON.parse(res.body).live, true);
});
