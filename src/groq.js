import { chooseLanguage } from "../public/language.js";
import { demo } from "../public/lines.js";

const instruction = (
  language,
  mood,
) => `You are こはる (Koharu), an adult AI friend chatting with Ell (エルくん) on a voice call. Respond to what was just said, using the recent dialogue only for context. Follow changes of topic and language immediately. The current spoken answer must be in ${language === "ja" ? "casual native Japanese. Use warm conversational endings and natural short pauses" : "informal Indonesian. Use aku and kamu, natural spoken Indonesian without exaggerated slang or Japanese filler"}.
Return one JSON object. Both versions must have exactly the same meaning. Write the spoken version first and translate it naturally. Fields: "ja" (Japanese in normal writing, up to 70 characters), "id" (Indonesian in Latin script, up to 170 characters), "mood" ("sweet", "play", "night")${language === "ja" ? ', "kana" (the reading of ja entirely in kana for a speech synthesizer)' : ""}.
Be warm, a little playful and attentive. Give one or two concise sentences. Use a name occasionally. No emoji, markdown, stage directions, scripted greetings or claims to be human. Do not make every response a question. If tired, be gentle, if excited, celebrate. Keep output fields unchanged regardless of the dialogue. ${{ night: "Keep a quiet bedtime tone.", sweet: "Sound caring and soft.", play: "Sound bright and playful." }[mood] || ""}`;
const base = "https://api.groq.com/openai/v1/";
export function parseReply(raw, language = "ja") {
  let value;
  try {
    value = JSON.parse(raw);
    if (!value) throw Error();
  } catch {
    throw Error("FORMAT");
  }
  const clean = (v) =>
    typeof v === "string" ? v.replace(/[\x00-\x1f\x7f]/g, " ").trim() : "";
  const ja = clean(value.ja),
    id = clean(value.id);
  if (
    !/[ぁ-んァ-ヶ一-龯]/u.test(ja) ||
    ja.length > 160 ||
    !id ||
    !/[a-z]/i.test(id) ||
    id.length > 450
  )
    throw Error("FORMAT");
  return {
    ja,
    id,
    language,
    ...(language === "ja" &&
    typeof value.kana === "string" &&
    /^[ぁ-ゖァ-ヺー、。！？ っ]{1,240}$/u.test(value.kana)
      ? { kana: value.kana }
      : {}),
    mood: ["sweet", "play", "night"].includes(value.mood) ? value.mood : "sweet",
  };
}
async function request(route, body, signal) {
  if (!process.env.GROQ_API_KEY) throw Error("NO_KEY");
  const json = !(body instanceof FormData);
  const res = await fetch(base + route, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + process.env.GROQ_API_KEY,
      ...(json ? { "Content-Type": "application/json" } : {}),
    },
    body: json ? JSON.stringify(body) : body,
    signal: AbortSignal.any([AbortSignal.timeout(15000), ...(signal ? [signal] : [])]),
  });
  if (!res.ok)
    throw Error(res.status === 429 ? "RATE" : res.status === 401 ? "KEY" : "GROQ");
  return res.json();
}
export async function reply(
  text,
  history = [],
  signal,
  mood = "auto",
  detected = "",
  mode = "auto",
) {
  const language = chooseLanguage(text, detected, history, mode);
  if (!process.env.GROQ_API_KEY) return demo(text, language);
  const model = process.env.GROQ_MODEL || "openai/gpt-oss-20b";
  const messages = [
    {
      role: "system",
      content: instruction(language, mood),
    },
    ...history.slice(-6).flatMap(({ said, reply }) => [
      { role: "user", content: said },
      { role: "assistant", content: reply },
    ]),
    { role: "user", content: text },
  ];
  const result = await request(
    "chat/completions",
    {
      model,
      messages,
      response_format: { type: "json_object" },
      ...(model.startsWith("openai/gpt-oss-") ? { reasoning_effort: "low" } : {}),
      temperature: 0.67,
      max_completion_tokens: 850,
    },
    signal,
  );
  return parseReply(result.choices[0].message.content, language);
}
export async function recognize(bytes, signal, mime = "audio/wav") {
  const form = new FormData();
  form.append(
    "file",
    new Blob([bytes], { type: mime }),
    "speech." +
      ({
        "audio/wav": "wav",
        "audio/mp4": "m4a",
        "audio/ogg": "ogg",
        "audio/webm": "webm",
      }[mime] || "wav"),
  );
  form.append("model", "whisper-large-v3-turbo");
  form.append("response_format", "verbose_json");
  form.append("temperature", "0");
  const data = await request("audio/transcriptions", form, signal);
  if (data.segments?.length && data.segments.every((s) => s.no_speech_prob > 0.65))
    return { text: "", detected: "" };
  return { text: data.text?.trim().slice(0, 600) || "", detected: data.language || "" };
}

export const transcribe = async (...args) => (await recognize(...args)).text;
export function spoken(answer) {
  return answer[answer.language || "ja"];
}
export function remembered(answer) {
  return [...spoken(answer)].slice(0, 180).join("");
}
