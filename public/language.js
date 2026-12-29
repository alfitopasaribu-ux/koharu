// Re-evaluate every turn. A word quoted in another language should not
// change the language of the surrounding question.
export function languageOf(input, detected = "", previous = "") {
  const text = input.normalize("NFKC").toLowerCase();
  const words = text.match(/[a-z]+/g) || [];
  const indonesian = words.filter((word) =>
    /^(aku|akuh|gue|gua|gw|kamu|km|anda|saya|lo|lu|yang|tidak|gak|nggak|ngga|ga|ini|itu|halo|haii|apa|kapan|siapa|kenapa|bagaimana|gimana|artinya|arti|kenalin|bisa|udah|mau|lagi|aja|juga|kita|ayo|tolong|coba|bilang|banget|makasih|kasih|terima|capek|ngantuk|tidur|hari|pagi|malam|selamat|pulang|temenin|cerita|dong|deh|iya|boleh|sayang|kangen|kabar|bahasa|dalam|jelasin|kak|bantu|pakai|pake|dari|kalo|kalau|keren|bener|main)$/.test(
      word,
    ),
  ).length;
  const japanese = (text.match(/[ぁ-ゖァ-ヺ一-龯々]/gu) || []).length;
  if (
    indonesian >= 2 &&
    (japanese < indonesian * 4 || /\b(arti|artinya|jelasin|terjemahkan)\b/.test(text))
  )
    return "id";
  if (japanese) return "ja";
  if (indonesian) return "id";
  if (
    /\b(konn?ichiwa|konn?ichiwaa|konbanwa|ohayou?|tadaima|oyasumi(nasai)?|arigatou?|gozaimasu|daijoubu|genki|nani|watashi|boku|anata|desu|daisuki|moshi moshi|onegai|hisashiburi|gomen(ne)?|sugoi|sayonara|kawaii|matane|suki da|tsukareta|nemui|hai desu)\b/.test(
      text,
    )
  )
    return "ja";
  if (/^(ja(-jp)?|japanese)$/i.test(detected)) return "ja";
  if (/^(id(-id)?|indonesian|malay|ms)$/i.test(detected)) return "id";
  if (
    /^(hmm+|hm+|ok(e|ay)?|koharu|hai|ah|oh|eh|haha+|hehe+|ya|un)[.!?,\s]*$/i.test(text) &&
    /[ぁ-ゖァ-ヺ一-龯]/u.test(previous)
  )
    return "ja";
  return "id";
}
export function chooseLanguage(text, detected, history, mode = "auto") {
  return ["id", "ja"].includes(mode)
    ? mode
    : languageOf(text, detected, history.at(-1)?.reply);
}
