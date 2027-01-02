// «Сегодня»: the one route of the site. What to do today, step by step, with minutes and what is done already;
// under it what deserves attention and the week. The plan is counted in lib/route.js from the goal and the journal.
import { useMemo, useState } from 'preact/hooks';
import { ArrowRight, Check, Settings2, Timer } from 'lucide-preact';
import { Button, Card, Dialog, cx } from '../../components/index.js';
import { getExamsIndex, getLessonsIndex } from '../../lib/data.js';

import { useAsync } from '../../lib/hooks.js';
import { lastDays, timeOf, workByDay } from '../../lib/journal.js';
import { DAY_FORMS, MINUTE_FORMS, WORD_FORMS, countLabel, LEVELS } from '../../lib/labels.js';
import { vocabulary } from '../../lib/mastery.js';
import { href } from '../../lib/router.js';
import { WEEKS, accuracyBySkill, comeback, goalOfProfile, minutesOf, planDay, weakSkills, weekOf } from '../../lib/route.js';
import { slipProfile } from '../../lib/slips.js';
import { flush, daily, progress, reviews, settings, theory } from '../../lib/store.js';
import { learningPlan } from '../../lib/training.js';
import { activeDates } from '../path/plan.js';
import { LATER_DAYS, PARTS, themesFor } from '../themes/themes.js';
import { currentTheme } from '../themes/state.js';
import { examStep } from '../exams/progress.js';
import { stepView } from '../exams/ExamPlan.jsx';
import { blockView } from '../exams/prep/blocks.js';
import { minutesOn, todayPlan } from '../exams/prep/plan.js';
import { attemptList, events, savedPlan } from '../exams/prep/state.js';
import { wordsToday } from '../exams/prep/words.js';
import { stripMarkup } from '../grammar/model.js';
import { GoalForm, saveGoal } from '../onboarding/GoalForm.jsx';
import { grammarStep } from './grammar-step.js';
import './route-card.css';

const SECTION = { reading: '/reading', listening: '/listening', speaking: '/dialogs', writing: '/writing' };
const SECTION_TEXT = { reading: 'Текст твоего уровня с вопросами', listening: 'Слова и фразы на слух', speaking: 'Диалог со свободными ответами', writing: 'Письменное задание твоего уровня' };

/** Everything the page needs, in one place for the card and its tests. `exam`: the saved plan of the exam, whose minutes of the day are then the minutes of the whole day. */
export function routeToday({ settings: s, theory: th, log, items, daily: d, today, exam = null }) {
  const goal = goalOfProfile(s, th), dates = activeDates(th.path ?? {});
  const work = workByDay(log, th.days, dates);
  const weak = weakSkills(accuracyBySkill(log, th));
  const back = comeback(work, today);
  const day = exam ? minutesOn(exam, today) : 0, mix = exam ? exam.mix ?? 50 : 0, minutes = day || minutesOf(s);
  // One plan, not two: the exam takes its share of the day, the other skills are planned in what is left.
  const own = exam ? Math.max(5, Math.round(minutes * (1 - (day ? mix : 0) / 100))) : minutes;
  const steps = planDay({ goal: exam ? { ...goal, exam: false, ...(mix === 100 && day ? { share: { vocab: 1 } } : {}) } : goal, minutes: own, work, today, weak, quiet: s.listening === false, lessonDone: d?.date === today && Boolean(d.lessonDone), part: back?.part ?? 1 });
  const theme = currentTheme(th, themesFor(s.level), PARTS, LATER_DAYS, today);
  return { goal, work, weak, back, minutes, steps, theme, week: weekOf(s, [...work.keys()].sort()[0], today) };
}

/** Where a step leads and what it is about. The theme of the day binds the skills, exam goals keep their own tasks. */
function stepLink({ skill }, { theme, goal, grammar, exam, vocabText }) {
  const part = theme && !theme.later && !(goal.exam && ['grammar', 'reading'].includes(skill)) ? theme.left.find((p) => p.skill === skill) : null;
  if (skill === 'vocab') return { to: '/learn', text: vocabText || 'Новые слова и повторение' };
  if (skill === 'exam') return exam ? { to: exam.to, text: `${stripMarkup(exam.title)}. ${exam.text}` } : { to: '/exams', text: 'Выбери экзамен и начни с первого задания' };
  if (part) return { to: `/themes/${theme.theme.id}?part=${part.id}`, text: `Тема «${theme.theme.title}»` };
  if (skill === 'grammar') return grammar ? { to: grammar.to, text: grammar.title } : { to: '/grammar', text: 'Урок по выбору' };
  return { to: SECTION[skill], text: SECTION_TEXT[skill] };
}

