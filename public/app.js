import { chunks, reading, voicesFor, intonation } from "./voice.js";
import { cancelNina, closeNina, prepareNina, speakNina } from "./nina.js";
import { groqSession } from "./groq.js";
import { makeTurn, selectContext } from "./context.js";
import { greetings, demo, clipName } from "./lines.js";
import { chooseLanguage } from "./language.js";
import { createCall } from "./call.js";
const $ = (id) => document.getElementById(id);
const el = (tag, cls = "", txt = "") => {
  const n = document.createElement(tag);
  n.className = cls;
  n.textContent = txt;
  return n;
};
const icon = (name) => '<svg aria-hidden="true"><use href="#' + name + '"/></svg>';
const titles = [
  "Selamat pulang",
  "Koharu di sini",
  "Istirahat dulu",
  "Kabar baik",
  "Selamat tidur",
];
const sounds = Object.fromEntries(
  ["ja", "id"].map((lang) => [
    lang,
    greetings[lang].map((c) => {
      const a = new Audio("/" + clipName(c.clip, lang));
      a.preload = "auto";
      return a;
    }),
  ]),
);
let selectedLang = "id",
  call = null;
const callState = (msg) => {
  if (call) $("callState").textContent = msg;
};

const bars = Array.from({ length: 43 }, (_, i) => {
  const b = el("b");
  b.style.setProperty(
    "--h",
    Math.round(5 + Math.abs(Math.sin(i * 1.31) * Math.cos(i * 0.26)) * 28) + "px",
  );
  b.style.setProperty("--d", -i * 0.135 + "s");
  $("bars").append(b);
  return b;
});
const talkLog = $("log"),
  input = $("text");
let active = null,
  seq = 0,
  selected = 0,
  history = [],
  access = "",
  pending,
  recording;
let personal = null,
  connecting = null,
  requestedVoice = false,
  configVersion = 0,
  relayed = false;
let config = { live: false, configured: false, local: false, storage: false };
let nina = false,
  loadingNina = false,
  voiceVersion = 0;
