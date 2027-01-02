// «/exams/:exam/plan»: today, the settings of the preparation and the calendar up to the exam.
import { useMemo, useState } from 'preact/hooks';
import { ArrowRight, CalendarDays, Check, Circle, CircleDot, Settings2 } from 'lucide-preact';
import { Button, Card, Chip, Dialog, Field, Segmented, Select, TextInput, cx } from '../../../components/index.js';
import { addDays, dayKey, daysBetween, formatDay } from '../../../lib/date.js';
import { DAY_FORMS, countLabel } from '../../../lib/labels.js';
import { href } from '../../../lib/router.js';
import { settings, updateSettings } from '../../../lib/store.js';
import { scaleTop } from '../model.js';
import { SHORT, blockView } from './blocks.js';
import { PLAN_MODES, SESSION, VARIANT_GAP, WEEKDAYS, buildPlan, defaultPlan, lostVariants, minutesOn, moveDay, planState, resetDay, setDay, todayPlan } from './plan.js';
import { PrepPage } from './shared.jsx';
import { attemptList, events, examDate, savePlan, savedPlan } from './state.js';
import { wordsToday } from './words.js';

const MIXES = [{ value: 50, label: 'Поровну' }, { value: 100, label: 'Только экзамен' }, { value: 0, label: 'Только общий' }, { value: -1, label: 'Свои доли' }];
const min = (n) => `${n} мин`;

/** The form is never required: without it the plan takes half an hour six days a week. */
function Setup({ exam, plan, onClose }) {
  const [f, set] = useState(plan), [date, setDate] = useState(examDate(exam.id) ?? ''), [own, setOwn] = useState(![0, 50, 100].includes(plan.mix));
  const put = (patch) => set({ ...f, ...patch }), top = scaleTop(exam.variant?.scale) ?? 100, today = dayKey();
  const score = (v) => (v === '' ? null : Math.max(0, Math.min(top, Math.round(Number(v)) || 0)));
  const formats = f.formats ?? exam.topics.map((t) => t.id);
  const save = () => {
    updateSettings({ exam: { id: exam.id, date: date >= today ? date : null } });
    savePlan(exam.id, { ...f, formats: formats.length === exam.topics.length || !formats.length ? null : formats });
    onClose();
  };
  return (
    <Dialog open onClose={onClose} title="Настройка плана" description="Любое поле можно пропустить и вернуться к нему позже." footer={<Button onClick={save}>Сохранить</Button>}>
      <div class="prep-form">
        <fieldset><legend>Что сдаёшь</legend><Segmented label="Что сдаёшь" value={f.kind} onChange={(kind) => put({ kind })} options={[{ value: 'ce', label: 'ЦЭ' }, { value: 'ct', label: 'ЦТ' }, { value: 'both', label: 'Пока не решил' }]} /></fieldset>
        <div class="prep-form__row">
          <Field label="Дата экзамена" hint="Точную дату смотри на сайте РИКЗ"><TextInput type="date" min={today} value={date} onInput={(e) => setDate(e.currentTarget.value)} /></Field>
          <Field label="Цель, баллов" optional><TextInput type="number" inputMode="numeric" min="0" max={top} value={f.target ?? ''} onInput={(e) => put({ target: score(e.currentTarget.value) })} /></Field>
          <Field label="Последний результат" optional hint="С пробного или прошлого экзамена"><TextInput type="number" inputMode="numeric" min="0" max={top} value={f.now ?? ''} onInput={(e) => put({ now: score(e.currentTarget.value) })} /></Field>
        </div>
        <fieldset><legend>Минут в день</legend><p class="muted">Ноль значит выходной.</p>
          <div class="prep-week">{WEEKDAYS.map((d, i) => <Field key={d} label={d}><Select value={f.week[i]} onChange={(e) => put({ week: f.week.map((x, j) => (j === i ? Number(e?.currentTarget?.value ?? e) : x)) })}>{SESSION.map((m) => <option key={m} value={m}>{m ? min(m) : 'выходной'}</option>)}</Select></Field>)}</div>
        </fieldset>
        <fieldset><legend>Как сочетать с общим английским</legend>
          <Segmented label="Как сочетать" value={own ? -1 : f.mix} onChange={(v) => { setOwn(v === -1); if (v >= 0) put({ mix: v }); }} options={MIXES} />
          {own && <Field label={`Экзамен: ${f.mix}% времени`}><input type="range" min="10" max="90" step="10" value={f.mix} onInput={(e) => put({ mix: Number(e.currentTarget.value) })} /></Field>}
          <p class="muted">План один: доля экзамена попадёт в «Занятие дня» вместе со словами и остальными навыками.</p>
        </fieldset>
        <fieldset><legend>Темп</legend><Select aria-label="Темп" value={f.mode} onChange={(e) => put({ mode: e?.currentTarget?.value ?? e })}><option value="auto">Подобрать по дате</option>{['long', 'intense', 'month', 'keep'].map((m) => <option key={m} value={m}>{PLAN_MODES[m].title}</option>)}</Select></fieldset>
        <fieldset><legend>Виды заданий</legend><div class="prep-pick">{exam.topics.map((t) => <Chip key={t.id} selected={formats.includes(t.id)} onClick={() => put({ formats: formats.includes(t.id) ? formats.filter((x) => x !== t.id) : [...formats, t.id] })}>{t.tasks}</Chip>)}</div></fieldset>
      </div>
    </Dialog>
  );
}

