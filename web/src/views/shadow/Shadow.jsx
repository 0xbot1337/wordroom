// «Повтор за диктором» (/shadow): listen, repeat with the speaker, record and compare; the rhythm of the two is measured
// on the device. Lines come from the themes and dialogues near the learner's level.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Mic, Square, Volume2 } from 'lucide-preact';
import { Button, GlossText, ProgressBar, Select } from '../../components/index.js';
import { LEVELS } from '../../lib/labels.js';
import { deviceVoices, playSentence, stop } from '../../lib/speech.js';
import { settings } from '../../lib/store.js';
import { recordActivity } from '../../lib/study.js';
import { shuffle } from '../../study/text.js';
import { NoVoice } from '../../study/kit/Dialogue.jsx';
import { canRecord, micErrorMessage, startRecorder } from '../speaking/recorder.js';
import { SCENES } from '../dialogs/scenes.js';
import { THEMES } from '../themes/themes.js';

const near = (a, b) => Math.abs(LEVELS.indexOf(a) - LEVELS.indexOf(b)) <= 1;
export function linesFor(level) {
  const all = [...THEMES.filter((t) => near(t.level, level)).flatMap((t) => t.audio.lines.map((l) => l[1])), ...SCENES.filter((s) => near(s.level, level)).flatMap((s) => s.turns.map((t) => t[4]))];
  return all.flatMap((x) => x.match(/[^.!?]+[.!?]+/g) ?? []).map((x) => x.trim()).filter((x) => { const n = x.split(/\s+/).length; return n >= 4 && n <= 14; });
}
/** Speech against the sample by length: null when it cannot be told. */
export function pace(mine, sample) {
  if (!(mine > 300 && sample > 300)) return null;
  const k = mine / sample;
  return k > 1.5 ? 'Получилось заметно медленнее образца. Свяжи соседние слова: конец одного с началом другого.' : k < 0.7 ? 'Получилось быстрее образца. Следи, чтобы не пропали окончания.' : 'По темпу близко к образцу. Теперь послушай, на каких словах голос поднимается.';
}

export default function Shadow() {
  const level = settings.value.level || 'A1';
  const lines = useMemo(() => shuffle(linesFor(level)).slice(0, 8), [level]);
  const [at, go] = useState(0), [state, set] = useState('idle'), [url, keep] = useState(null), [note, tell] = useState(''), [rate, speed] = useState(0.85), [done, finish] = useState(false);
  const rec = useRef(null), sample = useRef(0), began = useRef(0), first = useRef(Date.now()), link = useRef(null);
  const drop = () => { if (link.current) URL.revokeObjectURL(link.current); link.current = null; keep(null); };
  useEffect(() => () => { stop(); rec.current?.cancel?.(); if (link.current) URL.revokeObjectURL(link.current); }, []);
  if (!deviceVoices.value.length) return <div class="page kit"><h1>Повтор за диктором</h1><NoVoice /></div>;
  const line = lines[at];
  const hear = async () => {
    set('hear'); const t = Date.now();
    const ok = await playSentence(line, { rate, onError: tell });
    if (ok) sample.current = Date.now() - t;
    set('idle');
  };
  const record = async (together) => {
    drop(); tell('');
    try { rec.current = await startRecorder(); } catch (err) { tell(micErrorMessage(err)); return; }
    began.current = Date.now(); set('rec');
    if (together) void playSentence(line, { rate, onError: () => {} });
  };
  const end = async () => {
    const ms = Date.now() - began.current, r = rec.current; rec.current = null; stop(); set('idle');
    const blob = await r?.stop();
    if (!blob) return;
    link.current = URL.createObjectURL(blob); keep(link.current);
    tell(pace(ms, sample.current) ?? 'Сравни запись с образцом: ударные слова, связки, окончание фразы.');
  };
  const next = () => {
    drop(); tell(''); sample.current = 0;
    if (at + 1 < lines.length) go(at + 1);
    else { recordActivity(Date.now() - first.current, { skill: 'speaking', amount: lines.length }); finish(true); }
  };
  if (done) return <div class="page kit"><h1>Готово</h1><p>Фраз повторено: {lines.length}. Завтра возьми новые: по десять минут в день дают больше, чем час раз в неделю.</p><Button href="#/">На главную</Button></div>;
  return (
    <div class="page kit">
      <h1>Повтор за диктором</h1>
      <p>Послушай фразу, потом говори вместе с диктором, не отставая. Последний шаг: запиши себя отдельно и сравни.</p>
      <ProgressBar size="s" value={at} max={lines.length} label="Фразы" valueText={`${at + 1} из ${lines.length}`} />
      <GlossText as="p" class="kit-quiz__q" lang="en" text={line} focusable />
      <label class="row">Скорость <Select value={rate} onChange={(v) => speed(Number(v))} options={[[0.7, 'Медленно'], [0.85, 'Чуть медленнее'], [1, 'Обычно']].map(([value, label]) => ({ value, label }))} /></label>
      <div class="row">
        <Button icon={Volume2} disabled={state !== 'idle'} onClick={hear}>Слушать</Button>
        {state === 'rec' ? <Button icon={Square} onClick={end}>Остановить</Button> : canRecord() && <>
          <Button variant="secondary" icon={Mic} disabled={state !== 'idle'} onClick={() => record(true)}>Вместе с диктором</Button>
          <Button variant="secondary" icon={Mic} disabled={state !== 'idle'} onClick={() => record(false)}>Записать себя</Button></>}
      </div>
      {url && <audio controls src={url} aria-label="Моя запись" />}
      {note && <p role="status">{note}</p>}
      <p class="muted">Запись остаётся на устройстве. Сайт сравнивает только темп, а не каждый звук: в этом надёжнее твой слух.</p>
      <Button variant="ghost" onClick={next}>{at + 1 < lines.length ? 'Следующая фраза' : 'Закончить'}</Button>
    </div>
  );
}
