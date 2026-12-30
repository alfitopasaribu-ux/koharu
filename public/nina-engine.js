// Piper-compatible Indonesian model. Only phonetic symbols reach inference.
export function phonemes(text, engine) {
  const units = text
    .normalize("NFC")
    .replace(/([a-z])-([a-z])/gi, "$1 $2")
    .replace(/[“”"«»]/gu, "")
    .replace(/[—–…]/gu, ", ")
    .split(/([.,?!:;]+)/u);
  let ipa = "";
  for (let i = 0; i < units.length; i += 2) {
    const part = units[i].trim();
    if (!part) continue;
    const sounds = engine
      .synthesize_and_get_phonemes(part, () => false)
      .replace(/_/gu, "")
      .replace(/\([a-z-]+\)/gu, "")
      .replace(/\s+/gu, " ")
      .trim();
    if (!sounds) continue;
    ipa += (ipa ? " " : "") + sounds + (units[i + 1]?.[0] || "");
  }
  if (!ipa) throw Error("EMPTY");
  ipa = ipa
    .split(" ")
    .map((word) => {
      const [token, punct] = [
        word.replace(/[?.,!:;]$/, ""),
        word.match(/[?.,!:;]$/)?.[0] || "",
      ];
      const lexicon = {
        bˈɛrat: "bərˈat",
        dʒˈɛpaŋ: "dʒəpˈaŋ",
        pˈɛlan: "pəlˈan",
        kəbˌɛranˈian: "kəbəranˈian",
        tˈɛmpat: "təmpˈat",
      };
      return (Object.hasOwn(lexicon, token) ? lexicon[token] : token) + punct;
    })
    .join(" ");
  return /[.?!]$/u.test(ipa) ? ipa : ipa + ".";
}
export function phonemeIds(ipa, map) {
  const ids = [...map["^"], ...map._];
  for (const symbol of ipa.normalize("NFD")) {
    if (!Object.hasOwn(map, symbol)) continue;
    ids.push(...map[symbol], ...map._);
  }
  ids.push(...map["$"]);
  if (ids.length < 5 || ids.length > 760) throw Error("PHONEMES");
  return BigInt64Array.from(ids, BigInt);
}
export async function infer(ort, session, config, engine, text, mood) {
  const ipa = phonemes(text, engine);
  const ids = phonemeIds(ipa, config.phoneme_id_map);
  const length = mood === "night" ? 1.09 : mood === "play" ? 1.0 : 1.035;
  const input = {
    input: new ort.Tensor("int64", ids, [1, ids.length]),
    input_lengths: new ort.Tensor("int64", BigInt64Array.of(BigInt(ids.length)), [1]),
    scales: new ort.Tensor("float32", Float32Array.of(0.45, length, 0.65), [3]),
  };
  const { output } = await session.run(input);
  const pcm = output.data.slice();
  output.dispose();
  if (!pcm.length || pcm.length > 22050 * 40) throw Error("AUDIO");
  let peak = 0.05;
  for (const v of pcm) peak = Math.max(peak, Math.abs(v));
  if (!Number.isFinite(peak) || peak <= 0.05) throw Error("SILENCE");
  for (let i = 0; i < pcm.length; i++)
    pcm[i] *= (0.91 / peak) * Math.min(1, i / 132, (pcm.length - 1 - i) / 132);
  return pcm;
}
