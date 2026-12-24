// Trainer: the sentence has a gap, its Russian translation tells which meaning is wanted.
import { useState } from 'preact/hooks';
import { ArrowRight } from 'lucide-preact';
import { AudioButton, Button, Card, OptionButton, ProgressBar } from '../../components/index.js';
import { theory, updateTheory, settings } from '../../lib/store.js';
import { dayKey } from '../../lib/date.js';
import { useHotkeys } from '../../lib/hotkeys.js';
import { answered, pickQuestions, prepLabel } from './model.js';
import { PrepUses } from './PrepUses.jsx';

export function PrepTrainer({ words, onClose, size = 10 }) {
  const start = () => pickQuestions(words, { log: theory.peek().preps, level: settings.peek().level, size, today: dayKey() });
  const [queue, setQueue] = useState(start);
  const [at, setAt] = useState(0);
  const [chosen, setChosen] = useState(null);
  const [firstTry, setFirstTry] = useState({ ok: 0, total: 0 });
  const q = queue[at];

  const choose = (option) => {
    if (!q || chosen !== null) return;
    const ok = option === q.use.prep;
    setChosen(option);
    updateTheory({ preps: answered(theory.peek().preps ?? {}, q.id, ok, dayKey()) });
    if (!q.again) setFirstTry((s) => ({ ok: s.ok + (ok ? 1 : 0), total: s.total + 1 }));
    if (!ok) setQueue((list) => [...list, { ...q, again: true }]); // a missed one comes back at the end of the round
  };
  const next = () => { setChosen(null); setAt((n) => n + 1); };
  useHotkeys({
    1: () => q && choose(q.options[0]), 2: () => q && choose(q.options[1]), 3: () => q?.options[2] && choose(q.options[2]), 4: () => q?.options[3] && choose(q.options[3]),
    Enter: () => { if (chosen !== null) next(); },
  });

  if (!q) {
    return (
      <Card class="prep-quiz" padding="l">
        <h2>{firstTry.total ? 'Готово' : 'Здесь пока нечего тренировать'}</h2>
        {firstTry.total > 0 && <p>С первого раза верно: {firstTry.ok} из {firstTry.total}. Ошибки вернутся в следующей тренировке первыми.</p>}
        <div class="row">
          {firstTry.total > 0 && <Button onClick={() => { setQueue(start()); setAt(0); setChosen(null); setFirstTry({ ok: 0, total: 0 }); }}>Ещё {size}</Button>}
          <Button variant="secondary" onClick={onClose}>К списку</Button>
        </div>
      </Card>
    );
  }
  const right = q.use.prep;
  return (
    <Card class="prep-quiz" padding="l">
      <ProgressBar value={at} max={queue.length} label="Тренировка" valueText={`${at + 1} из ${queue.length}`} />
      <p class="muted">Какой предлог нужен по смыслу?</p>
      <p class="prep-quiz__ru">{q.use.exRu}</p>
      <p class="prep-quiz__en" lang="en">
        {q.parts[0]}<span class={`prep-gap${chosen === null ? '' : ' is-open'}`}>{chosen === null ? <span aria-label="пропуск">____</span> : right}</span>{q.parts[2]}
      </p>
      <div class="prep-quiz__options">
        {q.options.map((o, i) => (
          <OptionButton key={o} index={i} lang={o === '-' ? undefined : 'en'} onClick={() => choose(o)}
            state={chosen === null ? 'idle' : o === right ? 'correct' : o === chosen ? 'wrong' : 'disabled'}>{prepLabel(o)}</OptionButton>
        ))}
      </div>
      {chosen !== null && (
        <div class="prep-quiz__after" role="status">
          <div class="row"><strong>{chosen === right ? 'Верно' : `Нужно ${prepLabel(right)}`}</strong><AudioButton text={q.use.ex} size="s" /></div>
          <PrepUses word={q.word} compact />
          <Button iconRight={ArrowRight} onClick={next}>Дальше</Button>
        </div>
      )}
    </Card>
  );
}
