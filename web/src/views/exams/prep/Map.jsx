// «/exams/:exam/map»: the forecast, every skill and kind of task with its doubt, habits, change over time and advice.
import { useMemo, useState } from 'preact/hooks';
import { BookOpen, ClipboardCheck, Dumbbell } from 'lucide-preact';
import { Button, Card, Segmented, Sheet } from '../../../components/index.js';
import { dayKey, formatDay } from '../../../lib/date.js';
import { countLabel } from '../../../lib/labels.js';
import { href } from '../../../lib/router.js';
import { decimal } from '../model.js';
import { Txt } from '../parts.jsx';
import { LineChart, shortDay } from './Chart.jsx';
import { dueRules, reasonAdvice } from './errors.js';
import { RELIABILITY, distance, forecastHistory, forecastOf } from './forecast.js';
import { REASONS } from './log.js';
import { STATES, dynamics, habits, skillStates } from './mastery.js';
import { Meter, PrepPage, StateMark, pct, rangeText, trainHref } from './shared.jsx';
import { AREAS, SKILLS, inSkill, skillOf, skillTitle } from './skills.js';
import { attemptList, prepState, savedPlan } from './state.js';
import { RealResult } from './RealResult.jsx';

const DAY = 86_400_000, ANSWERS = ['ответ', 'ответа', 'ответов'], POINTS = ['балл', 'балла', 'баллов'];
const dayOf = (ms) => formatDay(dayKey(new Date(ms)));

function Forecast({ exam, st }) {
  const tries = attemptList(exam.id), f = useMemo(() => forecastOf(exam, st.answers, tries), [st, tries]), target = savedPlan(exam.id)?.target ?? null, d = distance(exam, f, target);
  const history = useMemo(() => (f.ready ? forecastHistory(exam, st.answers, tries) : []), [f]);
  if (!f.ready) {
    return <Card class="prep-card" padding="l"><h2>Прогноз результата</h2><p>Пока рано. {f.need ? `Нужно ещё ${countLabel(f.need, ANSWERS)} на новые задания в вариантах, диагностике или по видам заданий.` : 'Нужны ответы в большем числе видов заданий.'} Быстрее всего это даст диагностика или полный вариант.</p><div class="exm-buttons"><Button href={trainHref(exam, { mode: 'diag', kind: 'full' })}>Расширенная диагностика</Button><Button variant="secondary" href={href(`/exams/${exam.id}/test/${exam.tests[0]?.id}`)}>Полный вариант</Button></div></Card>;
  }
  const s = f.scaled, top = s ? 100 : f.max, [lo, mid, hi] = s ? [s.lo, s.mid, s.hi] : [f.lo, f.points, f.hi], r = RELIABILITY[f.reliability];
  const gain = [...f.rows].sort((a, b) => b.lost - a.lost).slice(0, 3);
  return (
    <Card class="prep-card" padding="l">
      <h2>Прогноз результата</h2>
      <p class="prep-big">{Math.round(lo)}–{Math.round(hi)} <span class="muted">из {top}</span></p>
      <div class="prep-range" aria-hidden="true"><span class="prep-range__bar" style={{ left: `${(lo / top) * 100}%`, width: `${((hi - lo) / top) * 100}%` }} />{target != null && <span class="prep-range__goal" style={{ left: `${(target / top) * 100}%` }} />}</div>
      <p class="prep-range__ends" aria-hidden="true"><span>0</span><span>{top}</span></p>
      <p>Вероятнее всего около {Math.round(mid)}. Первичных баллов: {f.lo}–{f.hi} из {f.max}.</p>
      {d && <p>{d.done ? `Цель ${target} ниже всего диапазона: держи форму или подними планку.` : d.inside && !d.gap ? (target <= Math.round(mid) ? `Цель ${target} внутри диапазона: вероятный результат уже не ниже неё, но запаса пока нет.` : `Цель ${target} внутри диапазона, до неё не хватает меньше одного первичного балла.`) : d.inside ? `Цель ${target} внутри диапазона. До неё не хватает примерно ${countLabel(d.gap, POINTS)} из первичных.` : `До цели ${target} пока далеко: нужно ещё примерно ${countLabel(d.gap, POINTS)} из первичных.`}</p>}
      <p><strong>{r.title}.</strong> {r.text} Новых вариантов: {f.variants}, заданий: {f.answers}.</p>
      <p class="muted">Это оценка по ответам на сайте, а не обещание. Модель пока не сверена с результатами настоящих экзаменов, шкала пересчёта приблизительная. Повторно решённые задания и раунды по слабым темам и ошибкам не учитываются.</p>
      <h3>Где больше всего баллов</h3>
      <ul class="lx-list">{gain.map((g) => <li key={g.topic}><a href={trainHref(exam, { mode: 'topic', topic: g.topic, n: 15 })}>{g.tasks}</a>: можно вернуть до {decimal(Math.round(g.lost * 10) / 10)} из {g.max}</li>)}</ul>
      {history.length > 2 && <><h3>Как менялся прогноз</h3><LineChart label="Первичные баллы" unit="" max={f.max} points={history.map((h) => ({ label: shortDay(h.at), value: h.points, lo: h.lo, hi: h.hi, note: `от ${h.lo} до ${h.hi}` }))} /></>}
      <RealResult exam={exam} forecast={f} />
    </Card>
  );
}

