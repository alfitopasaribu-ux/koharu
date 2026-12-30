import { chunks, reading } from "./voice.js";

// Voice inference runs in a single worker. Only the sentence to be spoken
// crosses the worker boundary. The worker never receives the session key.
let worker,
  boot,
  ctx,
  source,
  finish,
  serial = 0;
const jobs = new Map();
function resolveJob(id, error, value) {
  const job = jobs.get(id);
  if (!job) return;
  clearTimeout(job.timer);
  jobs.delete(id);
  if (error) job.reject(Error("NINA"));
  else job.resolve(value);
}
function job(id, timeout) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolveJob(id, true), timeout);
    jobs.set(id, { resolve, reject, timer });
  });
}
export function cancelNina() {
  if (source) {
    source.onended = null;
    source.stop();
    source.disconnect();
    source = null;
  }
  finish?.();
  finish = null;
  for (const id of jobs.keys()) if (id !== 0) resolveJob(id, true);
}
export function closeNina() {
  cancelNina();
  resolveJob(0, true);
  worker?.terminate();
  worker = null;
  boot = null;
  if (ctx) void ctx.close().catch(() => {});
  ctx = null;
}
export function prepareNina() {
  if (!ctx || ctx.state === "closed")
    ctx = new AudioContext({ latencyHint: "interactive" });
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  if (boot) return boot;
  const next = new Worker("/nina-worker.js", { type: "module" });
  worker = next;
  boot = job(0, 120000);
  next.onmessage = ({ data }) => {
    if (worker === next) resolveJob(data.id || 0, !!data.error, data.pcm);
  };
  next.onerror = () => {
    if (worker === next) closeNina();
  };
  return boot;
}
function render(text, mood) {
  const id = ++serial;
  const promise = job(id, 24000);
  worker.postMessage({ text, mood, id });
  return promise;
}
async function output(pcm, volume, speed, mood) {
  const buffer = ctx.createBuffer(1, pcm.length, 22050);
  buffer.copyToChannel(pcm, 0);
  const gain = ctx.createGain();
  gain.gain.value = volume;
  const node = ctx.createBufferSource();
  source = node;
  node.buffer = buffer;
  node.playbackRate.value =
    speed * (mood === "night" ? 1.015 : mood === "play" ? 1.068 : 1.05);
  node.connect(gain).connect(ctx.destination);
  await new Promise((resolve) => {
    node.onended = finish = resolve;
    node.start();
  });
  node.disconnect();
  gain.disconnect();
  if (source === node) {
    source = null;
    finish = null;
  }
}
export async function speakNina(text, mood, live, onStart, volume, speed) {
  const parts = chunks(reading(text, "id"), "id", 95);
  if (!parts.length) throw Error("EMPTY");
  await prepareNina();
  if (!live()) return;
  if (ctx?.state !== "running") throw Error("AUDIO");
  // Prepare one sentence ahead so speech can start before the full reply renders.
  let next = render(parts[0], mood);
  for (let i = 0; i < parts.length; i++) {
    const pcm = await next;
    if (!live()) return;
    if (!pcm) throw Error("AUDIO");
    if (i + 1 < parts.length) next = render(parts[i + 1], mood).catch(() => null);
    if (!i) onStart();
    await output(pcm, volume(), speed(), mood);
    if (!live()) return;
  }
}
