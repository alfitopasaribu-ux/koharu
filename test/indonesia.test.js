import test from "node:test";
import assert from "node:assert/strict";
import { groqSession } from "../public/groq.js";
import { wantsDetail } from "../public/conversation.js";
import { languageOf } from "../public/language.js";
import { chunks, reading, voicesFor } from "../public/voice.js";
import { makeTurn, validHistory, selectContext } from "../public/context.js";
import { phonemes, phonemeIds } from "../public/nina-engine.js";
import { mergeHistory, storedReply } from "../src/memory.js";
import handler from "../api/talk.js";
const fake = "gsk_" + "sample".repeat(6);
const answer = (content) =>
  Response.json({
    choices: [
      {
        message: {
          content: typeof content === "string" ? content : JSON.stringify(content),
        },
        finish_reason: "stop",
      },
    ],
  });
const conversation = (params) =>
  groqSession(fake).talk({ language: "id", translate: false, ...params });
const longText =
  "Kamu boleh menikmati hal kecil meskipun ada banyak yang belum selesai. Coba ingat lagi satu kejadian hari ini yang masih bisa bikin kamu tersenyum. Kalau belum ada, nggak apa-apa juga, besok kamu masih punya kesempatan. "
    .repeat(4)
    .trim();
test("Permintaan lebih panjang mengubah jawaban, tanpa terjemahan atau pemotongan", async (t) => {
  const req = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    req.push(JSON.parse(init.body));
    return req.length === 1 ? answer({ id: "Teksnya panjang, ya?" }) : answer(longText);
  });
  assert.ok(wantsDetail("Panjang dong teks nyaa"));
  assert.ok(wantsDetail("Kok ga bisa panjang"));
  assert.ok(!wantsDetail("Jangan panjang ya"));
  assert.ok(!wantsDetail("Berapa panjang sungai ini?"));
  const { answer: result } = await conversation({
    text: "Kok ga bisa panjang",
    history: [{ said: "Beri aku kata kata", reply: "Ada apa?" }],
  });
  assert.equal(result.id, longText);
  assert.ok(!result.ja && longText.length > 450);
  assert.equal(req.length, 2);
  assert.equal(req[0].response_format.json_schema.strict, true);
  assert.ok(!req[0].response_format.json_schema.schema.required.includes("ja"));
  assert.ok(!req[1].response_format);
  assert.ok(req[1].messages[0].content.includes("expand"));
  const turn = makeTurn("Kok ga bisa panjang", result);
  assert.equal(selectContext(validHistory([turn]), "terus?").recent[0].reply, longText);
  const saved = { ...turn, reply: storedReply(turn.reply) };
  assert.equal(saved.reply.length, 450);
  assert.deepEqual(mergeHistory([saved], [turn]), [turn]);
});
test("Pesan singkat tentang perasaan pulih setelah kesalahan format tanpa meminta teks lebih pendek", async (t) => {
  const log = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    log.push(JSON.parse(init.body));
    return log.length === 1
      ? Response.json({ error: { code: "json_validate_failed" } }, { status: 400 })
      : answer("Pelan-pelan aja ceritanya, aku dengerin.");
  });
  const { answer: result } = await conversation({ text: "Koharu aku lagi sedih" });
  assert.equal(result.id, "Pelan-pelan aja ceritanya, aku dengerin.");
  assert.equal(log.length, 2);
  assert.equal(log[1].messages.at(-1).content, log[0].messages.at(-1).content);
  assert.match(log[0].messages[0].content, /feeling/);
});
test("Jawaban sama pada topik berbeda memicu satu perbaikan saja", async (t) => {
  let n = 0;
  t.mock.method(globalThis, "fetch", async () => {
    n++;
    return answer({ id: "Ada apa, El?" });
  });
  await assert.rejects(
    conversation({
      text: "Bisa jelaskan caranya?",
      history: [{ said: "Hai", reply: "Ada apa El?" }],
    }),
    /REPEAT/,
  );
  assert.equal(n, 2);
});
test("Jangan coba ulang saat kuota habis, akses ditolak atau permintaan dibatalkan", async (t) => {
  let n = 0;
  t.mock.method(globalThis, "fetch", async () => {
    n++;
    return Response.json(
      { error: { code: "content_policy_violation" } },
      { status: [429, 403, 400][n - 1] },
    );
  });
  for (const code of ["RATE", "DENIED", "BLOCKED"])
    await assert.rejects(conversation({ text: "Halo" }), new RegExp(code));
  await assert.rejects(conversation({ text: "Halo", signal: AbortSignal.abort() }), {
    name: "AbortError",
  });
  assert.equal(n, 3);
});
for (const relay of [false, true]) {
  test(
    "Bahasa dipakai untuk transkripsi dan jawaban " +
      (relay ? "melalui server" : "langsung"),
    async (t) => {
      t.mock.property(process, "env", {});
      let lang;
      let calls = 0;
      t.mock.method(globalThis, "fetch", async (url, init) => {
        if (url === "/api/talk") {
          assert.ok(relay);
          const res = {
            setHeader() {},
            end(body) {
              this.body = body;
            },
          };
          await handler(
            {
              method: "POST",
              headers: {
                authorization: init.headers.Authorization,
                "content-type": "application/json",
                "sec-fetch-site": "same-origin",
              },
              body: JSON.parse(init.body),
            },
            res,
          );
          return new Response(res.body, { status: res.statusCode });
        }
        if (url.endsWith("transcriptions")) {
          assert.equal(init.body.get("language"), lang === "auto" ? null : lang);
          calls++;
          return Response.json({ language: "Japanese", text: "Aku sedih" });
        }
        const data = JSON.parse(init.body);
        const chosen = lang === "ja" ? "ja" : "id";
        assert.equal(
          Object.keys(data.response_format.json_schema.schema.properties)[0],
          chosen,
        );
        return answer({
          id: "Ceritain pelan-pelan aja, aku dengerin.",
          ja: "ゆっくり話してね。",
        });
      });
      const client = groqSession(fake, undefined, relay);
      for (lang of ["id", "ja", "auto"]) {
        const { answer: r } = await client.talk({
          record: { audio: "QUJDRA==", mime: "audio/wav" },
          language: lang,
          translate: false,
        });
        assert.equal(r.language, lang === "ja" ? "ja" : "id");
        assert.equal(r[lang === "ja" ? "id" : "ja"], undefined);
      }
      assert.equal(calls, 3);
    },
  );
}
test("Pengenalan bahasa percakapan, intonasi dan pemenggalan suara", () => {
  for (const phrase of [
    "Sedih",
    "Kok ga bisa panjang",
    "pake bahasa Indonesia dong",
    "インドネシア語で話して",
  ])
    assert.equal(languageOf(phrase, "Japanese"), "id");
  assert.equal(languageOf("Koharu jawab pakai bahasa Jepang"), "ja");
  assert.equal(reading("Hai, Ell!", "id"), "Hai El!");
  assert.equal(
    voicesFor(
      [
        { lang: "ja-JP" },
        { lang: "in-ID", name: "Google" },
        { lang: "id-ID", name: "GadisNeural" },
      ],
      "id",
    )[0].name,
    "GadisNeural",
  );
  assert.equal(voicesFor([{ lang: "ja-JP" }], "id").length, 0);
  const parts = chunks(longText, "id", 95);
  assert.ok(parts.length > 3 && parts.every((s) => s.length <= 95));
  assert.equal(parts.join(" "), longText);
  const ipa = phonemes("Hai?", { synthesize_and_get_phonemes: () => "h_ˈaɪ\n" });
  assert.equal(ipa, "hˈaɪ?");
  assert.deepEqual(
    Array.from(
      phonemeIds(ipa, {
        "^": [1],
        $: [2],
        _: [0],
        h: [3],
        ˈ: [4],
        a: [5],
        ɪ: [6],
        "?": [7],
      }),
    ),
    [1n, 0n, 3n, 0n, 4n, 0n, 5n, 0n, 6n, 0n, 7n, 0n, 2n],
  );
});
