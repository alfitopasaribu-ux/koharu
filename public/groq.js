import { selectContext } from "./context.js";
import { chooseLanguage } from "./language.js";
import { compose } from "./conversation.js";
export { parseReply } from "./conversation.js";
const base = "https://api.groq.com/openai/v1/";
// A user-owned session key lives only in this closure. Never send it to
// a URL provided by UI, model response, query string or remote redirect.
export function groqSession(apiKey, model = "openai/gpt-oss-20b", relay = false) {
  const active = new AbortController();
  async function viaServer(data, signal) {
    if (!apiKey || active.signal.aborted) throw Error("NO_KEY");
    const r = await fetch("/api/talk", {
      method: "POST",
      mode: "same-origin",
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      headers: {
        "Content-Type": "application/json",
        Authorization: "GroqSession " + apiKey,
      },
      body: JSON.stringify(data),
      signal: AbortSignal.any([
        active.signal,
        AbortSignal.timeout(38000),
        ...(signal ? [signal] : []),
      ]),
    });
    const result = await r.json();
    if (!r.ok) throw Error(result.error || "GROQ");
    return result;
  }
  async function request(route, body, signal) {
    if (!apiKey || active.signal.aborted) throw Error("NO_KEY");
    const json = !(body instanceof FormData);
    const res = await fetch(base + route, {
      method: body ? "POST" : "GET",
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      redirect: "error",
      headers: {
        Authorization: "Bearer " + apiKey,
        ...(json && body ? { "Content-Type": "application/json" } : {}),
      },
      body: !body ? undefined : json ? JSON.stringify(body) : body,
      signal: AbortSignal.any([
        active.signal,
        AbortSignal.timeout(17000),
        ...(signal ? [signal] : []),
      ]),
    });
    if (res.status === 400) {
      const data = await res.json().catch(() => null);
      const code = data?.error?.code;
      if (
        ["content_filter", "content_policy_violation", "safety_violation"].includes(code)
      )
        throw Error("BLOCKED");
      if (code === "context_length_exceeded") throw Error("CONTEXT");
      throw Error(route === "audio/transcriptions" ? "AUDIO" : "REQUEST");
    }
    if (!res.ok)
      throw Error(
        res.status === 429
          ? "RATE"
          : res.status === 401
            ? "KEY"
            : res.status === 403
              ? "DENIED"
              : "GROQ",
      );
    return res.json();
  }
  async function reply(
    text,
    history = [],
    signal,
    mood = "auto",
    detected = "",
    mode = "auto",
    translate = true,
  ) {
    const language = chooseLanguage(text, detected, history, mode);
    const { recent, archive } = selectContext(history, text);
    return compose(request, {
      model,
      language,
      translate,
      text,
      history,
      recent,
      archive,
      mood,
      signal,
    });
  }
  async function recognize(bytes, signal, mime = "audio/wav", language = "auto") {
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
    if (["id", "ja"].includes(language)) form.append("language", language);
    const data = await request("audio/transcriptions", form, signal);
    if (data.segments?.length && data.segments.every((s) => s.no_speech_prob > 0.65))
      return { text: "", detected: "" };
    return { text: data.text?.trim().slice(0, 600) || "", detected: data.language || "" };
  }

  return {
    async check(signal) {
      if (relay) {
        const result = await viaServer({ action: "check" }, signal);
        if (result.ready !== true) throw Error("GROQ");
        return;
      }
      const data = await request("models", null, signal);
      if (!Array.isArray(data.data)) throw Error("GROQ");
      const available = new Set(data.data.map((item) => item.id));
      if (!available.has(model)) throw Error("MODEL");
      if (!available.has("whisper-large-v3-turbo")) throw Error("WHISPER");
    },
    async talk({ text, record, history = [], signal, mood, language, translate = true }) {
      let detected = "";
      if (relay) {
        if (record) {
          ({ text, detected } = await viaServer(
            { action: "transcribe", ...record, language },
            signal,
          ));
        }
        const { archive, recent } = selectContext(history, text);
        return viaServer(
          {
            action: "chat",
            text,
            detected,
            history: [...archive, ...recent],
            mood,
            language,
            translate,
          },
          signal,
        );
      }
      if (record) {
        const bytes = Uint8Array.from(atob(record.audio), (ch) => ch.charCodeAt(0));
        ({ text, detected } = await recognize(bytes, signal, record.mime, language));
      }
      if (!text?.trim()) throw Error("LENGTH");
      signal?.throwIfAborted();
      const answer = await reply(
        text,
        history,
        signal,
        mood,
        detected,
        language,
        translate,
      );
      return { text, answer };
    },
    close() {
      apiKey = "";
      active.abort();
    },
    reply,
    recognize,
  };
}