let retryText = "";
const sample = new Audio();
sample.preload = "none";
function clearRetry() {
  retryText = "";
  $("retry").hidden = true;
}
const status = (msg) => ($("status").textContent = msg);
const soundLevel = () => Number($("vol").value) / 100;
const speed = () => Number($("speed").value) / 100;
const stamp = (d) => "0:" + String(Math.ceil(d || 0)).padStart(2, "0");
function progress(a) {
  if (!a || a !== active) return;
  $("dur").textContent = stamp(a.duration - a.currentTime);
  bars.forEach((b, i) =>
    b.classList.toggle("past", i < (bars.length * a.currentTime) / a.duration),
  );
}
function showPlayer(playing) {
  $("playBtn").innerHTML = icon(playing ? "pause" : "play");
  $("playBtn").setAttribute("aria-label", playing ? "Hentikan suara" : "Putar sapaan");
  document.body.classList.toggle("playing", playing);
  call?.playback(playing);
  callState(playing ? "Koharu bicara · boleh disela" : "Mendengarkan…");
  $("now").textContent = playing
    ? "Sedang berbicara"
    : selectedLang === "ja"
      ? "Sapaan Jepang"
      : "Sapaan Indonesia";
  if (!playing) {
    bars.forEach((b) => b.classList.remove("past"));
    $("dur").textContent = stamp(
      sounds[selectedLang][selected].duration ||
        (selectedLang === "id"
          ? [5.28, 5.21, 1.7, 4.42, 3.79]
          : [4.33, 4.69, 4.6, 4.55, 5.11])[selected],
    );
  }
}
function stop() {
  seq++;
  cancelNina();
  if (!sample.paused) {
    sample.pause();
    sample.currentTime = 0;
  }
  $("sample").querySelector("span").textContent = "Dengarkan Nina";
  if (active) {
    active.pause();
    active.currentTime = 0;
    if (active.src.startsWith("blob:")) URL.revokeObjectURL(active.src);
    active = null;
  }
  window.speechSynthesis?.cancel();
  showPlayer(false);
}
function pick(index, lang = selectedLang) {
  selectedLang = lang;
  for (const key of ["id", "ja"])
    $(key + "Btn").setAttribute("aria-pressed", String(key === $("language").value));
  selected = (index + 5) % 5;
  $("count").textContent = "0" + (selected + 1);
  $("title").textContent = titles[selected];
  showPlayer(false);
}
function audioPlay(a, n) {
  active = a;
  a.volume = soundLevel();
  a.playbackRate = speed();
  a.currentTime = 0;
  a.onended = () => {
    if (n === seq) stop();
  };
  a.ontimeupdate = () => progress(a);
  showPlayer(true);
  a.play().catch(() => {
    if (n === seq) {
      stop();
      status("Tekan putar untuk mendengarkan suara.");
    }
  });
}
async function play(cue) {
  stop();
  status("");
  const n = seq;
  const lang = cue.language || "ja";
  if (cue.clip) {
    pick(cue.clip - 1, lang);
    audioPlay(sounds[lang][selected], n);
    return;
  }
  const mood = $("style").value === "auto" ? cue.mood : $("style").value;
  if (config.local && !personal && lang === "ja" && cue.ja.length <= 500) {
    try {
      const r = await fetch("/api/talk", {
        ...post({ action: "voice", ja: cue.ja, mood }),
        signal: AbortSignal.timeout(18000),
      });
      if (!r.ok) throw Error();
      const data = await r.blob();
      if (n === seq) {
        audioPlay(new Audio(URL.createObjectURL(data)), n);
        status("VOICEVOX:雨晴はう");
      }
      return;
    } catch {
      if (n !== seq) return;
    }
  }
  if (lang === "id" && nina) {
    let started = false;
    status("Nina menyiapkan suara…");
    try {
      await speakNina(
        cue.id,
        mood,
        () => seq === n,
        () => {
          started = true;
          status("");
          showPlayer(true);
        },
        soundLevel,
        speed,
      );
      if (n === seq) stop();
      return;
    } catch {
      if (n !== seq) return;
      disableNina();
      if (started) {
        stop();
        status(
          "Suara Nina terhenti. Tekan Dengarkan untuk memutar ulang dengan suara perangkat.",
        );
        return;
      }
      status("Nina belum siap. Memakai suara perangkat.");
    }
  }
  const speech = window.speechSynthesis;
  const label = lang === "ja" ? "Jepang" : "Indonesia";
  if (!speech || !window.SpeechSynthesisUtterance) {
    status(
      "Suara " +
        label +
        " belum tersedia." +
        (lang === "id" ? " Coba Nina lewat tombol Suara." : ""),
    );
    return;
  }
  const all = speech.getVoices();
  const voice = voicesFor(all, lang)[0];
  if (!voice && all.length) {
    status(
      lang === "id"
        ? "Suara Indonesia belum terpasang. Pilih Suara lalu aktifkan Nina."
        : "Pasang suara Jepang di perangkat untuk mendengar jawaban.",
    );
    return;
  }
  const parts = chunks(reading(cue[lang], lang), lang);
  function speakPart(i) {
    if (n !== seq) return;
    if (i === parts.length) {
      stop();
      return;
    }
    const line = new SpeechSynthesisUtterance(parts[i]);
    if (voice) line.voice = voice;
    line.lang = voice?.lang || (lang === "ja" ? "ja-JP" : "id-ID");
    line.volume = soundLevel();
    const tone = intonation(parts[i], mood);
    line.pitch = tone.pitch;
    line.rate = speed() * tone.rate;
    line.onend = () => speakPart(i + 1);
    line.onerror = () => {
      if (seq === n) {
        stop();
        status(
          "Suara " +
            label +
            " perangkat belum tersedia." +
            (lang === "id" ? " Coba Nina di pilihan Suara." : ""),
        );
      }
    };
    speech.speak(line);
  }
  showPlayer(true);
  speakPart(0);
}
function disableNina() {
  voiceVersion++;
  nina = loadingNina = false;
  closeNina();
  $("toneName").textContent = "Suara";
  $("loadNina").textContent = "Aktifkan Nina";
  $("loadNina").disabled = false;
  $("deviceVoice").hidden = true;
  $("toneStatus").textContent = "";
}
function chooseLanguageMode(lang) {
  if (!["id", "ja", "auto"].includes(lang)) return;
  const busy = !!pending;
  pending?.abort();
  stop();
  $("language").value = lang;
  for (const button of document.querySelectorAll("[data-lang]"))
    button.setAttribute("aria-pressed", String(button.dataset.lang === lang));
  const spoken =
    lang === "auto"
      ? (history.at(-1)?.reply && chooseLanguage(history.at(-1).reply, "", [])) || "id"
      : lang;
  pick(selected, spoken);
  if (!config.live) {
    talkLog.replaceChildren();
    add(greetings[spoken][selected]);
  }
  status(busy ? "Bahasa diganti. Silakan kirim ulang pesan terakhir." : "");
}
for (const button of document.querySelectorAll("[data-lang]"))
  button.onclick = () => chooseLanguageMode(button.dataset.lang);
