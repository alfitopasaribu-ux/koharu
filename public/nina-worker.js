import * as ort from "./nina-v3/ort.wasm.min.mjs";
import synth from "./nina-v3/espeak-ng.js";
import { infer } from "./nina-engine.js";
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL("./nina-v3/", self.location.href).href;
ort.env.wasm.proxy = false;
const file = async (name) => {
  const res = await fetch("./nina-v3/voice." + name, {
    credentials: "omit",
    redirect: "error",
  });
  if (!res.ok) throw Error("MISSING");
  return res;
};
let engine, model, config;
async function boot() {
  const [pkg, bytes, meta] = await Promise.all([
    synth(),
    file("onnx").then((r) => r.arrayBuffer()),
    file("onnx.json").then((r) => r.json()),
  ]);
  config = meta;
  engine = new pkg.eSpeakNGWorker();
  if (engine.set_voice("id") !== 0) throw Error("VOICE");
  model = await ort.InferenceSession.create(new Uint8Array(bytes), {
    executionProviders: ["wasm"],
    graphOptimizationLevel: "all",
  });
  postMessage({ ready: true });
}
boot().catch(() => postMessage({ error: true }));
self.onmessage = async ({ data: { id, text, mood } }) => {
  try {
    if (!model || !text || text.length > 160) throw Error("INVALID");
    const pcm = await infer(ort, model, config, engine, text, mood);
    postMessage({ id, pcm }, [pcm.buffer]);
  } catch {
    postMessage({ id, error: true });
  }
};
