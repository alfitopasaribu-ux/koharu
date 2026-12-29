import { languageOf } from "./language.js";
// Independent prerecorded cues, paired with bilingual captions.
export const cues = [
  {
    ja: "あっ、エルくん！おかえり。今日もおつかれさま。",
    id: "Ah, Ell-kun! Selamat pulang. Hari ini sudah kerja keras, ya.",
    mood: "sweet",
    clip: 1,
  },
  {
    ja: "えへへ、呼んだ？こはるだよ。今日はどんな一日だった？",
    id: "Hehe, panggil aku? Ini Koharu. Gimana harimu tadi?",
    mood: "play",
    clip: 2,
  },
  {
    ja: "うん、よく頑張ったね。ちょっと、ひと休みしよっか。",
    id: "Kamu sudah berusaha keras. Kita istirahat sebentar, yuk.",
    mood: "sweet",
    clip: 3,
  },
  {
    ja: "えっ、ほんと？やったあ！ねえ、もっと聞かせて！",
    id: "Eh, beneran? Hore! Cerita lagi, dong!",
    mood: "play",
    clip: 4,
  },
  {
    ja: "もう眠いの？ふふっ、おやすみ、エルくん。いい夢見てね。",
    id: "Sudah ngantuk? Hehe, selamat tidur, Ell-kun. Mimpi indah, ya.",
    mood: "night",
    clip: 5,
  },
];
export const greetings = {
  ja: cues.map((c) => ({ ...c, language: "ja" })),
  id: [
    [
      "Ah, Ell! Selamat pulang. Hari ini udah kerja keras, ya?",
      "あっ、エルくん！おかえり。今日もおつかれさま。",
    ],
    [
      "Hehe, manggil aku? Ini Koharu. Gimana harimu tadi?",
      "えへへ、呼んだ？こはるだよ。今日はどんな一日だった？",
    ],
    ["Kita istirahat sebentar, yuk.", "ちょっと、ひと休みしよっか。"],
    [
      "Eh, beneran? Hore! Cerita lagi, dong!",
      "えっ、ほんと？やったあ！ねえ、もっと聞かせて！",
    ],
    ["Udah ngantuk? Hehe, mimpi indah, ya.", "もう眠いの？ふふっ、いい夢見てね。"],
  ].map(([id, ja], i) => ({ id, ja, language: "id", mood: cues[i].mood, clip: i + 1 })),
};
export const clipName = (n, language) => (language === "id" ? "id" : "") + n + ".mp3";
export function demo(input, language = languageOf(input)) {
  const cues = greetings[language];
  const s = input.toLowerCase();
  if (/tidur|malam|ngantuk|bobo|おやすみ|眠|oyasumi|good night/.test(s)) return cues[4];
  if (/cap[eé]|lelah|sedih|susah|sakit|pusing|berat|stres|疲|つかれ|つらい|休憩/.test(s))
    return cues[2];
  if (
    /berhasil|hepi|as[iy]k|kabar (baik|bagus)|sen[ae]ng|lulus|menang|akhirnya|suka|嬉|やった|合格/.test(
      s,
    )
  )
    return cues[3];
  if (/pulang|sampai|balik|ただいま|tadaima/.test(s)) return cues[0];
  return cues[1];
}