function Attention({ rows }) {
  if (!rows.length) return null;
  return (
    <section class="route-side" aria-labelledby="route-attention">
      <h3 id="route-attention">Стоит обратить внимание</h3>
      <ul role="list">{rows.map((r) => <li key={r.title}><a href={href(r.to)}>{r.title}</a><span class="muted">{r.text}</span></li>)}</ul>
    </section>
  );
}

function Week({ work, items, plan, today }) {
  const days = lastDays(today, 7), from = days.at(-1);
  const kept = [...items.values()].filter((it) => it.skill?.later?.[1] >= from).length;
  const memory = plan.memory[0], spoken = Math.round(days.reduce((n, d) => n + (work.get(d)?.speaking?.[1] ?? 0), 0) / 60_000);
  return (
    <section class="route-side" aria-labelledby="route-week">
      <h3 id="route-week">На этой неделе</h3>
      <dl>
        <div><dt>Занятий</dt><dd>{countLabel(days.filter((d) => work.has(d)).length, DAY_FORMS)}, {Math.round(timeOf(work, days) / 60_000)} мин</dd></div>
        <div><dt>Закреплено</dt><dd>{countLabel(kept, WORD_FORMS)}</dd></div>
        <div><dt>Помнишь через неделю</dt><dd>{memory.tested ? `${Math.round((memory.ok / memory.tested) * 100)}%` : 'пока рано судить'}</dd></div>
        <div><dt>Разговор</dt><dd>{spoken} мин</dd></div>
      </dl>
      <a href={href('/report')}>Отчёт за неделю</a>
    </section>
  );
}

export function GoalDialog({ open, onClose }) {
  const s = settings.value;
  const [share, setShare] = useState(s.activeShare ?? null);
  const [goal, setGoal] = useState(goalOfProfile(s, theory.value).id), [minutes, setMinutes] = useState(minutesOf(s));
  return (
    <Dialog open={open} onClose={onClose} title="Цель и время" description="От цели зависит, сколько времени достанется каждому навыку. Число слов в занятии подстроится, его можно поменять отдельно."
      footer={<Button onClick={async () => { saveGoal(goal, minutes, { activeShare: share }); await flush(); onClose(); }}>Сохранить</Button>}>
      <GoalForm share={share} onShare={setShare} goal={goal} minutes={minutes} onGoal={setGoal} onMinutes={setMinutes} />
    </Dialog>
  );
}

