// Keep the display text intact. Prepare a separate reading for speech engines.
export function reading(text, language) {
  const value = text
    .normalize("NFC")
    .replace(/https?:\/\/\S+/gu, "")
    .replace(/[*_#`<>]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  if (language === "ja") return value.replace(/\bEll\b/gi, "エル");
  return value
    .replace(/\bEll\b/gi, "El")
    .replace(/\b(nggak|ngga|enggak|gak)\b/gi, "nggak")
    .replace(
      /\b(dgn|yg|krn|tdk|bgt|kmu)\b/gi,
      (s) =>
        ({
          dgn: "dengan",
          yg: "yang",
          krn: "karena",
          tdk: "tidak",
          bgt: "banget",
          kmu: "kamu",
        })[s.toLowerCase()],
    )
    .replace(/\b(ha+i|halo|hei|makasih|iya|ya|gimana|kenapa|apa), (El)\b/giu, "$1 $2")
    .replace(/\s+([,.?!])/gu, "$1");
}

export function chunks(text, language, max = language === "ja" ? 78 : 150) {
  const out = [];
  const parts = Array.from(
    new Intl.Segmenter(language, { granularity: "sentence" }).segment(text),
    (v) => v.segment.trim(),
  ).filter(Boolean);
  for (let part of parts) {
    while (part.length > max) {
      const window = part.slice(0, max);
      let index = Math.max(window.lastIndexOf(", "), window.lastIndexOf("、"));
      if (index > max * 0.45) index++;
      else {
        index = window.lastIndexOf(" ");
        if (index < max * 0.45) index = max;
      }
      if (/[\ud800-\udbff]/.test(part[index - 1])) index--;
      out.push(part.slice(0, index).trim());
      part = part.slice(index).trim();
    }
    if (!part) continue;
    const prev = out.at(-1),
      gap = language === "ja" ? "" : " ";
    if (prev && prev.length + part.length + gap.length <= max)
      out[out.length - 1] += gap + part;
    else out.push(part);
  }
  return out;
}
export function voicesFor(list, language) {
  const rank = (v) =>
    (/natural|neural|premium|enhanced|wavenet/i.test(v.name) ? 8 : 0) +
    (/gadis|nanami|kyoko|haruka|ayumi|female|wanita/i.test(v.name) ? 4 : 0) +
    (/google/i.test(v.name) ? 2 : 0) +
    (v.default ? 1 : 0);
  return list
    .filter((v) =>
      (language === "ja" ? /^ja(?:[-_]|$)/i : /^(?:id|in)(?:[-_]|$)/i).test(v.lang),
    )
    .sort((a, b) => rank(b) - rank(a));
}
export function intonation(text, mood) {
  const question = /[?？][”’」"]?$/.test(text);
  const upbeat = mood === "play" || /[!！]$/.test(text);
  const night = mood === "night";
  return {
    pitch: night ? 1.01 : question ? 1.11 : upbeat ? 1.13 : 1.06,
    rate: night ? 0.95 : upbeat ? 1.055 : question ? 1.01 : 1.025,
  };
}