const MARK = { done: Check, part: CircleDot, todo: Circle };
export function Blocks({ exam, blocks, tries }) {
  const next = blocks.find((b) => b.state !== 'done');
  return (
    <ol class="prep-blocks">{blocks.map((b) => {
      const v = blockView(exam, b, tries), Icon = MARK[b.state];
      return <li key={b.id} class={cx(b.state === 'done' && 'is-done', b === next && 'is-next')}><a href={href(v.to)}><Icon aria-hidden="true" /><span><strong>{v.title}</strong><span class="muted">{v.text}</span></span><span class="muted">{b.state === 'done' ? 'готово' : b.state === 'part' ? `${b.done} из ${b.n}` : min(b.minutes)}</span></a></li>;
    })}</ol>
  );
}

function DayDialog({ exam, plan, day, state, date, onClose }) {
  const today = dayKey(), [to, setTo] = useState(addDays(day.date, 1)), now = minutesOn(plan, day.date), canMove = Boolean(to) && to >= today && to !== day.date;
  const [ask, setAsk] = useState(null); // a change that takes a variant away waits for a second button: { plan, minutes }
  const next = ask?.plan ?? (now > 0 && canMove ? moveDay(plan, day.date, to) : null);
  const lostBy = (changed) => lostVariants(exam, plan, changed, state, { date, today });
  const lost = useMemo(() => (next ? lostBy(next) : []), [exam, plan, day.date, to, ask, state, date, today]);
  const save = (changed) => { savePlan(exam.id, changed); onClose(); };
  const act = (changed, minutes) => { if (lostBy(changed).length) setAsk({ plan: changed, minutes }); else save(changed); };
  const warning = lost.length > 0 && <p role="alert">{lost.length === 1 ? 'Полный вариант' : 'Полные варианты'} {lost.map((d) => formatDay(d)).join(', ')} {lost.length === 1 ? 'выпадет' : 'выпадут'} из плана. Чтобы вариант остался, дай ему длинный день не дальше чем за {countLabel(VARIANT_GAP, DAY_FORMS)} от обычного и не ближе {VARIANT_GAP} дней к другому варианту.</p>;
  const choices = [...new Set([...SESSION, now])].sort((a, b) => a - b);
  return (
    <Dialog open onClose={onClose} title={formatDay(day.date)} size="s">
      <div class="prep-form">
        <Field label="Сколько заниматься" hint="Вместе с общим английским"><Select value={ask?.minutes ?? now} onChange={(e) => { const m = Number(e?.currentTarget?.value ?? e); if (m === now) setAsk(null); else act(setDay(plan, day.date, m), m); }}>{choices.map((m) => <option key={m} value={m}>{m ? min(m) : 'выходной'}</option>)}</Select></Field>
        {ask && <>{warning}<Button variant="secondary" onClick={() => save(ask.plan)}>Всё равно изменить</Button><Button variant="ghost" onClick={() => setAsk(null)}>Оставить как есть</Button></>}
        {!ask && now > 0 && <><Field label="Перенести занятие на"><TextInput type="date" min={today} value={to} onInput={(e) => setTo(e.currentTarget.value)} /></Field>
          {warning}
          <Button variant="secondary" disabled={!canMove} onClick={() => save(next)}>Перенести</Button></>}
        {!ask && day.changed && <Button variant="ghost" onClick={() => act(resetDay(plan, day.date))}>Вернуть как было</Button>}
      </div>
    </Dialog>
  );
}