export function RouteCard({ today, vocabText = '', vocabMinutes = 0 }) {
  const s = settings.value, th = theory.value, items = progress.value, log = reviews.value;
  const [form, edit] = useState(false);
  const plan = s.goal !== 'auto' && s.exam?.id ? savedPlan(s.exam.id) : null;
  const r = useMemo(() => routeToday({ settings: s, theory: th, log, items, daily: daily.value, today, exam: plan }), [s, th, log, items, daily.value, today, plan]);
  const memory = useMemo(() => learningPlan(log, items), [log, items]);
  const lessons = useAsync(() => getLessonsIndex().catch(() => null), []);
  const exams = useAsync(() => (s.exam?.id ? getExamsIndex().catch(() => null) : null), [s.exam?.id]);
  const mine = exams.data?.exams?.find((e) => e.id === s.exam?.id);
  const answers = mine && plan ? events(mine.id) : null, words = wordsToday(today);
  const day = useMemo(() => (answers ? todayPlan(mine, plan, answers, { date: s.exam.date, today, words }) : null), [mine, plan, answers, s.exam?.date, today, words]);
  const doneExam = !plan && daily.value.exam > 0;
  const steps = r.steps.map((x) => (x.skill === 'exam' && doneExam ? { ...x, state: 'done' } : x));
  // Until the learner names a time, the lesson keeps its own size, so its real minutes are shown.
  if (!s.minutes && vocabMinutes && steps[0]?.state !== 'done') steps[0] = { ...steps[0], minutes: vocabMinutes };
  // An exam chosen without the goal «экзамен» still has its step.
  // With a plan of the exam its own blocks say what to do; a day off or «только общий» leaves the step out.
  const blocks = day?.blocks.filter((b) => b.kind !== 'words') ?? [], block = blocks.find((b) => b.state !== 'done') ?? blocks.at(-1);
  if (block) steps.push({ skill: 'exam', label: mine.short ?? mine.title, minutes: blocks.reduce((n, b) => n + b.minutes, 0), state: blocks.every((b) => b.state === 'done') ? 'done' : blocks.some((b) => b.done) ? 'part' : 'todo' });
  else if (mine && !plan && !steps.some((x) => x.skill === 'exam')) steps.push({ skill: 'exam', label: mine.short ?? mine.title, minutes: 5, state: r.work.get(today)?.exam || doneExam ? 'done' : 'todo' });
  const about = { theme: r.theme, goal: r.goal, grammar: grammarStep(lessons.data, th.route, today), exam: block ? blockView(mine, block, attemptList(mine.id)) : mine ? stepView(mine, examStep(th, mine)) : null, vocabText };
  const next = steps.find((x) => x.state !== 'done'), begun = steps.some((x) => x.state !== 'todo');
  const total = steps.reduce((n, x) => n + x.minutes, 0);
  const slips = slipProfile(th.slips, log, today).filter((x) => x.n >= 2), ready = vocabulary(items).ready.length;
  const due = memory.mistakes.length;
  const attention = [
    r.theme?.later && { to: `/themes/${r.theme.theme.id}?part=later`, title: `Слова темы «${r.theme.theme.title}»`, text: 'Проверь их в новой ситуации' },
    slips[0] && { to: slips[0].to, title: slips[0].label, text: `Ошибок за месяц: ${slips[0].n}` },
    ready >= 5 && !slips[0]?.to.includes('list=ready') && { to: '/practice/spelling?c=all&list=ready&n=20', title: 'Пора писать по памяти', text: `${countLabel(ready, WORD_FORMS)} узнаёшь, но ещё не пишешь` },
    due >= 3 && { to: '/coach', title: 'Слова с ошибками', text: `Пока не закрепились: ${due}` },
  ].filter(Boolean).slice(0, 3);
  const level = s.level || 'A1', aim = LEVELS[LEVELS.indexOf(level) + 1];
  return (
    <Card padding="l" class="route-card" aria-labelledby="route-title">
      <div class="route-card__head">
        <p class="muted">Английский {level}{aim ? ` → ${aim}` : ''} · неделя {r.week} из {WEEKS}</p>
        <button type="button" class="link-btn route-card__goal" onClick={() => edit(true)}><Settings2 aria-hidden="true" /> Цель: {r.goal.label}</button>
      </div>
      {r.back?.first && <p class="route-card__back">Рады снова тебя видеть. Перерыв был {countLabel(r.back.days, DAY_FORMS)}, поэтому сегодня занятие короткое, а за несколько дней оно вернётся к обычной длине. Нагонять пропущенное не нужно.</p>}
      <h2 id="route-title">{next ? `Сегодня · ${countLabel(total, MINUTE_FORMS)}` : 'План на сегодня выполнен'}</h2>
      <details>
        <summary>Почему такой план?</summary>
        <p>{r.goal.text}. Учитываем время за последние семь дней и чередуем навыки.</p>
        {r.weak.length>0&&<p>Больше времени на навыки, где верно меньше 75% из как минимум 20 ответов.</p>}
        <p>Сначала вернутся слова, которые легче забыть. Среди новых приоритет у твоей очереди. После серии уверенных ответов чаще появляются слова повышенной сложности в пределах уровня.</p>
      </details>
      <ol class="route-steps">
        {steps.map((x) => {
          const l = stepLink(x, about);
          return (
            <li key={x.skill} class={cx(`is-${x.state}`, next === x && 'is-next')} style={{ '--skill': `var(--skill-${x.skill})` }}>
              <a href={href(l.to)}>
                <span class="route-steps__mark" aria-hidden="true">{x.state === 'done' && <Check />}</span>
                <span class="route-steps__text"><strong>{x.label}</strong><span class="muted">{l.text}</span></span>
                <span class="route-steps__min tabular">{x.minutes} мин</span>
                <span class="visually-hidden">{x.state === 'done' ? 'Сделано' : x.state === 'part' ? 'Начато' : 'Ещё не начато'}</span>
              </a>
            </li>
          );
        })}
      </ol>
      <div class="route-card__actions">
        {next && <Button size="l" iconRight={ArrowRight} href={href(stepLink(next, about).to)}>{begun ? 'Продолжить занятие' : 'Начать занятие'}</Button>}
        {!next && <Button size="l" variant="secondary" href={href('/themes')}>Позаниматься ещё</Button>}
        <Button size="l" variant="ghost" icon={Timer} href={href('/quick')}>Есть только 3 минуты</Button>
      </div>
      {r.weak.length > 0 && <p class="muted">Навыкам, где больше ошибок, план даёт больше времени.</p>}
      <div class="route-card__more">
        <Attention rows={attention} />
        <Week work={r.work} items={items} plan={memory} today={today} />
      </div>
      <GoalDialog key={String(form)} open={form} onClose={() => edit(false)} />
    </Card>
  );
}