/** One skill or kind of task; opens its details. */
const Cell = ({ name, s, onOpen }) => <li><button type="button" class="prep-cell" onClick={onOpen}><span class="prep-cell__name">{name}</span><Meter s={s} /><span class="prep-cell__state"><StateMark state={s?.state ?? 'none'} /><span>{rangeText(s)}</span></span></button></li>;

function Details({ exam, st, open, onClose }) {
  const { skill, topic } = open, s = skill ? st.skills.get(skill) : st.topics.get(topic), t = topic && exam.topics.find((x) => x.id === topic), name = skill ? skillTitle(skill) : `${t.tasks}: ${t.title}`;
  const mine = st.answers.filter((e) => (skill ? e.skills.some((x) => inSkill(x, skill)) : e.topic === topic)), errors = st.errors.filter((e) => (skill ? e.skills.some((x) => inSkill(x, skill)) : e.topic === topic)), left = errors.filter((e) => e.state !== 'fixed');
  const card = skill && st.cards.get(skill), lesson = skill && skillOf(skill)?.lesson, reasons = Object.entries(REASONS).map(([k, title]) => [title, errors.filter((e) => e.reason === k).length]).filter(([, n]) => n);
  const sub = topic ? [...new Map(mine.filter((e) => !e.right && !e.blank).map((e) => [e.skills[0], 0]))].map(([id]) => ({ id, n: mine.filter((e) => !e.right && e.skills[0] === id).length })).sort((a, b) => b.n - a.n).slice(0, 4) : [];
  const line = dynamics(mine, { days: 90, step: 15 });
  return (
    <Sheet open onClose={onClose} title={name.replace(/\*/g, '')}>
      <div class="prep-stack">
        <div><StateMark state={s?.state ?? 'none'} /><p>{STATES[s?.state ?? 'none'].text}.</p>{s && <p class="muted">{countLabel(s.n, ANSWERS)} на {s.items} разных заданий, верно {s.right}. Последний раз {dayOf(s.last)}. Оценка: {rangeText(s)}.</p>}</div>
        <div class="exm-buttons">
          <Button icon={Dumbbell} href={trainHref(exam, skill ? { mode: 'weak', skills: skill, n: 12 } : { mode: 'topic', topic, n: 15 })}>Потренировать</Button>
          <Button variant="secondary" icon={ClipboardCheck} href={trainHref(exam, { mode: 'check', ...(skill ? { skill } : { topic }), n: 10 })}>Проверить себя</Button>
          {(lesson || topic) && <Button variant="ghost" icon={BookOpen} href={href(lesson ? `/grammar/${lesson}` : `/exams/${exam.id}/${topic}`)}>Теория</Button>}
        </div>
        {errors.length > 0 && <div><h3>Ошибки</h3><p>{left.length ? `Ещё не закрыто: ${left.length} из ${errors.length}.` : 'Все прошлые ошибки исправлены.'} <a href={href(`/exams/${exam.id}/errors`)}>Открыть разбор</a></p>{reasons.length > 0 && <ul class="lx-list">{reasons.map(([title, n]) => <li key={title}>{title}: {n}</li>)}</ul>}{sub.length > 0 && <><p class="muted">Чаще всего мешает:</p><ul class="lx-list">{sub.map((x) => <li key={x.id}>{skillTitle(x.id)}: {x.n}</li>)}</ul></>}{card && <p class="muted">{card.done ? 'Правило закреплено.' : `Повторение: шаг ${card.step} из 5.`}</p>}</div>}
        {mine.length > 0 && <div><h3>За 90 дней</h3><LineChart label="Верно с первого раза" points={line.map((p) => ({ label: shortDay(p.to - 1), value: p.n ? p.right * 100 : null, note: countLabel(p.n, ANSWERS) }))} /></div>}
      </div>
    </Sheet>
  );
}