$("language").onchange = () => chooseLanguageMode($("language").value);
$("deviceVoice").hidden = true;
$("deviceVoice").onclick = () => {
  stop();
  disableNina();
  $("toneDialog").close();
  status("Memakai suara perangkat.");
};
$("sample").onclick = async () => {
  const wasPlaying = !sample.paused;
  stop();
  if (wasPlaying) return;
  sample.src = "/nina.mp3";
  sample.volume = soundLevel();
  $("sample").querySelector("span").textContent = "Hentikan contoh";
  sample.onended = () => stop();
  try {
    await sample.play();
  } catch {
    stop();
    $("toneStatus").textContent = "Contoh belum bisa diputar.";
  }
};
$("toneDialog").onclose = () => {
  if (!sample.paused) stop();
};
$("loadNina").onclick = async () => {
  if (loadingNina || nina) return;
  stop();
  const version = ++voiceVersion;
  loadingNina = true;
  $("deviceVoice").hidden = false;
  $("toneName").textContent = "Memuat";
  $("loadNina").disabled = true;
  $("loadNina").textContent = "Menyiapkan Nina…";
  $("toneStatus").textContent =
    "Saat unduhan berjalan, kamu tetap bisa memakai suara perangkat.";
  try {
    await prepareNina();
    if (version !== voiceVersion) return;
    loadingNina = false;
    nina = true;
    $("toneName").textContent = "Nina";
    $("loadNina").textContent = "Nina aktif";
    $("toneStatus").textContent =
      "Nina siap membacakan balasan Indonesia. Tutup panel ini untuk ngobrol.";
  } catch {
    if (version !== voiceVersion) return;
    disableNina();
    $("toneStatus").textContent =
      "Model belum bisa dimuat. Coba lagi dengan Wi-Fi atau gunakan suara perangkat.";
  }
};
function add(answer) {
  const row = el("article", "row"),
    avatar = el("img"),
    col = el("div"),
    head = el("div", "rowHead", "Koharu"),
    bubble = el("div", "bubble");
  avatar.src = "/koharu.webp";
  avatar.alt = "";
  head.append(
    el(
      "time",
      "",
      new Date().toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    ),
  );
  const lang = answer.language || "ja",
    other = lang === "id" ? "ja" : "id";
  const line = el("p", "", answer[lang]),
    translation = el("p", "translation", answer[other]);
  line.lang = lang;
  translation.lang = other;
  const replay = el("button");
  replay.innerHTML = icon("speaker") + "Dengarkan";
  replay.onclick = () => play(answer);
  bubble.append(line);
  if (answer[other]) bubble.append(translation);
  bubble.append(replay);
  col.append(head, bubble);
  row.append(avatar, col);
  talkLog.append(row);
  while (talkLog.children.length > 55) talkLog.firstElementChild.remove();
  talkLog.scrollTop = Math.min(
    talkLog.scrollHeight - talkLog.clientHeight,
    row.offsetTop - 10,
  );
}
function change(i, lang = selectedLang) {
  pending?.abort();
  stop();
  pick(i, lang);
  if (config.live) {
    play(greetings[selectedLang][selected]);
    return;
  }
  if (talkLog.childElementCount === 1) talkLog.replaceChildren();
  add(greetings[selectedLang][selected]);
  play(greetings[selectedLang][selected]);
}
for (const lang of ["id", "ja"]) $(lang + "Btn").onclick = () => chooseLanguageMode(lang);
$("prevBtn").onclick = () => change(selected - 1);
$("nextBtn").onclick = () => change(selected + 1);
$("playBtn").onclick = () => {
  if (document.body.classList.contains("playing")) stop();
  else play(greetings[selectedLang][selected]);
};
$("vol").oninput = () => {
  $("volTxt").value = $("vol").value + "%";
  if (active) active.volume = soundLevel();
};
$("speed").oninput = () => {
  $("spdTxt").value = speed().toFixed(2) + "×";
  if (active) active.playbackRate = speed();
};
$("translate").onchange = () =>
  document.body.classList.toggle("noTr", !$("translate").checked);
