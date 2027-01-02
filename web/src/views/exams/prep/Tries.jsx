// «/exams/:exam/tries»: attempts at full variants and the comparison of two of them.
import { useMemo, useState } from 'preact/hooks';
import { Trash2 } from 'lucide-preact';
import { Button, Card, ConfirmDialog, EmptyState, IconButton, Select } from '../../../components/index.js';
import { dayKey, formatDay } from '../../../lib/date.js';
import { countLabel } from '../../../lib/labels.js';
import { href } from '../../../lib/router.js';
import { decimal, outOf } from '../model.js';
import { LineChart, shortDay } from './Chart.jsx';
import { LEVEL, QUICK } from './log.js';
import { PrepPage } from './shared.jsx';
import { skillTitle } from './skills.js';
import { attemptList, removeAttempt } from './state.js';

const dayOf = (ms) => formatDay(dayKey(new Date(ms))), signed = (n, unit = '') => `${n > 0 ? '+' : n < 0 ? '−' : ''}${decimal(Math.abs(Math.round(n * 10) / 10))}${unit}`;

/** Numbers of one attempt. */
export function statsOf(a) {
  const rows = a.rows ?? [], done = rows.filter((r) => r[2] >= 0), sure = done.filter((r) => r[5] >= 4), wrong = new Map();
  for (const r of done) if (r[2] === 0 && r[6]) wrong.set(r[6], (wrong.get(r[6]) ?? 0) + 1);
  const thirds = [0, 1, 2].map((i) => { const part = rows.slice(Math.floor((i * rows.length) / 3), Math.floor(((i + 1) * rows.length) / 3)); return part.length ? part.filter((r) => r[2] === 1).length / part.length : 0; });
  const level = rows.map((r) => LEVEL[r[7]]).filter(Boolean);
  return {
    errors: done.filter((r) => r[2] === 0).length, blank: rows.length - done.length, sure: sure.length ? sure.filter((r) => r[2] === 1).length / sure.length : null,
    drop: thirds[2] - thirds[0], level: level.length ? level.reduce((x, y) => x + y, 0) / level.length : null, skills: new Set(wrong.keys()), weak: [...wrong].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([id]) => id),
  };
}
/** `b` is the later one. Skills are compared, not tasks: two variants have no task in common. */
export function compareTries(a, b) {
  const x = statsOf(a), y = statsOf(b), met = new Set((b.rows ?? []).filter((r) => r[2] === 1).map((r) => r[6]));
  return { a: x, b: y, fixed: [...x.skills].filter((s) => !y.skills.has(s) && met.has(s)), fresh: [...y.skills].filter((s) => !x.skills.has(s)) };
}

function Compare({ list }) {
  const [one, setOne] = useState(list[1].id), [two, setTwo] = useState(list[0].id);
  const a = list.find((x) => x.id === one) ?? list[1], b = list.find((x) => x.id === two) ?? list[0], c = useMemo(() => compareTries(a, b), [a, b]);
  const name = (x) => `${x.title}, ${shortDay(x.at)}`, options = list.map((x) => <option key={x.id} value={x.id}>{name(x)}</option>), pct = (v) => (v == null ? 'не отмечал' : `${Math.round(v * 100)}%`), level = (v) => (v == null ? 'нет данных' : v < 1.8 ? 'легче обычного' : v < 2.4 ? 'обычная' : 'выше обычной');
  const names = (ids) => (ids.length ? ids.map(skillTitle).join(', ') : 'нет');
  const rows = [
    ['Первичные баллы', outOf(a.points, a.max), outOf(b.points, b.max)], ...(a.scaled != null && b.scaled != null ? [['Примерный балл', decimal(a.scaled), decimal(b.scaled)]] : []),
    ['Время', `${a.minutes} мин`, `${b.minutes} мин`], ['Режим', a.strict ? 'строгий' : 'свободный', b.strict ? 'строгий' : 'свободный'], ['Ошибок', c.a.errors, c.b.errors], ['Без ответа', c.a.blank, c.b.blank],
    ['Уверенные ответы верны', pct(c.a.sure), pct(c.b.sure)], ['К концу варианта', signed(c.a.drop * 100, '%'), signed(c.b.drop * 100, '%')], ['Трудность', level(c.a.level), level(c.b.level)],
  ];
  const tasks = b.tasks.map((t) => ({ t, was: a.tasks.find((x) => x.title === t.title) }));
  return (
    <section aria-labelledby="tries-cmp"><h2 id="tries-cmp" class="section__title">Сравнение</h2>
      <Card class="prep-card" padding="l">
        <div class="prep-form__row"><Select aria-label="Первый вариант" value={one} onChange={(e) => setOne(e?.currentTarget?.value ?? e)}>{options}</Select><Select aria-label="Второй вариант" value={two} onChange={(e) => setTwo(e?.currentTarget?.value ?? e)}>{options}</Select></div>
        {a === b ? <p class="muted">Выбери два разных варианта.</p> : <>
          <p><strong>{signed(((b.points / b.max) - (a.points / a.max)) * 100, ' процентных пункта')}.</strong> Разница меньше восьми пунктов может быть случайной.</p>
          <div class="lx-table-wrap" tabIndex={0} role="region" aria-label="Сравнение вариантов"><table class="lx-table exm-table"><thead><tr><th scope="col">Что</th><th scope="col">{name(a)}</th><th scope="col">{name(b)}</th></tr></thead><tbody>{rows.map(([t, x, y]) => <tr key={t}><th scope="row">{t}</th><td>{x}</td><td>{y}</td></tr>)}{tasks.map(({ t, was }) => <tr key={t.title}><th scope="row">{t.title}</th><td>{was ? `${was.ok} из ${was.total}` : 'нет'}</td><td>{t.ok} из {t.total}</td></tr>)}</tbody></table></div>
          <p>Слабые темы раньше: {names(c.a.weak)}. Теперь: {names(c.b.weak)}.</p>
          <p>Прошлые ошибки, которых больше нет: {names(c.fixed)}.</p><p>Новые темы с ошибками: {names(c.fresh)}.</p>
        </>}
      </Card>
    </section>
  );
}