function Body({ exam }) {
  const saved = savedPlan(exam.id), plan = saved ?? defaultPlan(), date = examDate(exam.id), today = dayKey(), list = events(exam.id), tries = attemptList(exam.id);
  const [setup, openSetup] = useState(false), [day, openDay] = useState(null), [length, setLength] = useState(14);
  const words = wordsToday(today);
  const now = useMemo(() => todayPlan(exam, plan, list, { date, today, words }), [exam, plan, list, date, today, words]);
  const state = useMemo(() => planState(exam, list), [exam, list, today]);
  const days = useMemo(() => buildPlan(exam, plan, state, { date, today, length }).slice(1), [exam, plan, state, date, today, length]);
  const left = date ? daysBetween(today, date) : null, mode = now && PLAN_MODES[now.mode];
  const extra = now?.blocks.every((b) => b.state === 'done');
  return (
    <div class="prep-stack">
      <Card class="prep-card" padding="l">
        <div class="prep-day__head"><h2>Сегодня</h2><Button size="s" variant="ghost" icon={Settings2} onClick={() => openSetup(true)}>Настроить</Button></div>
        <p class="muted">{left > 0 ? `До экзамена ${countLabel(left, DAY_FORMS)}. ` : left === 0 ? 'Экзамен сегодня. Удачи! ' : ''}{mode && `${mode.title}. ${mode.text}.`}</p>
        {now?.mode === 'back' && <p>Был перерыв, поэтому первые дни короче. Пропущенное не копится.</p>}
        {!now || now.rest ? <p>{plan.mix === 0 ? 'Сейчас выбран только общий английский.' : now?.eve ? 'Завтра экзамен. Сегодня отдохни и ляг пораньше.' : 'Сегодня выходной. Если хочется позаниматься, возьми короткое повторение.'}</p> : <Blocks exam={exam} blocks={now.blocks} tries={tries} />}
        {!now?.rest && extra && <p role="status">На сегодня всё. Лишнее занятие не сделает завтрашнее короче.</p>}
        {!saved && <p class="muted">Это план по умолчанию: полчаса шесть дней в неделю, половина времени на экзамен. <button type="button" class="link-btn" onClick={() => openSetup(true)}>Настроить под себя</button></p>}
        {!saved && settings.value.exam?.id !== exam.id && <div><Button variant="secondary" icon={CalendarDays} onClick={() => { updateSettings({ exam: { id: exam.id, date: null } }); savePlan(exam.id, {}); }}>Добавить план в «Занятие дня»</Button></div>}
      </Card>
      {days.length > 0 && <section aria-labelledby="plan-days">
        <h2 id="plan-days" class="section__title">Дальше</h2>
        <p class="muted">План пересчитывается каждый день по твоим ответам. Нажми «Изменить», чтобы перенести день или поменять время.</p>
        <ol class="prep-days">{days.map((d) => <li key={d.date} class={cx('prep-day', d.rest && 'is-rest')}>
          <div class="prep-day__head"><strong>{formatDay(d.date)}</strong><span class="muted">{d.rest ? d.eve ? 'отдых' : 'выходной' : min(d.minutes)}</span></div>
          {!d.rest && <ul>{d.blocks.map((b) => <li key={b.id}>{SHORT[b.kind]}{b.topic ? ` ${exam.topics.find((t) => t.id === b.topic)?.tasks}` : ''}, {min(b.minutes)}</li>)}</ul>}
          <Button size="s" variant="ghost" aria-label={`Изменить ${formatDay(d.date)}`} onClick={() => openDay(d)}>{d.changed ? 'Изменено' : 'Изменить'}</Button>
        </li>)}</ol>
        {length < 56 && (left == null || left > length) && <p><Button variant="secondary" iconRight={ArrowRight} onClick={() => setLength(length + 14)}>Ещё две недели</Button></p>}
      </section>}
      {setup && <Setup exam={exam} plan={plan} onClose={() => openSetup(false)} />}
      {day && <DayDialog exam={exam} plan={plan} day={day} state={state} date={date} onClose={() => openDay(null)} />}
    </div>
  );
}

export default function Plan({ params = {} }) {
  return <PrepPage id={params.exam} page="plan" title="План подготовки">{(exam) => <Body exam={exam} />}</PrepPage>;
}
