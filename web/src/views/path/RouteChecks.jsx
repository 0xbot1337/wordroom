// «Разбор ошибок» for a learner who follows the grammar route: its due checks, or the last failed step.
// Loaded on demand by Practice.jsx; `fallback` (the short drills) is shown when there is nothing to check or no network.
import { useRef, useState } from 'preact/hooks';
import { getLessonFile, getLessonsIndex } from '../../lib/data.js';
import { dayKey } from '../../lib/date.js';
import { useAsync } from '../../lib/hooks.js';
import { theory, updateTheory } from '../../lib/store.js';
import { persistTime } from '../../study/persist.js';
import Report from '../../components/Report.jsx';
import { RouteItem } from '../grammar/RouteItem.jsx';
import { dueSteps, itemsOf, record, sample } from '../grammar/route-model.js';
import { duration, logBlock, names } from './plan.js';
import '../grammar/grammar.css';
import '../grammar/route.css';

const STEPS = 2;
const EACH = 2;

/** [{ step, items, check }]. `check`: the answers move the step in the route; a failed step is only practised here. */
export async function loadChecks(route, today) {
  const index = await getLessonsIndex();
  const steps = index?.route ?? [];
  const due = dueSteps(steps, route, today, STEPS);
  const failed = steps.filter((s) => route?.steps?.[s.id]?.[0] === 0)
    .sort((a, b) => route.steps[b.id][1].localeCompare(route.steps[a.id][1]));
  const out = [];
  for (const step of due.length ? due : failed.slice(0, 1)) {
    const lesson = index.grammar.find((l) => l.id === step.lesson);
    const practice = lesson && await getLessonFile(lesson.practice).catch(() => null);
    const items = practice ? sample(itemsOf(step, practice), EACH) : [];
    if (items.length === EACH) out.push({ step, items, check: due.length > 0 });
  }
  return out;
}

export function RouteChecks({ fallback, finish }) {
  const { data } = useAsync(() => loadChecks(theory.peek().route, dayKey()).catch(() => []), []);
  const [at, setAt] = useState(0);
  const marks = useRef([]);
  const started = useRef(Date.now());
  if (!data) return <p role="status">Подбираем задания…</p>;
  if (!data.length) return fallback;
  const cards = data.flatMap(({ step, items, check }) => items.map((x, i) => ({ step, x, check, closes: i === EACH - 1 })));
  const card = cards[at];
  if (!card) return null;
  const answer = (right) => {
    marks.current[at] = right;
    if (!card.closes || !card.check) return;
    const ok = marks.current.slice(at + 1 - EACH, at + 1).filter(Boolean).length;
    updateTheory((t) => ({ route: { ...t.route, steps: { ...t.route.steps, [card.step.id]: record(t.route.steps?.[card.step.id], { ok, total: EACH, check: true }, dayKey()) } } }));
  };
  const next = () => {
    if (at + 1 < cards.length) { setAt(at + 1); return; }
    setAt(at + 1);
    // The route keeps the scores; the level of the texts must not depend on them.
    updateTheory((t) => ({ path: logBlock(t.path, { date: dayKey(), kind: 'fix', score: null }) }));
    persistTime(Math.min(Date.now() - started.current, duration.fix * 3 * 60_000));
    finish(`${names.fix} · верно ${marks.current.filter(Boolean).length} из ${cards.length}`);
  };
  return (
    <section class="path-stack">
      <h2>{card.step.title}</h2>
      <span class="muted">{card.check ? 'Проверка пройденного' : 'Тема, в которой были ошибки'} · задание {at + 1} из {cards.length}</span>
      <RouteItem key={at} x={card.x} onAnswer={answer} onNext={next} />
      <Report target={`fix · ${card.step.title} · ${card.x.id}`} />
    </section>
  );
}
