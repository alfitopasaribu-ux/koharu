// Drive the same Discord handlers as production. No gateway or API credentials.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { registerHooks } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import { clip, opusFrames } from "../bot/audio.js";
import {
  Events,
  ChannelType,
  Collection,
} from "../bot/node_modules/discord.js/src/index.js";

test("Discord privat • izin, dua giliran, interupsi, peserta ketiga", async (t) => {
  const owner = "100000000000000001",
    guildId = "100000000000000002",
    botId = "100000000000000003";
  t.mock.property(process, "env", {
    DISCORD_GUILD_ID: guildId,
    DISCORD_OWNER_ID: owner,
    DISCORD_TOKEN: "example",
    GROQ_API_KEY: "example",
    VOICEVOX_ENABLED: "false",
  });
  const registered = [],
    notes = [],
    player = new EventEmitter(),
    conn = new EventEmitter();
  let plays = 0,
    stops = 0,
    stream = null,
    destroyed = false,
    turns = 0;
  player.play = (r) => {
    plays++;
    r.playStream.resume();
  };
  player.stop = () => stops++;
  conn.state = { status: "ready" };
  conn.subscribe = () => {};
  conn.destroy = () => {
    destroyed = true;
    conn.state.status = "destroyed";
  };
  conn.receiver = {
    subscribe(id) {
      assert.equal(id, owner);
      return (stream = new PassThrough({ objectMode: true }));
    },
  };
  const room = {
    id: "room",
    type: ChannelType.GuildVoice,
    permissionsFor: () => ({ has: () => true }),
  };
  const guild = (room.guild = {
    id: guildId,
    commands: { create: async (spec) => registered.push(spec.name) },
    members: { me: {} },
    voiceStates: {
      cache: new Collection([[owner, { id: owner, channelId: room.id, channel: room }]]),
    },
  });
  const client = Object.assign(new EventEmitter(), {
    user: { id: botId },
    login: async () => {},
    destroy() {},
    guilds: { fetch: async () => guild },
  });
  globalThis.__voiceTest = { client, conn, player };
  const djs = import.meta.resolve("../bot/node_modules/discord.js/src/index.js");
  const sdk = import.meta.resolve("../bot/node_modules/@discordjs/voice/dist/index.mjs");
  const modules = {
    "discord.js": `export * from "${djs}";export class Client {constructor(){return globalThis.__voiceTest.client}}`,
    "@discordjs/voice": `export * from "${sdk}";export const joinVoiceChannel=()=>globalThis.__voiceTest.conn,createAudioPlayer=()=>globalThis.__voiceTest.player,entersState=()=>Promise.resolve();`,
  };
  const hooks = registerHooks({
    resolve(s, c, next) {
      if (c.parentURL?.endsWith("/bot/index.js") && Object.hasOwn(modules, s))
        return {
          shortCircuit: true,
          url: "data:text/javascript," + encodeURIComponent(modules[s]),
        };
      return next(s, c);
    },
  });
  t.after(() => {
    hooks.deregister();
    delete globalThis.__voiceTest;
  });
  let modelMessages;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url.endsWith("transcriptions"))
      return Response.json(
        ++turns === 1
          ? { text: "Halo Koharu", language: "Indonesian" }
          : { text: "おはよう", language: "Japanese" },
      );
    modelMessages = JSON.parse(init.body).messages;
    return Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              ja: "おはよう！",
              id: "Selamat pagi!",
              kana: "おはよう！",
              mood: "play",
            }),
          },
        },
      ],
    });
  });
  await import("../bot/index.js");
  const emit = async (event, ...args) => {
    for (const fn of client.listeners(event)) await fn(...args);
  };
  let phrase = "";
  const cmd = (commandName, id = owner) =>
    emit(Events.InteractionCreate, {
      commandName,
      options: { getString: () => phrase },
      guild,
      guildId,
      user: { id },
      isChatInputCommand: () => true,
      deferReply: async () => {},
      createdTimestamp: Date.now(),
      editReply: async ({ content }) => notes.push(content),
    });
  t.after(() => cmd("keluar"));
  await emit(Events.ClientReady, client);
  assert.ok(registered.includes("dengar") && registered.includes("bahasa"));
  await cmd("masuk", "other");
  assert.equal(plays, 0);
  await cmd("masuk");
  assert.equal(plays, 1);
  assert.equal(stream, null);
  await cmd("dengar");
  assert.ok(stream);
  const packets = [...opusFrames((await clip(1, "id")).subarray(0, 144000))];
  for (const lang of ["Indonesia", "日本語"]) {
    const n = stops,
      before = plays;
    for (const packet of packets) stream.write(packet);
    assert.ok(stops > n);
    for (let i = 0; i < 100 && plays === before; i++) await delay(50);
    assert.equal(plays, before + 1);
    assert.ok(notes.at(-1).includes(lang));
  }
  for (let i = 0; i < 12; i++) {
    phrase = "Cerita ke " + i;
    await cmd("ngobrol");
  }
  phrase = "Tadi pertama kali aku bilang apa?";
  await cmd("ngobrol");
  assert.ok(modelMessages.some((m) => m.content === "Halo Koharu"));
  assert.ok(modelMessages.some((m) => m.content === "おはよう"));
  await cmd("privat");
  assert.ok(stream.destroyed);
  phrase = "Mulai lagi";
  await cmd("ngobrol");
  assert.equal(modelMessages.length, 2);
  await cmd("dengar");
  await cmd("diam");
  assert.ok(stream.destroyed);
  await cmd("dengar");
  await emit(Events.VoiceStateUpdate, {}, { id: "other", guild, channelId: "room" });
  assert.ok(destroyed && stream.destroyed);
  assert.equal(turns, 2);
});
