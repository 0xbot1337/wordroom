// A conversation read by the voices of the device: several speakers, accent, speed, pauses, noise, any line again and an
// interactive transcript. `lines`: [[speaker, text]].
import { useEffect, useRef, useState } from 'preact/hooks';
import { Pause, Play, RotateCcw, Volume2 } from 'lucide-preact';
import { Button, IconButton, Select, Toggle, cx } from '../../components/index.js';
import { playSentence, stop } from '../../lib/speech.js';
import { Line, useLang, useVoices } from './lang.jsx';
import './kit.css';

const ACCENTS = { 'en-GB': 'Британский', 'en-US': 'Американский', 'en-AU': 'Австралийский', 'en-IN': 'Индийский', 'en-IE': 'Ирландский', 'en-CA': 'Канадский', 'en-ZA': 'Южноафриканский', 'en-NZ': 'Новозеландский' };
const tag = (v) => String(v.lang).replace('_', '-').slice(0, 5);

/** A voice for each speaker: different voices when there are enough, otherwise another pitch. */
export function castVoices(names, voices, accent = '') {
  const pool = voices.filter((v) => !accent || tag(v) === accent);
  const list = pool.length ? pool : voices;
  return new Map(names.map((n, i) => [n, { voice: list[i % Math.max(1, list.length)]?.voice ?? null, pitch: i < list.length ? 1 : [0.8, 1.25, 0.65][(i - list.length) % 3] }]));
}

/** Soft hum of a room, made on the device: speech is harder to catch, as in a café. */
function startNoise(level = 0.035) {
  try {
    const ctx = new AudioContext(), buffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) { last = (last + 0.03 * (Math.random() * 2 - 1)) / 1.03; data[i] = last * 6 * (0.7 + 0.3 * Math.sin(i / 9000)); }
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = buffer; src.loop = true; gain.gain.value = level * 4;
    src.connect(gain).connect(ctx.destination); src.start();
    return () => { try { src.stop(); void ctx.close(); } catch { /* closed already */ } };
  } catch { return () => {}; }
}

export function NoVoice() {
  const name = useLang() === 'de' ? 'немецкого' : 'английского', add = name.replace('ого', 'ий');
  return (
    <div class="kit-note" role="note">
      <p><strong>На этом устройстве нет {name} голоса.</strong> Предложения и диалоги читает голос самого устройства, а отдельные слова на сайте записаны заранее и звучат без него.</p>
      <p>Что можно сделать: на Windows открой «Параметры», «Время и язык», «Речь» и добавь {add} голос; на Android установи «Синтез речи Google»; на iPhone скачай голос в «Универсальный доступ», «Устный контент». Или открой сайт в Chrome либо Edge: там есть сетевые голоса. Пока диалог можно прочитать как текст.</p>
    </div>
  );
}

export function Dialogue({ lines, open: shown = false, onPlayed }) {
  const voices = useVoices();
  const [text, reveal] = useState(shown);
  const [now, show] = useState(-1);
  const [rate, speed] = useState(1), [accent, setAccent] = useState(''), [noise, setNoise] = useState(false), [pause, setPause] = useState(false);
  const run = useRef(0), quiet = useRef(null);
  const names = [...new Set(lines.map((l) => l[0]))];
  const cast = castVoices(names, voices, accent);
  const halt = () => { run.current += 1; stop(); quiet.current?.(); quiet.current = null; show(-1); };
  useEffect(() => halt, []);
  useEffect(() => { if (shown) reveal(true); }, [shown]);
  const play = async (from, to) => {
    halt();
    const token = run.current;
    if (noise) quiet.current = startNoise();
    let heard = false;
    for (let i = from; i < to; i++) {
      show(i);
      const { voice, pitch } = cast.get(lines[i][0]);
      const ok = await playSentence(lines[i][1], { rate, pitch, selectedVoice: voice ?? undefined, onError: () => {} });
      if (token !== run.current) return;
      if (!ok) break;
      heard = true;
      await new Promise((r) => setTimeout(r, pause ? 2500 : 350));
      if (token !== run.current) return;
    }
    if (heard && to - from === lines.length) onPlayed?.();
    halt();
  };
  if (!voices.length) return <><NoVoice /><Transcript lines={lines} /></>;
  const accents = [...new Set(voices.map(tag))];
  return (
    <div class="kit-talk">
      <div class="row">
        <Button icon={now >= 0 ? Pause : Play} onClick={() => (now >= 0 ? halt() : play(0, lines.length))}>{now >= 0 ? 'Остановить' : 'Слушать целиком'}</Button>
        <Button variant="ghost" onClick={() => reveal(!text)} aria-expanded={text}>{text ? 'Скрыть текст' : 'Показать текст'}</Button>
      </div>
      <details class="kit-more"><summary>Скорость, акцент и шум</summary>
        <div class="kit-more__in">
          <label>Скорость<Select value={rate} onChange={(v) => speed(Number(v))} options={[[0.7, 'Медленно'], [0.85, 'Чуть медленнее'], [1, 'Обычно'], [1.2, 'Быстро']].map(([value, label]) => ({ value, label }))} /></label>
          {accents.length > 1 && <label>Акцент<Select value={accent} onChange={setAccent} options={[{ value: '', label: 'Разные' }, ...accents.map((a) => ({ value: a, label: ACCENTS[a] ?? a }))]} /></label>}
          <Toggle checked={pause} onChange={setPause} label="Пауза после реплики, чтобы повторить" />
          <Toggle checked={noise} onChange={setNoise} label="Шум вокруг, как в кафе" />
        </div>
      </details>
      <ol class="kit-lines">
        {lines.map(([who, line], i) => (
          <li key={i} class={cx(now === i && 'is-now')}>
            <IconButton icon={now === i ? RotateCcw : Volume2} label={`Реплика ${i + 1}: слушать`} onClick={() => play(i, i + 1)} />
            <span><strong>{who}</strong>{text ? <Line text={line} /> : <span class="muted">Реплика {i + 1}</span>}</span>
          </li>
        ))}
      </ol>
      {voices.length === 1 && names.length > 1 && <p class="muted">На устройстве один подходящий голос, поэтому собеседники отличаются высотой звука.</p>}
    </div>
  );
}
const Transcript = ({ lines }) => <ol class="kit-lines">{lines.map(([who, line], i) => <li key={i}><span><strong>{who}</strong><Line text={line} /></span></li>)}</ol>;
