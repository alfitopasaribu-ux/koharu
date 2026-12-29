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
let selectedLang = "ja",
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
  recording,
  agreed = false;
let config = { live: false, configured: false, local: false, storage: false };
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
    $(key + "Btn").setAttribute("aria-pressed", String(key === lang));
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
  if (config.local && lang === "ja") {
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
  const speech = window.speechSynthesis;
  const label = lang === "ja" ? "Jepang" : "Indonesia";
  const choices = (speech?.getVoices() || []).filter((v) =>
    v.lang.toLowerCase().startsWith(lang),
  );
  const voice =
    choices.find((v) => /gadis|nanami|kyoko|haruka|ayumi|female/i.test(v.name)) ||
    choices[0];
  if (!speech || (!voice && speech.getVoices().length)) {
    status("Pasang suara " + label + " di perangkat untuk mendengar jawaban AI.");
    return;
  }
  const line = new SpeechSynthesisUtterance(cue[lang]);
  if (voice) line.voice = voice;
  line.lang = lang === "ja" ? "ja-JP" : "id-ID";
  line.volume = soundLevel();
  line.pitch = mood === "play" ? 1.2 : mood === "night" ? 1 : 1.1;
  line.rate = speed() * (mood === "night" ? 0.88 : mood === "play" ? 1.04 : 0.98);
  line.onend = () => {
    if (seq === n) stop();
  };
  line.onerror = () => {
    if (seq === n) {
      stop();
      status("Suara " + label + " perangkat belum tersedia.");
    }
  };
  status(call ? "" : "Suara " + label + " perangkat");
  showPlayer(true);
  speech.speak(line);
}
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
  bubble.append(line, translation, replay);
  col.append(head, bubble);
  row.append(avatar, col);
  talkLog.append(row);
  while (talkLog.children.length > 55) talkLog.firstElementChild.remove();
  talkLog.scrollTop = talkLog.scrollHeight;
}
function change(i, lang = selectedLang) {
  pending?.abort();
  stop();
  pick(i, lang);
  if (talkLog.childElementCount === 1) talkLog.replaceChildren();
  add(greetings[selectedLang][selected]);
  play(greetings[selectedLang][selected]);
}
for (const lang of ["id", "ja"]) $(lang + "Btn").onclick = () => change(selected, lang);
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
  talkLog.replaceChildren();
  pick(0);
  add(greetings[selectedLang][0]);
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
  if (!recording)
    $("micBtn").setAttribute(
      "aria-label",
      config.live ? "Mulai obrolan suara" : "Bicara",
    );
  $("note").textContent = config.live
    ? "Tekan mikrofon untuk ngobrol. " +
      ($("remember").checked ? "Ingatan Neon 7 hari aktif." : "Ingatan di tab ini.")
    : "Demo dengan 10 rekaman. Coba “Aku pulang” atau “ただいま”.";
  $("info").textContent = config.live
    ? "Mode AI aktif. Pesan dan rekaman mikrofon diproses oleh Groq."
    : config.configured
      ? "Masukkan kode pribadi pemilik untuk memakai Groq. Jangan gunakan API key."
      : "Mode demo aktif. Untuk obrolan bebas, pemilik perlu mengatur Groq di server.";
  $("unlock").hidden = !config.configured || config.live;
  $("lock").hidden = !config.live || config.local;
  $("memoryLabel").hidden = !config.live || !config.storage;
  $("forget").hidden = !config.storage;
}
async function loadConfig() {
  try {
    const r = await fetch("/api/talk", { headers: auth(), cache: "no-store" });
    if (!r.ok) throw Error();
    const next = await r.json();
    if (next.live !== config.live) {
      history = [];
      agreed = false;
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
$("lock").onclick = () => {
  pending?.abort();
  stopMic(true);
  stop();
  access = "";
  history = [];
  config.live = false;
  config.storage = false;
  agreed = false;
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
  $("remember").checked = false;
  update();
  talkLog.replaceChildren();
  add(greetings[selectedLang][0]);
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
async function send(text, record) {
  if (!record && !text) return;
  pending?.abort();
  if (!call) stopMic(true);
  stop();
  const job = new AbortController();
  pending = job;
  if (text) talkLog.append(el("div", "mine", text));
  talkLog.scrollTop = talkLog.scrollHeight;
  callState("Koharu berpikir…");
  status(call ? "" : record ? "Mendengarkan rekaman…" : "Koharu sedang menjawab…");
  try {
    let answer;
    if (!config.live) {
      await new Promise((r) => setTimeout(r, 320));
      answer = demo(text, chooseLanguage(text, "", history, $("language").value));
    } else {
      // With a long call, transcribe before selecting older references on the
      // device. This keeps unrelated personal details out of subsequent requests.
      let detected = "";
      const signal = AbortSignal.any([job.signal, AbortSignal.timeout(38000)]);
      if (record && history.length > 48) {
        const voice = await fetch("/api/talk", {
          ...post({ action: "transcribe", ...record }),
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
    callState("Mendengarkan…");
    if (call || $("autoPlay").checked) play(answer);
  } catch (e) {
    if (job.signal.aborted) return;
    if (call) {
      if (e.message === "LENGTH") {
        callState("Mendengarkan…");
        return;
      }
      stopMic(true);
    }
    status(
      {
        RATE: "Batas sementara tercapai. Coba lagi sebentar.",
        KEY: "Kunci Groq belum valid.",
        LENGTH: "Ucapan belum jelas. Coba sekali lagi.",
        LOCKED: "Masukkan kode pribadi di Pengaturan.",
      }[e.message] || "Koharu belum bisa menjawab. Periksa koneksi dan pengaturan.",
    );
  } finally {
    if (pending === job) pending = null;
  }
}
$("talk").onsubmit = (e) => {
  e.preventDefault();
  const t = input.value.trim();
  input.value = "";
  send(t);
};
for (const txt of ["Panggil Koharu", "Aku capek", "Aku ngantuk"]) {
  const b = el("button", "", txt);
  b.onclick = () => send(txt);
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
    $("ideas").hidden = false;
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
    if (config.live) {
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
      callState("Menghubungkan mikrofon…");
      await call.begin();
      if (recording !== r) return;
      callState("Mendengarkan…");
      r.timer = setTimeout(() => {
        if (recording === r) {
          stopMic(true);
          status("Sesi berakhir setelah 15 menit. Tekan mikrofon untuk mulai lagi.");
        }
      }, 900000);
      return;
    } else {
      const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!Recognition) throw Error();
      const rec = new Recognition();
      rec.lang = $("language").value === "ja" ? "ja-JP" : "id-ID";
      rec.continuous = false;
      rec.onresult = (e) => {
        if (!r.cancelled) send(e.results[0][0].transcript);
      };
      rec.onend = () => {
        if (recording === r) stopMic(true);
      };
      rec.onerror = () => {
        if (recording === r) {
          stopMic(true);
          status("Ucapan belum terbaca. Coba ketik pesan.");
        }
      };
      rec.start();
      r.stop = () => (r.cancelled ? rec.abort() : rec.stop());
    }
    status("Mendengarkan… Tekan mikrofon untuk selesai.");
    r.timer = setTimeout(() => {
      if (recording === r) stopMic();
    }, 20000);
  } catch {
    if (recording !== r) return;
    stopMic(true);
    status("Mikrofon belum tersedia. Periksa izin browser atau ketik pesan.");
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
  if (agreed && !config.live) {
    microphone();
    return;
  }
  $("micInfo").textContent = config.live
    ? "Mikrofon tetap aktif hingga kamu menekan Akhiri, berpindah tab, atau setelah 15 menit. Ucapan dikirim ke Groq per jeda, maksimal 20 detik sekali kirim. Koharu membalas dengan suara. Pakai headset supaya kamu bisa menyela."
    : "Demo memakai pengenalan suara browser. Pilih Jepang di Pengaturan untuk mengucapkan bahasa Jepang. Penyedia browser bisa memproses audio." +
      " Maksimal 20 detik. Tekan mikrofon lagi untuk selesai.";
  $("consent").showModal();
};
$("agree").onclick = () => {
  agreed = !config.live;
  $("consent").close();
  microphone();
};
window.addEventListener("pagehide", () => {
  stopMic(true);
  pending?.abort();
  stop();
});
window.speechSynthesis?.getVoices();
pick(0);
add(greetings[selectedLang][0]);
update();
loadConfig();
