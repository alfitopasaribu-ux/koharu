// Keep the session transcript in RAM. Select a bounded prompt separately, so a
// quiet detail can become relevant again hours after it leaves the recent window.
const segmenter = new Intl.Segmenter("ja", { granularity: "word" });
const skip = new Set(
  "aku akuh gue gua gw saya kamu lo lu ell koharu aku bisa yang dan dari dengan ke ada nggak ga gak ini itu ya di yg sih dong deh aja kalau banget apa gimana kapan siapa mana ceritain cerita lagi tentang dong yuk ingat inget kita tadi dulu waktu pernah bilang jadi kan terus lalu udah sudah mau coba tolong masih iya kok juga sama lah nih tapi sekarang sebelumnya lanjut lanjutin kelanjutannya bahas bahasan ngobrol itu gimana lanjutkan lanjutin terusin yuk さっき しよう 続き 話 それ です ます から これ あり ねえ どう あれ いる ある 私 僕 こと だっ だよ そう だね し た して 何 こはる".split(
    " ",
  ),
);
const aliases = [
  ["skripsi", "tesis", "卒論", "卒業論文", "tugas akhir", "thesis"],
  ["sidang", "ujian", "試験", "審査", "発表"],
  ["jadwal", "予定", "日程", "スケジュール"],
  ["kucing", "neko", "猫", "ネコ"],
  ["anjing", "犬", "inu"],
  ["teman", "sahabat", "temen", "友達", "友人"],
  ["nama", "名前", "なまえ"],
  ["musik", "lagu", "音楽", "曲"],
  ["ulang tahun", "ultah", "誕生日"],
  ["favorit", "kesukaan", "お気に入り"],
  ["liburan", "旅行", "jalan jalan"],
  ["kerja", "仕事"],
  ["kuliah", "大学", "kampus"],
  ["makan", "makanan", "食べ物", "ご飯"],
  ["game", "ゲーム"],
  ["tidur", "睡眠"],
];
export function termsFor(value) {
  const s = value.normalize("NFKC").toLowerCase();
  const words = new Set();
  for (const { segment, isWordLike } of segmenter.segment(s)) {
    if (!isWordLike || skip.has(segment) || segment.length > 44) continue;
    if (segment.length < 2 && !/\p{Script=Han}/u.test(segment)) continue;
    words.add(segment);
    if (/^[a-z]{4,}(ku|mu|nya)$/.test(segment))
      words.add(segment.replace(/(ku|mu|nya)$/, ""));
  }
  const keys = [];
  for (const group of aliases) {
    if (group.some((w) => words.has(w) || (/[ぁ-龯 ]/u.test(w) && s.includes(w))))
      keys.push(group[0]);
  }
  return [...new Set([...keys, ...words])].slice(0, 48);
}
const isUpdate = (s) =>
  /\b(koreksi|ralat|berubah|diundur|diganti|ganti|bukan|maksudku|maksudnya|salah|pindah|ternyata|jadinya|seharusnya)\b|訂正|間違|じゃなく|変更|やっぱり|違う|延期/i.test(
    s,
  );
const isContinuation = (s) =>
  /^(terus|lanjut|lalu|gimana|habis itu|trus|nah|dia|itu|tadi|kalau gitu|yang tadi|kalo gitu)\b|^(それ|続き|さっき|その|じゃあ|で、)/i.test(
    s.trim(),
  );

export function cleanHints(value) {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(
      value
        .filter((w) => typeof w === "string")
        .map((w) => w.trim())
        .filter((w) => w && w.length <= 40 && !/[\u0000-\u001F<>]/.test(w)),
    ),
  ].slice(0, 6);
}
export function makeTurn(said, answer, previous) {
  const reply = answer[answer.language || "ja"];
  const correction = isUpdate(said) || answer.kind === "update";
  const tags = cleanHints(answer.topics);
  if (previous && (correction || (isContinuation(said) && !termsFor(said).length))) {
    tags.splice(3, 0, ...termsFor(previous.said).slice(0, 3), ...(previous.topics || []));
  }
  return {
    said,
    reply,
    topics: cleanHints(tags),
    kind: correction ? "update" : answer.kind === "open" ? "open" : "chat",
  };
}
const keyCache = new WeakMap();
export function turnKeys(t) {
  if (!keyCache.has(t))
    keyCache.set(t, termsFor([...(t.topics || []), t.said, t.reply].join(" ")));
  return keyCache.get(t);
}
export function queryKeys(text, previous) {
  const current = termsFor(text);
  if (previous && (!current.length || isUpdate(text)))
    return [...new Set([...current, ...turnKeys(previous).slice(0, 10)])];
  return current;
}

export function validHistory(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (t) =>
        t &&
        typeof t.said === "string" &&
        typeof t.reply === "string" &&
        t.said.trim() &&
        t.reply.trim() &&
        t.said.length <= 600 &&
        t.reply.length <= 4000,
    )
    .map((t) => ({
      said: t.said,
      reply: t.reply,
      topics: cleanHints(t.topics),
      kind: ["open", "update"].includes(t.kind) ? t.kind : "chat",
    }));
}
const cost = (t) => 32 + t.said.length + t.reply.length;
export function selectContext(history, text) {
  const keys = new Set(queryKeys(text, history.at(-1)));
  const openEnded = termsFor(text).length === 0;
  const resume =
    /\b(lanjut(kan|in)?|sambung|terusin|kelanjutan(nya)?|belum selesai|balik ke topik|belum kelar)\b|続き|再開|さっきの話/i.test(
      text,
    );
  const recent = [];
  let i = history.length - 1,
    budget = Math.max(3900, history.length ? cost(history.at(-1)) : 0);
  for (; i >= 0 && cost(history[i]) <= budget && recent.length < 30; i--) {
    recent.unshift(history[i]);
    budget -= cost(history[i]);
  }
  if (i < 0) return { recent, archive: [] };
  // Newer corrections outrank a stale fact. Preserve nearby turns when an
  // otherwise ambiguous answer (e.g. "Bukan, hari Jumat") updates that fact.
  const rank = [];
  const recallFirst = /\b(awal|pertama|mulanya)\b|最初|初めて/i.test(text);
  for (let n = 0; n <= i; n++) {
    const t = history[n];
    const hits = turnKeys(t).filter((w) => keys.has(w)).length;
    const score =
      hits * 12 +
      ((hits || openEnded) && t.kind === "update"
        ? 7
        : openEnded && t.kind === "open"
          ? 3
          : 0) +
      (recallFirst && n === 0 ? 60 : 0) +
      (resume && t.kind === "open" ? 50 : 0);
    if (score > 0) rank.push({ n, score });
  }
  rank.sort((a, b) => b.score - a.score || b.n - a.n);
  budget = 3100;
  const picked = new Set();
  function add(n) {
    if (n < 0 || n > i || picked.has(n) || cost(history[n]) > budget || picked.size >= 14)
      return;
    picked.add(n);
    budget -= cost(history[n]);
  }
  for (const { n, score } of rank) {
    add(n);
    if (score >= 12 && history[n + 1]?.kind === "update") add(n + 1);
    if (score >= 12 && history[n].kind === "update") add(n - 1);
  }
  for (const { n, score } of rank)
    if (
      score >= 12 &&
      history[n].kind !== "update" &&
      history[n + 1] &&
      isContinuation(history[n + 1].said)
    )
      add(n + 1);
  const archive = [...picked].sort((a, b) => a - b).map((n) => history[n]);
  return { recent, archive };
}
