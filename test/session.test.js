import test from "node:test";
import assert from "node:assert/strict";
import { groqSession } from "../public/groq.js";
import handler from "../api/talk.js";

const userKey = "gsk_" + "example".repeat(5);
const chat = { ja: "今、話を聞いてるよ。", id: "Lagi dengerin kamu.", mood: "sweet" };
const models = [{ id: "openai/gpt-oss-20b" }, { id: "whisper-large-v3-turbo" }];
const success = (url, opts) => {
  const expected = "https://api.groq.com/openai/v1/";
  assert.ok(url.startsWith(expected));
  assert.equal(opts.headers.Authorization, "Bearer " + userKey);
  assert.equal(opts.redirect, "error");
  assert.equal(opts.credentials, "omit");
  if (url.endsWith("/models")) return Response.json({ data: models });
  if (url.endsWith("/transcriptions")) {
    assert.equal(opts.body.get("model"), "whisper-large-v3-turbo");
    return Response.json({ text: "Lagi apa?", language: "Indonesian" });
  }
  const request = JSON.parse(opts.body);
  assert.equal(request.messages.at(-1).content, "Lagi apa?");
  assert.ok(!opts.body.includes(userKey));
  return Response.json({ choices: [{ message: { content: JSON.stringify(chat) } }] });
};
async function app(body, authorization = "GroqSession " + userKey, site = "same-origin") {
  const r = {
    headers: {},
    setHeader(k, v) {
      this.headers[k] = v;
    },
    end(x) {
      this.body = x;
    },
  };
  await handler(
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization,
        "sec-fetch-site": site,
      },
      body,
    },
    r,
  );
  assert.ok(!r.body.includes(userKey));
  return new Response(r.body, { status: r.statusCode, headers: r.headers });
}
for (const relay of [false, true]) {
  test(
    "Ponsel • satu sesi Groq " +
      (relay ? "dengan persetujuan lewat server" : "langsung ke Groq"),
    async (t) => {
      t.mock.property(process, "env", {});
      t.mock.method(globalThis, "fetch", async (url, opts) => {
        if (url === "/api/talk") {
          assert.ok(relay);
          assert.equal(opts.redirect, "error");
          assert.equal(opts.mode, "same-origin");
          assert.ok(!opts.body.includes(userKey));
          return app(JSON.parse(opts.body), opts.headers.Authorization);
        }
        return success(url, opts);
      });
      const service = groqSession(userKey, undefined, relay);
      await service.check();
      const audio = { audio: "QUJDRA==", mime: "audio/wav" };
      const result = await service.talk({ record: audio, history: [], language: "auto" });
      assert.equal(result.text, "Lagi apa?");
      assert.equal(result.answer.id, chat.id);
      assert.equal(result.answer.language, "id");
      assert.equal(result.answer.clip, undefined);
      service.close();
      await assert.rejects(service.check(), /NO_KEY/);
    },
  );
}
test("Kunci pengunjung tidak membuka ingatan Neon atau kunci milik server", async (t) => {
  t.mock.property(process, "env", {
    DATABASE_URL: "private-db",
    KOHARU_ACCESS: "secret-for-owner-only",
    GROQ_API_KEY: "server-only",
  });
  t.mock.method(globalThis, "fetch", async () =>
    assert.fail("unexpected upstream request"),
  );
  for (const body of [
    { action: "forget" },
    { action: "voice" },
    { action: "chat", text: "a", remember: true },
    { action: "unknown" },
  ])
    assert.equal((await app(body)).status, 403);
  assert.equal((await app({ action: "check" }, undefined, "cross-site")).status, 403);
  assert.equal((await app({ action: "check" }, "GroqSession bad")).status, 401);
});
test("Permintaan Groq serentak tidak bertukar kunci atau menimpa kredensial server", async (t) => {
  t.mock.property(process, "env", { GROQ_API_KEY: "server-only" });
  const keys = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    keys.push(opts.headers.Authorization);
    await new Promise((r) => setTimeout(r, 3));
    return Response.json({ data: models });
  });
  const two = userKey + "2";
  const rs = await Promise.all([
    app({ action: "check" }),
    app({ action: "check" }, "GroqSession " + two),
  ]);
  assert.ok(rs.every((r) => r.ok));
  assert.deepEqual(keys, ["Bearer " + userKey, "Bearer " + two]);
  assert.equal(process.env.GROQ_API_KEY, "server-only");
});
test("Kunci tidak valid dan izin model terjemah dilaporkan tanpa memutar demo", async (t) => {
  let phase = 0;
  t.mock.method(globalThis, "fetch", async () =>
    phase++
      ? Response.json({ data: models.slice(0, 1) })
      : new Response("", { status: 401 }),
  );
  const client = groqSession(userKey);
  await assert.rejects(client.check(), /KEY/);
  await assert.rejects(client.check(), /WHISPER/);
});