function Habits({ answers }) {
  const h = habits(answers), few = 'данных мало';
  const rows = [
    ['Скорость', h.speed.n >= 20 ? `${Math.round(h.speed.seconds)} с на задание` : few, h.speed.n >= 20 ? 'На экзамене в среднем три минуты на задание вместе с чтением текстов' : 'Нужно 20 ответов'],
    ['Помнишь через неделю', h.retention.n >= 15 ? pct(h.retention.right) : few, h.retention.n >= 15 ? 'Верно после перерыва в семь дней и больше' : 'Станет видно после недели занятий'],
    ['Стабильность', h.stability.n >= 5 ? (h.stability.spread < 0.1 ? 'Ровно' : h.stability.spread < 0.18 ? 'Бывают скачки' : 'Сильные скачки') : few, h.stability.n >= 5 ? `Обычный разброс по дням: ${Math.round(h.stability.spread * 100)} процентных пунктов` : 'Нужно пять дней хотя бы по 8 ответов'],
    ['Уверенные ответы', h.confidence.n >= 15 ? `${pct(h.confidence.right)} верны` : few, h.confidence.n >= 15 ? (h.confidence.right < 0.75 ? 'Ты часто уверен напрасно: проверяй себя по правилу' : 'Своей уверенности можно доверять') : 'Включи вопрос об уверенности в тренировке'],
  ];
  return <dl class="exm-facts">{rows.map(([a, b, c]) => <div key={a}><dt>{a}</dt><dd>{b}</dd><p class="muted">{c}</p></div>)}</dl>;
}

function Change({ exam, st }) {
  const [days, setDays] = useState(30), line = dynamics(st.answers, { days, step: days === 7 ? 1 : days === 30 ? 3 : 10 });
  const moved = useMemo(() => {
    const at = Date.now() - days * DAY, was = skillStates(st.answers, at);
    return [...st.skills.values()].filter((s) => s.state !== 'none' && was.has(s.id) && was.get(s.id).state !== 'none').map((s) => ({ id: s.id, by: s.mean - was.get(s.id).mean })).sort((a, b) => b.by - a.by);
  }, [st, days]);
  const up = moved.filter((m) => m.by >= 0.08).slice(0, 3), down = moved.filter((m) => m.by <= -0.08).reverse().slice(0, 3);
  const weeks = Array.from({ length: 6 }, (_, i) => ({ from: Date.now() - (6 - i) * 7 * DAY, to: Date.now() - (5 - i) * 7 * DAY }));
  return (
    <section aria-labelledby="map-change"><h2 id="map-change" class="section__title">Как меняется результат</h2>
      <Card class="prep-card" padding="l">
        <Segmented label="Период" value={days} onChange={setDays} options={[7, 30, 90].map((d) => ({ value: d, label: `${d} дней` }))} />
        <LineChart label="Верно с первого раза" points={line.map((p) => ({ label: shortDay(p.to - 1), value: p.n ? p.right * 100 : null, note: countLabel(p.n, ANSWERS) }))} />
        {(up.length > 0 || down.length > 0) ? <>{up.length > 0 && <p>Выросло: {up.map((m) => skillTitle(m.id)).join(', ')}.</p>}{down.length > 0 && <p>Просело или давно не повторялось: {down.map((m) => skillTitle(m.id)).join(', ')}.</p>}</> : <p class="muted">Заметных сдвигов за этот срок нет.</p>}
        <h3 id="map-heat">Верные ответы по неделям</h3>
        <div class="prep-heat" tabIndex={0} role="region" aria-labelledby="map-heat"><table><thead><tr><th scope="col">Задания</th>{weeks.map((w) => <th key={w.from} scope="col">{shortDay(w.to - 1)}</th>)}</tr></thead>
          <tbody>{exam.topics.map((t) => <tr key={t.id}><th scope="row">{t.tasks}</th>{weeks.map((w) => { const l = st.answers.filter((e) => e.topic === t.id && !e.blank && e.at >= w.from && e.at < w.to), r = l.length ? l.filter((e) => e.right).length / l.length : null; return <td key={w.from} style={{ '--n': r ?? 0 }} title={l.length ? countLabel(l.length, ANSWERS) : undefined}>{r == null ? <span class="muted">–</span> : pct(r)}</td>; })}</tr>)}</tbody></table></div>
      </Card>
    </section>
  );
}

