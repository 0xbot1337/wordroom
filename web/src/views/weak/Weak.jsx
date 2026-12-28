// «Слабые места» (/weak): five minutes on the kinds of mistakes the learner makes most often. ?kind= one kind, ?n= tasks.
import { useMemo, useRef, useState } from 'preact/hooks';
import { Button, Card, Chip } from '../../components/index.js';
import { href } from '../../lib/router.js';
import { reviews, theory } from '../../lib/store.js';
import { recordActivity, logSlips } from '../../lib/study.js';
import { DRILLS } from '../../lib/drill-bank.js';
import { KINDS, slipProfile } from '../../lib/slips.js';
import { shuffle } from '../../study/text.js';
import { Quiz } from '../../study/kit/Quiz.jsx';

/** Tasks of the learner's own weak kinds, the most frequent kind gets the most; without a history a bit of everything. */
export function weakTasks(profile, kind, n) {
  const all = Object.keys(DRILLS), own = profile.filter((r) => r.n && DRILLS[r.kind]).map((r) => r.kind);
  const kinds = DRILLS[kind] ? [kind] : own.length ? own.slice(0, 3) : shuffle(all).slice(0, 4);
  const per = Math.ceil(n / kinds.length);
  return kinds.flatMap((k) => shuffle(DRILLS[k].tasks).slice(0, per).map((t) => ({ ...t, kind: k }))).slice(0, n);
}

export default function Weak({ query = {} }) {
  const profile = slipProfile(theory.value.slips, reviews.value);
  const n = Math.min(20, Math.max(3, Number.parseInt(query.n, 10) || 10));
  const [round, again] = useState(0), [done, finish] = useState(null);
  const began = useRef(Date.now());
  const tasks = useMemo(() => weakTasks(profile, query.kind, n), [round, query.kind, query.n]);
  const kinds = [...new Set(tasks.map((t) => t.kind))];
  return (
    <div class="page kit">
      <h1>{DRILLS[query.kind] ? KINDS[query.kind].label : 'Слабые места'}</h1>
      <div class="kit-words">{kinds.map((k) => <Chip key={k} size="s">{KINDS[k].label}</Chip>)}</div>
      {done ? (
        <Card padding="l" class="kit"><h2>Верно {done[0]} из {done[1]}</h2>
          <p>{done[0] === done[1] ? 'Всё получилось с первого раза. Проверь себя ещё раз через несколько дней.' : 'Задания с ошибками уже повторились в конце. Завтра они вспомнятся легче.'}</p>
          <div class="row"><Button onClick={() => { began.current = Date.now(); again(round + 1); finish(null); }}>Ещё раз</Button><Button variant="secondary" href={href('/')}>На главную</Button></div>
        </Card>
      ) : (
        <>
          {kinds.length < 3 && kinds.map((k) => <p key={k} class="kit-note">{DRILLS[k].rule}</p>)}
          <Quiz key={round + (query.kind ?? '')} tasks={tasks} label="Задание" doneLabel="Закончить" onAnswer={(t, ok, second) => { if (!ok && !second) logSlips([t.kind]); }}
            onDone={(ok, total) => { recordActivity(Date.now() - began.current, { skill: 'grammar', amount: total }); finish([ok, total]); }} />
        </>
      )}
    </div>
  );
}