function Body({ exam }) {
  const list = attemptList(exam.id), [drop, setDrop] = useState(null);
  if (!list.length) return <EmptyState title="Вариантов пока нет" text="Реши полный вариант, и здесь появятся результат, время и слабые темы." action={<Button href={href(`/exams/${exam.id}`)}>Выбрать вариант</Button>} />;
  return (
    <div class="prep-stack">
      {list.length > 1 && <Card class="prep-card" padding="l"><h2>Динамика</h2><LineChart label="Баллы от максимума" points={[...list].reverse().slice(-20).map((a) => ({ label: shortDay(a.at), value: a.percent, note: `${a.title}${a.fresh ? '' : a.whole ? ', задания знакомы' : ', не полный'}` }))} /></Card>}
      {list.length > 1 && <Compare list={list} />}
      <section aria-labelledby="tries-all"><h2 id="tries-all" class="section__title">Все попытки</h2>
        <ul class="prep-errors">{list.map((a) => { const s = statsOf(a); return <li key={a.id}><Card class="prep-card" padding="m">
          <div class="prep-words__head"><h3>{a.title}</h3><IconButton icon={Trash2} label={`Удалить попытку ${dayOf(a.at)}`} onClick={() => setDrop(a)} /></div>
          <p><strong>{outOf(a.points, a.max)}</strong>{a.scaled != null ? `, примерно ${decimal(a.scaled)} из 100` : ''}. {dayOf(a.at)}, {a.minutes} мин, {a.strict ? 'строгий режим' : 'свободный режим'}.</p>
          <p class="muted">{countLabel(s.errors, ['ошибка', 'ошибки', 'ошибок'])}, без ответа {s.blank}.{s.weak.length ? ` Чаще всего: ${s.weak.map(skillTitle).join(', ')}.` : ''}{a.fresh ? '' : a.whole ? ` Знакомых заданий: ${a.seen}, они прогноз не меняют.` : ` Решён не до конца или слишком быстро: в прогнозе как тренировка считаются только ответы, на которые ушло хотя бы ${QUICK} секунд.`}</p>
          <div><Button size="s" variant="secondary" href={href(`/exams/${exam.id}/test/${a.test}?try=${a.id}`)}>Разбор</Button></div>
        </Card></li>; })}</ul>
      </section>
      <ConfirmDialog open={Boolean(drop)} onClose={() => setDrop(null)} onConfirm={() => { removeAttempt(exam.id, drop.id); setDrop(null); }} title="Удалить попытку?" text="Она исчезнет из истории и сравнения. Ответы на задания останутся в карте навыков." confirmLabel="Удалить" cancelLabel="Оставить" tone="danger" />
    </div>
  );
}

export default function Tries({ params = {} }) {
  return <PrepPage id={params.exam} page="tries" title="Мои варианты">{(exam) => <Body exam={exam} />}</PrepPage>;
}