function Advice({ exam, st }) {
  const due = dueRules(st.cards).length, sure = st.errors.filter((e) => e.confidence >= 4 && e.state !== 'fixed'), own = reasonAdvice(st.errors), rows = [];
  for (const s of st.weak.slice(0, 3)) rows.push({ id: s.id, title: skillTitle(s.id), why: `${STATES[s.state].title.toLowerCase()}: верно ${s.right} из ${s.n}`, to: trainHref(exam, { mode: 'weak', skills: s.id, n: 12 }) });
  if (due) rows.push({ id: 'due', title: 'Повторить ошибки', why: `подошёл срок у правил: ${due}`, to: trainHref(exam, { mode: 'due', n: 15 }) });
  if (sure.length) rows.push({ id: 'sure', title: 'Уверенные ошибки', why: `их ${sure.length}: такие ошибки сам не замечаешь`, to: href(`/exams/${exam.id}/errors`) });
  if (!rows.length && !own) return null;
  return <Card class="prep-card" padding="l"><h2>Что делать сейчас</h2><ul class="lx-list">{rows.slice(0, 5).map((r) => <li key={r.id}><a href={r.to}>{r.title}</a>: {r.why}.</li>)}</ul>{own && <p>{own.text}</p>}</Card>;
}

function Body({ exam }) {
  const st = prepState(exam), [open, setOpen] = useState(null), all = new Set(exam.topics.flatMap((t) => Object.keys(t.sk ?? {})));
  const shown = SKILLS.filter((s) => [...all].some((id) => inSkill(id, s.id))), known = [...st.skills.values()].filter((s) => s.state !== 'none').length;
  const tries = attemptList(exam.id).filter((a) => a.fresh).length;
  return (
    <div class="prep-stack">
      <Forecast exam={exam} st={st} />
      <Advice exam={exam} st={st} />
      <p class="muted">Ответов: {st.answers.length}. Навыков с оценкой: {known} из {shown.length}{tries ? `. Новых полных вариантов: ${tries}` : ''}. Полоса показывает вероятный диапазон, чёрточка середину.</p>
      <section aria-labelledby="map-topics"><h2 id="map-topics" class="section__title">Виды заданий</h2><ul class="prep-map">{exam.topics.map((t) => <Cell key={t.id} name={<Txt text={`${t.tasks}: ${t.title}`} gloss={false} />} s={st.topics.get(t.id)} onOpen={() => setOpen({ topic: t.id })} />)}</ul></section>
      {AREAS.map((a) => { const list = shown.filter((s) => s.area === a.id); return list.length > 0 && <section key={a.id} aria-labelledby={`map-${a.id}`}><h2 id={`map-${a.id}`} class="section__title">{a.title}</h2><ul class="prep-map">{list.map((s) => <Cell key={s.id} name={s.title} s={st.skills.get(s.id)} onOpen={() => setOpen({ skill: s.id })} />)}</ul></section>; })}
      <section aria-labelledby="map-habits"><h2 id="map-habits" class="section__title">Скорость, память, уверенность</h2><Habits answers={st.answers} /></section>
      <Change exam={exam} st={st} />
      {open && <Details exam={exam} st={st} open={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

export default function ExamMap({ params = {} }) {
  return <PrepPage id={params.exam} page="map" title="Карта готовности">{(exam) => <Body exam={exam} />}</PrepPage>;
}
