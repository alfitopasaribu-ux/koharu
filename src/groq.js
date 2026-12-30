import { chooseLanguage } from "../public/language.js";
import { demo } from "../public/lines.js";
import { groqSession } from "../public/groq.js";
export { parseReply } from "../public/groq.js";

const client = () =>
  groqSession(process.env.GROQ_API_KEY, process.env.GROQ_MODEL || undefined);
export async function reply(
  text,
  history = [],
  signal,
  mood = "auto",
  detected = "",
  mode = "auto",
  translate = true,
) {
  if (!process.env.GROQ_API_KEY)
    return demo(text, chooseLanguage(text, detected, history, mode));
  return client().reply(text, history, signal, mood, detected, mode, translate);
}
export const recognize = (...args) => client().recognize(...args);
export const transcribe = async (...args) => (await recognize(...args)).text;
export function spoken(answer) {
  return answer[answer.language || "ja"];
}
export function remembered(answer) {
  return spoken(answer);
}
