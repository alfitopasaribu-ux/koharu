// Publish only pinned, public assets. No user messages or API keys are involved.
import { copyFile, readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
const dest = "public/nina-v3/";
const hf =
  "https://huggingface.co/arbo-team/arbotts-nina-v3/resolve/main/arbotts_v3_nina_fp32.";
const assets = [
  ["onnx", "27c8d32d25c6ac85aad9e924533ba3d2fde307f9ac380ec43b47f2027b312e68"],
  ["onnx.json", "47c6130b488d67a73d9e3fe07c46f6909f8eb49973b1eb462b46d3a70474e456"],
];
function verify(data, hash) {
  if (createHash("sha256").update(data).digest("hex") !== hash) throw Error("MODEL");
  return data;
}
async function asset([ext, hash]) {
  const file = dest + "voice." + ext;
  try {
    return verify(await readFile(file), hash);
  } catch {}
  const response = await fetch(hf + ext, {
    credentials: "omit",
    signal: AbortSignal.timeout(65000),
  });
  if (!response.ok) throw Error("MODEL");
  const bytes = verify(Buffer.from(await response.arrayBuffer()), hash);
  await writeFile(file, bytes);
  return bytes;
}
await mkdir(dest, { recursive: true });
const espeak = "node_modules/@echogarden/espeak-ng-emscripten/";
const ort = "node_modules/onnxruntime-web/dist/";
for (const f of ["espeak-ng.js", "espeak-ng.data", "COPYING", "README.md"])
  await copyFile(espeak + f, dest + f);
for (const f of [
  "ort.wasm.min.mjs",
  "ort-wasm-simd-threaded.wasm",
  "ort-wasm-simd-threaded.mjs",
])
  await copyFile(ort + f, dest + f);
for (const a of assets) {
  for (let i = 0; i < 2; i++) {
    try {
      await asset(a);
      break;
    } catch {
      if (i === 1) {
        await rm(dest + "voice." + a[0], { force: true });
        throw Error("Model Nina tidak tersedia atau verifikasi berkas gagal");
      }
    }
  }
}
console.log("Koharu Nina 3 model verified");
