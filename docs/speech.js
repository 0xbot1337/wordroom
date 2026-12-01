(() => {
  "use strict";
  const catalog = window.WORDROOM_AUDIO ?? { voices: {}, byId: {}, byText: {} };
  const key = "wordroom-speech-v1";
  const normalize = text => String(text).replace(/[’‘]/g, "'").trim().toLowerCase().replace(/\s+/g, " ");
  const escape = text => String(text).replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[ch]);
  const synth = window.speechSynthesis;
  const rates = [.75, .85, 1, 1.1, 1.25];
  let settings = { voice: "heart", rate: 1 };
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && typeof saved.voice === "string") settings.voice = saved.voice;
    if (rates.includes(saved?.rate)) settings.rate = saved.rate;
  } catch { /* Defaults are usable without browser storage. */ }
  let audio = null;
  let serial = 0;
  let activeUtterance = null;
  const dialog = document.getElementById("voice-dialog");
  const voiceSelect = document.getElementById("voice-select");
  const rateSelect = document.getElementById("voice-rate");
  const status = document.getElementById("voice-status");
  const description = document.getElementById("voice-description");
  const message = text => { status.textContent = text; };
  const englishVoices = () => (synth?.getVoices() ?? []).filter(voice => /^en(?:[-_]|$)/i.test(voice.lang));
  const voiceKey = voice => "device:" + (voice.voiceURI || voice.name + "|" + voice.lang);
  function rankedVoices() {
    const score = voice => (/natural|neural/i.test(voice.name) ? 100 : /enhanced|premium/i.test(voice.name) ? 80 : /google/i.test(voice.name) ? 60 : 0) + (!voice.localService ? 10 : 0) + (voice.default ? 5 : 0);
    return englishVoices().sort((a,b) => score(b)-score(a) || a.name.localeCompare(b.name));
  }
  function renderChoices() {
    const devices = rankedVoices();
    const neural = Object.entries(catalog.voices).map(([id,label]) => `<option value="${escape(id)}">${escape(label)}</option>`).join("");
    const device = devices.map(voice => `<option value="${escape(voiceKey(voice))}">${escape(voice.name)} · ${escape(voice.lang)}</option>`).join("");
    voiceSelect.innerHTML = (neural ? `<optgroup label="Нейроголоса Wordroom">${neural}</optgroup>` : "") + (device ? `<optgroup label="Голоса устройства">${device}</optgroup>` : "");
    if (!Object.hasOwn(catalog.voices,settings.voice) && !devices.some(voice => voiceKey(voice)===settings.voice)) {
      if (settings.voice.startsWith("device:") && !devices.length) {
        voiceSelect.innerHTML += `<option value="${escape(settings.voice)}">Выбранный голос устройства (загрузка…)</option>`;
      } else settings.voice = Object.keys(catalog.voices)[0] ?? (devices[0] ? voiceKey(devices[0]) : "");
    }
    voiceSelect.value = settings.voice;
    rateSelect.value = String(settings.rate);
    updateDescription();
  }
  function updateDescription() {
    description.textContent = Object.hasOwn(catalog.voices,settings.voice) ?
      "Готовая нейросетевая озвучка слов и фраз с американским произношением. Для слов, добавленных вручную, используется голос устройства." :
      "Этот голос предоставляет твой браузер или устройство. Доступные голоса могут отличаться на другом компьютере.";
  }
  function save() {
    try { localStorage.setItem(key,JSON.stringify(settings)); } catch { /* Keep preferences for this visit. */ }
  }
  function stop() {
    serial++;
    if (audio) { audio.pause(); audio.onended = audio.onerror = null; audio.removeAttribute("src"); audio.load(); audio = null; }
    synth?.cancel();
    activeUtterance = null;
  }
  function deviceSpeak(text, token, onError) {
    if (!synth || !("SpeechSynthesisUtterance" in window)) {
      const error = "Озвучка сейчас недоступна. Попробуй другой голос или проверь соединение.";
      message(error); onError?.(error); return;
    }
    const available = rankedVoices();
    const voice = available.find(voice => voiceKey(voice)===settings.voice) ?? available[0];
    const utterance = new window.SpeechSynthesisUtterance(text.replace(/\.{3,}|…/g,", "));
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang ?? "en-US";
    utterance.rate = settings.rate;
    utterance.pitch = 1;
    utterance.onend = () => { if (serial===token) { activeUtterance=null; message("Готово"); } };
    utterance.onerror = event => { if (serial===token && !["canceled","interrupted"].includes(event.error)) { const error="Голос устройства недоступен. Выбери другой голос в настройках озвучки."; message(error); onError?.(error); } };
    activeUtterance = utterance;
    synth.speak(utterance);
    message(voice ? `Воспроизводится: ${voice.name}` : "Воспроизводится голос устройства");
  }
  function play(word, onError, clipOverride) {
    stop();
    const token = serial;
    const clip = clipOverride ?? catalog.byId[word.id] ?? catalog.byText[normalize(word.en)];
    if (!Object.hasOwn(catalog.voices,settings.voice) || !clip || !("Audio" in window)) {
      deviceSpeak(word.en, token, onError); return;
    }
    const track = new window.Audio(`audio/${settings.voice}/${clip}.mp3`);
    audio = track;
    track.playbackRate = settings.rate;
    track.preservesPitch = true;
    let failed = false;
    const fallback = error => {
      if (serial!==token || failed || error?.name==="AbortError") return;
      failed = true;
      track.onended = track.onerror = null;
      track.pause();
      const text="Нейроголос не загрузился. Используется голос устройства.";
      message(text); onError?.(text);
      deviceSpeak(word.en, token, onError);
    };
    track.onended = () => { if (serial===token) { audio=null; message("Готово"); } };
    track.onerror = fallback;
    message("Загружаю озвучку…");
    try {
      Promise.resolve(track.play()).then(() => { if (serial===token && !failed) message(`Воспроизводится: ${catalog.voices[settings.voice]}`); }).catch(fallback);
    } catch (error) { fallback(error); }
  }
  window.WORDROOM_SPEECH = { play, stop, available: Boolean(Object.keys(catalog.voices).length || synth) };
  document.getElementById("voice-settings-button").addEventListener("click",() => { renderChoices(); message(""); dialog.showModal(); });
  document.getElementById("voice-close").addEventListener("click",() => dialog.close());
  document.getElementById("voice-stop").addEventListener("click",() => { stop(); message("Остановлено"); });
  document.getElementById("voice-preview").addEventListener("click",() => play({en:"I practise English every day. Little by little, speaking feels more natural."},null,catalog.sample));
  voiceSelect.addEventListener("change",() => { stop(); settings.voice=voiceSelect.value; save(); updateDescription(); message(""); });
  rateSelect.addEventListener("change",() => { stop(); settings.rate=Number(rateSelect.value); save(); message(""); });
  dialog.addEventListener("close",stop);
  synth?.addEventListener?.("voiceschanged",() => { if (dialog.open) renderChoices(); });
  window.addEventListener("pagehide",stop);
  renderChoices();
})();