for (const b of document.querySelectorAll("[data-open]"))
  b.onclick = () => {
    if (call) stopMic(true);
    stop();
    $(b.dataset.open).showModal();
  };
for (const b of document.querySelectorAll(".close"))
  b.onclick = () => b.closest("dialog").close();
$("resetBtn").onclick = () => {
  if (call) stopMic(true);
  $("confirm").showModal();
};
$("clear").onclick = () => {
  pending?.abort();
  stopMic(true);
  stop();
  status("");
  history = [];
  clearRetry();
  talkLog.replaceChildren();
  pick(0);
  if (!config.live) add(greetings[selectedLang][0]);
  $("confirm").close();
};
const auth = () => (access ? { Authorization: "Bearer " + access } : {});
const post = (body) => ({
  method: "POST",
  headers: { ...auth(), "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
function update() {
  $("mode").textContent = config.live ? "AI aktif" : "Demo";
  $("mode").classList.toggle("live", config.live);
  $("connect").textContent = config.live ? "Mulai bicara" : "Aktifkan AI";
  $("connect").hidden = !!call;
  $("connect").setAttribute("aria-label", config.live ? "Mulai bicara" : "Aktifkan AI");
  $("ownerLink").hidden = !config.configured;
  input.placeholder = config.live ? "Tulis pesan untuk Koharu…" : "Tulis pesan…";
  $("ideas").hidden = config.live;
  $("lock").textContent = personal ? "Putuskan Groq dan hapus sesi" : "Kembali ke demo";
  if (!recording)
    $("micBtn").setAttribute(
      "aria-label",
      config.live ? "Mulai obrolan suara" : "Bicara",
    );
  $("note").textContent = config.live
    ? "Tekan mikrofon untuk ngobrol. " +
      ($("remember").checked ? "Ingatan Neon 7 hari aktif." : "Ingatan di tab ini.")
    : "Demo memutar rekaman. Aktifkan AI untuk ngobrol bebas.";
  $("info").textContent = personal
    ? relayed
      ? "Groq lewat server Koharu. Riwayat hanya di tab ini."
      : "Groq terhubung langsung. Riwayat hanya di tab ini."
    : config.live
      ? "Mode AI aktif. Pesan dan rekaman mikrofon diproses oleh Groq."
      : config.configured
        ? "Masukkan kode pribadi pemilik untuk memakai Groq. Jangan gunakan API key."
        : "Pilih Aktifkan AI di bagian Obrolan untuk menghubungkan Groq dari tab ini.";
  $("unlock").hidden = !config.configured || config.live;
  $("lock").hidden = !config.live || config.local;
  $("memoryLabel").hidden = !config.live || !config.storage;
  $("forget").hidden = !config.storage;
}
async function loadConfig() {
  const version = ++configVersion;
  try {
    const r = await fetch("/api/talk", {
      headers: auth(),
      cache: "no-store",
      signal: AbortSignal.timeout(5500),
    });
    if (!r.ok) throw Error();
    const next = await r.json();
    if (version !== configVersion || personal) return false;
    if (next.live !== config.live) {
      history = [];
      if (next.live) talkLog.replaceChildren();
      $("remember").checked = false;
    }
    config = next;
    update();
    return next.live;
  } catch {
    update();
    return false;
  }
}
$("remember").onchange = () => {
  pending?.abort();
  stopMic(true);
  stop();
  clearRetry();
  if (!$("remember").checked) history = [];
  $("settingStatus").textContent = $("remember").checked
    ? "Koharu bisa menyambung topik lama. Teks baru bisa dicari selama 7 hari."
    : "Ingatan sesi direset. Data sebelumnya tetap ada di Neon sampai dihapus atau kedaluwarsa.";
  update();
};
$("unlock").onsubmit = async (e) => {
  e.preventDefault();
  if ($("key").value.startsWith("gsk_")) {
    $("key").value = "";
    $("settingStatus").textContent = "Gunakan kode pribadi, bukan kunci API.";
    return;
  }
  access = $("key").value;
  $("key").value = "";
  if (await loadConfig()) {
    $("settings").close();
    $("settingStatus").textContent = "";
  } else {
    access = "";
    $("settingStatus").textContent = "Kode belum cocok. Cek pengaturan server.";
  }
};
function releaseSession() {
  configVersion++;
  connecting?.close();
  connecting = null;
  personal?.close();
  personal = null;
  $("personalKey").value = "";
  $("key").value = "";
  input.value = "";
  relayed = false;
  requestedVoice = false;
  disableNina();
  clearRetry();
}
$("lock").onclick = () => {
  releaseSession();
  pending?.abort();
  stopMic(true);
  stop();
  access = "";
  history = [];
  config.live = false;
  config.storage = false;
  status("");
  $("remember").checked = false;
  talkLog.replaceChildren();
  add(greetings[selectedLang][0]);
  update();
};
$("forget").onclick = async () => {
  pending?.abort();
  stopMic(true);
  stop();
  history = [];
  clearRetry();
  $("remember").checked = false;
  update();
  talkLog.replaceChildren();
  if (!config.live) add(greetings[selectedLang][0]);
  try {
    const r = await fetch("/api/talk", post({ action: "forget" }));
    if (!r.ok) throw Error();
    $("remember").checked = false;
    history = [];
    update();
    $("settingStatus").textContent = "Ingatan Neon telah dihapus.";
  } catch {
    $("settingStatus").textContent = "Belum berhasil menghapus ingatan.";
  }
};
const reasons = {
  KEY: "Kunci ditolak Groq. Cek kunci baru atau buat pengganti.",
  DENIED: "Akses ditolak. Periksa izin akun dan model Groq.",
  RATE: "Batas pemakaian Groq tercapai. Coba lagi nanti.",
  MODEL: "Model percakapan belum tersedia untuk kunci ini.",
  WHISPER: "Model pengenal suara belum tersedia untuk kunci ini.",
  GROQ: "Groq belum merespons. Coba lagi sebentar lagi.",
  FORMAT: "Jawaban belum lengkap. Coba lagi.",
  REPEAT: "Koharu belum berhasil menyusun jawaban baru. Coba lagi.",
  AUDIO: "Rekaman belum terbaca. Ulangi kalimatmu.",
  BLOCKED: "Permintaan ini belum bisa diproses.",
  CONTEXT: "Konteks percakapan terlalu besar untuk model.",
  REQUEST: "Groq belum dapat memproses permintaan. Coba lagi sebentar.",
};
function openSession(voice = false) {
  if (config.live) return;
  requestedVoice = voice;
  pending?.abort();
  stopMic(true);
  stop();
  $("connectStatus").textContent = "";
  $("validate").disabled = false;
  $("viaServer").disabled = false;
  $("validate").textContent = "Hubungkan Groq";
  $("personalKey").value = "";
  $("viaServer").checked = false;
  $("viaNotice").hidden = true;
  $("session").showModal();
}
$("session").onclose = () => {
  connecting?.close();
  connecting = null;
  $("personalKey").value = "";
};
$("ownerLink").onclick = () => {
  $("session").close();
  $("settings").showModal();
  $("key").focus();
};
$("connect").onclick = () => (config.live ? $("micBtn").click() : openSession());
$("viaServer").onchange = () => {
  $("viaNotice").hidden = !$("viaServer").checked;
  $("connectStatus").textContent = "";
};
$("personal").onsubmit = async (event) => {
  event.preventDefault();
  if (connecting) return;
  const key = $("personalKey").value.trim();
  $("personalKey").value = "";
  if (!/^gsk_[A-Za-z0-9_-]{18,240}$/.test(key)) {
    $("connectStatus").textContent = "Tempel kunci baru dari halaman Groq Keys.";
    return;
  }
  const relay = $("viaServer").checked;
  const next = groqSession(key, undefined, relay);
  connecting = next;
  $("viaServer").disabled = true;
  $("validate").disabled = true;
  $("validate").textContent = "Memeriksa…";
  $("connectStatus").textContent = "";
  try {
    await next.check();
    if (connecting !== next || !$("session").open || config.live) {
      next.close();
      return;
    }
    connecting = null;
    configVersion++;
    pending?.abort();
    stop();
    personal = next;
    relayed = relay;
    access = "";
    history = [];
    config = { ...config, local: false, live: true, storage: false };
    $("remember").checked = false;
    talkLog.replaceChildren();
    $("session").close();
    update();
    status("Terhubung. Tekan mikrofon untuk bicara atau kirim pesan.");
    if (requestedVoice) $("micBtn").click();
    else $("talk").scrollIntoView({ block: "nearest" });
  } catch (e) {
    next.close();
    if (connecting !== next) return;
    $("connectStatus").textContent =
      reasons[e.message] ||
      (relay
        ? "Server Koharu belum bisa menjangkau Groq. Coba lagi nanti."
        : "Belum tersambung. Cek internet atau centang opsi lewat server Koharu, lalu masukkan ulang kunci.");
  } finally {
    if (connecting === next) connecting = null;
    $("validate").disabled = false;
    $("viaServer").disabled = false;
    $("validate").textContent = "Hubungkan Groq";
  }
};
function containsKey(text) {
  return /gsk_[A-Za-z0-9_-]{12,}/.test(text);
}
async function send(text, record, preview = false, retry = false) {
  if (containsKey(text)) {
    input.value = "";
    status("Jangan kirim kunci sebagai pesan. Pakai Aktifkan AI.");
    return;
  }
  if (!config.live && !preview) {
    openSession();
    return;
  }
  if (!record && !text) return;
  clearRetry();
  pending?.abort();
  if (!call) stopMic(true);
  stop();
  const job = new AbortController();
  pending = job;
  if (text && !retry) talkLog.append(el("div", "mine", text));
  talkLog.scrollTop = talkLog.scrollHeight;
  callState("Koharu berpikir…");
  status(call ? "" : record ? "Mendengarkan rekaman…" : "Koharu sedang menjawab…");
  try {
    let answer;
    if (!config.live) {
      await new Promise((r) => setTimeout(r, 320));
      answer = demo(text, chooseLanguage(text, "", history, $("language").value));
    } else if (personal) {
      const data = await personal.talk({
        text,
        record,
        history,
        mood: $("style").value,
        language: $("language").value,
        translate: $("translate").checked,
        signal: job.signal,
      });
      if (job.signal.aborted) return;
      if (record) talkLog.append(el("div", "mine", data.text));
      answer = data.answer;
      history.push(makeTurn(data.text, answer, history.at(-1)));
    } else {
      // With a long call, transcribe before selecting older references on the
      // device. This keeps unrelated personal details out of subsequent requests.
      let detected = "";
      const signal = AbortSignal.any([job.signal, AbortSignal.timeout(38000)]);
      if (record && history.length > 48) {
        const voice = await fetch("/api/talk", {
          ...post({ action: "transcribe", ...record, language: $("language").value }),
          signal,
        });
        const transcript = await voice.json();
        if (!voice.ok) throw Error(transcript.error);
        if (job.signal.aborted) return;
        text = transcript.text;
        detected = transcript.detected;
      }
      const { recent, archive } = selectContext(history, text);
      const selectedHistory = record && !text ? history : [...archive, ...recent];
      const r = await fetch("/api/talk", {
        ...post({
          text,
          detected,
          ...(text ? {} : record),
          history: selectedHistory,
          mood: $("style").value,
          language: $("language").value,
          translate: $("translate").checked,
          remember: $("remember").checked,
        }),
        signal,
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error);
      if (job.signal.aborted) return;
      if (record) talkLog.append(el("div", "mine", data.text));
      answer = data.answer;
      history.push(data.turn || makeTurn(data.text, answer, history.at(-1)));
      if (data.offline) {
        $("remember").checked = false;
        update();
        $("note").textContent = "Neon terputus. Ingatan hanya di tab ini.";
      }
    }
    if (job.signal.aborted) return;
    status("");
    add(answer);
    if (answer.clip) pick(answer.clip - 1, answer.language);
    else if ($("language").value === "auto" && selectedLang !== answer.language)
      pick(selected, answer.language);
    callState("Mendengarkan…");
    if (call || $("autoPlay").checked) play(answer);
  } catch (e) {
    if (job.signal.aborted) return;
    if (
      text &&
      !record &&
      config.live &&
      !["KEY", "DENIED", "BLOCKED", "LOCKED"].includes(e.message)
    ) {
      retryText = text;
      $("retry").hidden = false;
    }
    if (call) {
      if (e.message === "LENGTH") {
        callState("Mendengarkan…");
        return;
      }
      if (["FORMAT", "REPEAT", "REQUEST", "AUDIO", "GROQ"].includes(e.message))
        callState("Mendengarkan…");
      else stopMic(true);
    }
    if (personal && ["KEY", "DENIED"].includes(e.message)) $("lock").click();
    if (personal && !relayed && (e.name === "TypeError" || e.name === "TimeoutError")) {
      status(
        "Koneksi ke Groq terputus. Coba lagi. Jika masih gagal, putuskan Groq di Pengaturan, lalu pilih jalur lewat server Koharu saat menghubungkan ulang.",
      );
      return;
    }
    status(
      reasons[e.message] ||
        {
          RATE: "Batas sementara tercapai. Coba lagi sebentar.",
          KEY: "Kunci Groq belum valid.",
          LENGTH: "Ucapan belum jelas. Coba sekali lagi.",
          LOCKED: "Masukkan kode pribadi di Pengaturan.",
        }[e.message] ||
        "Koharu belum bisa menjawab. Periksa koneksi dan pengaturan.",
    );
  } finally {
    if (pending === job) pending = null;
  }
}
$("retry").onclick = () => {
  if (retryText && config.live) send(retryText, undefined, false, true);
};
$("talk").onsubmit = (e) => {
  e.preventDefault();
  const t = input.value.trim();
  if (!t) return;
  if (!config.live && !containsKey(t)) {
    openSession();
    return;
  }
  input.value = "";
  send(t);
};
for (const txt of ["Panggil Koharu", "Aku capek", "Aku ngantuk"]) {
  const b = el("button", "", txt);
  b.onclick = () => send(txt, undefined, true);
  $("chips").append(b);
}
function stopMic(discard = false) {
  const r = recording;
  if (!r) return;
  if (call) {
    call = null;
    pending?.abort();
    stop();
    $("callPanel").hidden = true;
    $("ideas").hidden = config.live;
    $("connect").hidden = false;
    update();
  }
  if (discard) r.cancelled = true;
  clearTimeout(r.timer);
  recording = null;
  $("micBtn").classList.remove("active");
  $("micBtn").setAttribute("aria-label", config.live ? "Mulai obrolan suara" : "Bicara");
  r.stop();
  status("");
}
async function microphone() {
  pending?.abort();
  stop();
  const r = { cancelled: false, stop: () => {} };
  recording = r;
  $("micBtn").classList.add("active");
  $("micBtn").setAttribute("aria-label", "Selesai bicara");
  try {
    const fail = () => {
      if (recording === r) {
        stopMic(true);
        status("Mikrofon terputus. Periksa izin dan mulai lagi.");
      }
    };
    call = createCall(
      () => {
        pending?.abort();
        stop();
        status("");
        callState("Aku dengar…");
      },
      (audio) => send("", audio),
      fail,
    );
    r.stop = call.stop;
    $("micBtn").setAttribute("aria-label", "Akhiri obrolan suara");
    $("callPanel").hidden = false;
    $("ideas").hidden = true;
    $("connect").hidden = true;
    $("note").textContent = "Bicara lalu beri jeda. Kamu bisa menyela Koharu.";
    callState("Menghubungkan mikrofon…");
    await call.begin();
    if (recording !== r) return;
    callState("Mendengarkan…");
    $("callPanel").scrollIntoView({ block: "nearest" });
    r.timer = setTimeout(() => {
      if (recording === r) {
        stopMic(true);
        status("Sesi berakhir setelah 15 menit. Tekan mikrofon untuk mulai lagi.");
      }
    }, 900000);
  } catch (error) {
    if (recording !== r) return;
    stopMic(true);
    status(
      {
        NotAllowedError: "Izinkan mikrofon di pengaturan situs Chrome, lalu coba lagi.",
        NotFoundError: "Mikrofon tidak ditemukan. Cek perangkat audionya.",
        NotReadableError: "Mikrofon sedang dipakai. Tutup panggilan lain dan coba lagi.",
      }[error.name] || "Mikrofon belum tersedia. Periksa izin browser atau ketik pesan.",
    );
  }
}
$("hangup").onclick = () => stopMic(true);
document.addEventListener("visibilitychange", () => {
  if (document.hidden && call) stopMic(true);
});
$("micBtn").onclick = () => {
  if (recording) {
    stopMic();
    return;
  }
  if (!config.live) {
    openSession(true);
    return;
  }
  stop();
  $("micInfo").textContent =
    "Koharu mendengarkan sampai kamu menekan Akhiri, berpindah tab, atau setelah 15 menit. Ucapan dikirim " +
    (personal && !relayed ? "langsung ke Groq" : "ke Groq lewat server Koharu") +
    " saat kamu berhenti bicara, maksimal 20 detik per giliran. Gunakan headset agar kamu bisa menyela.";
  $("consent").showModal();
};
$("agree").onclick = () => {
  if (!config.live || call) return;
  $("consent").close();
  microphone();
};
window.addEventListener("pagehide", () => {
  if (personal || access) $("lock").click();
  releaseSession();
  if ($("session").open) $("session").close();
  if ($("consent").open) $("consent").close();
  stopMic(true);
  pending?.abort();
  stop();
});
window.speechSynthesis?.getVoices();
if (new URLSearchParams(location.search).get("lang") === "id") {
  $("language").value = "id";
  for (const button of document.querySelectorAll("[data-lang]"))
    button.setAttribute("aria-pressed", String(button.dataset.lang === "id"));
}
pick(0);
add(greetings[selectedLang][0]);
update();
function startVoiceLink() {
  if (
    location.hash === "#nina" &&
    !recording &&
    !document.querySelector("dialog[open]")
  ) {
    $("tone").click();
    return;
  }
  if (location.hash === "#voice" && !recording && !document.querySelector("dialog[open]"))
    $("micBtn").click();
}
window.addEventListener("hashchange", startVoiceLink);
loadConfig().then(startVoiceLink);
