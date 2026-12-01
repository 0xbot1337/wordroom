(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const tracks = JSON.parse($('focus-tracks').textContent);
  const audio = $('focus-audio');
  const select = $('music-select');
  const storageKey = 'wordroom-focus-music-v1';
  let preferences = {};
  try { preferences = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch {}
  let index = Math.max(0, tracks.findIndex(t => t.id === preferences.track));
  let request = 0;
  let volume = Number.isFinite(preferences.volume) ? Math.max(0, Math.min(1, preferences.volume)) : .45;
  const time = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  const icon = name => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;

  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify({track: tracks[index].id, volume})); } catch {}
  }
  function source(track) { return track.src; }
  function showPlaying() {
    const playing = !audio.paused && !audio.ended;
    $('music-play').innerHTML = icon(playing ? 'pause' : 'play');
    $('music-play').setAttribute('aria-label', playing ? 'Пауза музыки' : 'Включить музыку');
    $('music-player').classList.toggle('is-playing', playing);
    const disc = $('wordmark-disc');
    disc.dataset.musicPlaying = String(playing);
    disc.classList.toggle('running', playing || $('focus-panel').classList.contains('running'));
    $('music-status').textContent = playing ? 'Сейчас играет: ' + tracks[index].title : 'Музыка на паузе';
  }
  function renderTime() {
    const duration = Number.isFinite(audio.duration) ? audio.duration : tracks[index].duration;
    const position = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
    const pct = Math.min(100, Math.max(0, position / duration * 100));
    $('music-current').textContent = time(position);
    $('music-total').textContent = time(duration);
    $('music-progress-clip').setAttribute('width', pct * 4.8);
    $('music-seek').value = String(pct);
    $('music-seek').setAttribute('aria-valuetext', `${time(position)} из ${time(duration)}`);
  }
  function drawWave(track) {
    const bars = track.wave.map((v, i) => {
      const height = Math.max(3, v * 29);
      return `<rect x="${i * 5}" y="${(32-height)/2}" width="2.6" height="${height}" rx="1.3"/>`;
    }).join('');
    $('music-wave-base').innerHTML = bars;
    $('music-wave-progress').innerHTML = bars;
  }
  async function play() {
    const serial = ++request;
    if (!audio.getAttribute('src')) audio.src = source(tracks[index]);
    $('music-status').textContent = 'Включаем музыку…';
    try {
      await audio.play();
      if (serial === request) showPlaying();
    } catch (error) {
      if (serial !== request || error?.name === 'AbortError') return;
      showPlaying();
      $('music-status').textContent = 'Не удалось включить трек. Нажми воспроизведение ещё раз.';
    }
  }
  function choose(next, continuePlaying = !audio.paused) {
    ++request;
    audio.pause();
    index = (next + tracks.length) % tracks.length;
    audio.removeAttribute('src');
    audio.load();
    select.value = tracks[index].id;
    $('music-genre').textContent = tracks[index].genre + ' · без слов';
    drawWave(tracks[index]);
    renderTime();
    save();
    showPlaying();
    if (continuePlaying) void play();
  }
  for (const track of tracks) {
    const option = document.createElement('option');
    option.value = track.id;
    option.textContent = track.title;
    select.append(option);
  }
  select.addEventListener('change', () => choose(tracks.findIndex(t => t.id === select.value)));
  $('music-prev').onclick = () => choose(index - 1);
  $('music-next').onclick = () => choose(index + 1);
  $('music-play').onclick = () => {
    if (audio.paused) void play();
    else { ++request; audio.pause(); }
  };
  $('music-seek').oninput = event => {
    // Load a paused track too, so seeking before the first play works.
    const target = Number(event.target.value) / 100 * tracks[index].duration;
    if (!audio.getAttribute('src')) {
      audio.src = source(tracks[index]);
      audio.load();
    }
    audio.currentTime = target;
    renderTime();
  };
  function setVolume(value) {
    volume = Math.max(0, Math.min(1, value));
    audio.volume = volume;
    $('music-volume').value = String(volume);
    $('music-mute').innerHTML = icon(volume === 0 ? 'muted' : 'volume');
    $('music-mute').setAttribute('aria-label', volume === 0 ? 'Включить звук' : 'Выключить звук');
    save();
  }
  let beforeMute = volume || .45;
  $('music-volume').oninput = event => { setVolume(Number(event.target.value)); if (volume) beforeMute = volume; };
  $('music-mute').onclick = () => { if (volume) { beforeMute = volume; setVolume(0); } else setVolume(beforeMute); };
  audio.addEventListener('timeupdate', renderTime);
  audio.addEventListener('loadedmetadata', renderTime);
  audio.addEventListener('play', showPlaying);
  audio.addEventListener('pause', showPlaying);
  audio.addEventListener('ended', () => choose(index + 1, true));
  audio.addEventListener('error', () => { showPlaying(); $('music-status').textContent = 'Не удалось прочитать трек. Попробуй следующий.'; });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { renderTime(); showPlaying(); } });
  choose(index, false);
  setVolume(volume);
})();
