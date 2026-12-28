// «Похожие слова» (/confusing): groups of near words, the difference and a few sentences to choose in.
import { useMemo, useRef, useState } from 'preact/hooks';
import { ArrowLeft, Waypoints } from 'lucide-preact';
import { AudioButton, Button, Card } from '../../components/index.js';
import { findLemma } from '../../lib/data.js';
import { navigate } from '../../lib/router.js';
import { recordActivity, logSlips } from '../../lib/study.js';
import { shuffle } from '../../study/text.js';
import { Quiz } from '../../study/kit/Quiz.jsx';
import { GROUPS, optionsOf } from './groups.js';

export const groupOf = (word) => GROUPS.find((g) => g.words.some((w) => w[0] === String(word ?? '').toLowerCase())) ?? null;
const tasksOf = (g) => g.tasks.map(([q, right, why]) => ({ q, right, wrong: shuffle(optionsOf(g, right)).slice(0, 3), why }));

export default function Confusing({ query = {} }) {
  const [open, set] = useState(GROUPS.some((g) => g.id === query.g) ? query.g : null), [mixed, mix] = useState(false);
  const began = useRef(Date.now());
  const g = GROUPS.find((x) => x.id === open);
  const tasks = useMemo(() => (g ? tasksOf(g) : mixed ? shuffle(GROUPS.flatMap(tasksOf)).slice(0, 10) : []), [open, mixed]);
  const start = (fn) => { began.current = Date.now(); fn(); window.scrollTo?.(0, 0); };
  const close = () => { set(null); mix(false); };
  const quiz = <Quiz tasks={tasks} label="Предложение" doneLabel="Закончить" onAnswer={(t, ok, again) => { if (!ok && !again) logSlips(['collocation']); }}
    onDone={(ok, n) => { recordActivity(Date.now() - began.current, { goal: false, skill: 'vocab', amount: n }); close(); }} />;
  if (g || mixed) return (
    <div class="page kit">
      <Button variant="ghost" icon={ArrowLeft} onClick={close}>Все группы</Button>
      <h1 lang={g ? 'en' : 'ru'}>{g ? g.title.replace(/ и /g, ' / ') : 'Всё вперемешку'}</h1>
      {g && <><p>{g.rule}</p>
        <ul class="kit-variants">{g.words.map(([en, ru, note, ex]) => <li key={en}><AudioButton text={en} label={`Послушать ${en}`} /><strong lang="en">{en}</strong><span>{ru}: {note}</span><q lang="en" class="muted">{ex}</q></li>)}</ul>
        <Button variant="ghost" icon={Waypoints} onClick={async () => { const row = await findLemma(g.words[0][0]).catch(() => null); navigate(row ? `/map/${row.id}` : '/map'); }}>Открыть на карте слов</Button></>}
      {quiz}
    </div>
  );
  return (
    <div class="page">
      <header class="page-head"><div class="page-head__text"><h1>Похожие слова</h1><p class="page-head__lead">По-русски часто одно слово, по-английски разные. Сравни и выбери подходящее по смыслу предложения.</p></div></header>
      <Button onClick={() => start(() => mix(true))}>Всё вперемешку · 10 заданий</Button>
      <div class="kit-grid">{GROUPS.map((x) => <Card key={x.id} as="button" onClick={() => start(() => set(x.id))}><strong lang="en">{x.title.replace(/ и /g, ', ')}</strong><br /><span class="muted">{x.rule}</span></Card>)}</div>
    </div>
  );
}
