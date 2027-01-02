import { RouteCard, GoalDialog } from './RouteCard.jsx';
import { GuestNote } from '../../components/GuestNote.jsx';
import { CountStepper } from '../../components/CountStepper.jsx';
// «Сегодня» — the learner's home (route '/'). One primary action: start (or continue) the daily
// lesson with the exact work stated («8 новых: … · 12 повторений · около 8 мин»); the learner sets how many
// new words and reviews a day. Then the streak and what to do after the words.
// First visit gets a welcome state instead of empty numbers.
import { useState } from 'preact/hooks';
import {
  Play, RotateCcw, Flame, Check, ChevronDown, Plus, Gauge,
} from 'lucide-preact';
import { schedule, names, duration } from '../path/plan.js';
import { draftForToday } from '../../study/checkpoint.js';
import {wordProgress} from '../../lib/session.js';
import {saveLesson} from '../../lib/store.js';
import { theory, progress, settings, daily, reviews, updateSettings } from '../../lib/store.js';
import { getManifest } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { dayKey, formatWeekday, formatDay, parseDay } from '../../lib/date.js';
import {
  LEVEL_NAMES, LEVEL_CAN, countLabel, plural, formatNumber, REVIEW_FORMS, DAY_FORMS, WORD_FORMS,
} from '../../lib/labels.js';
import {
  LESSON_MINUTES, sizeFor, NEW_STEPS, REVIEW_STEPS, ALL_REVIEWS, limitsOf, CONTENT_KEYS, CONTENT_LABELS, resolveContent, toggleContent, describePlan, BASE_CONTENT,
} from '../../lib/daily-plan.js';
import {
  Button, Card, Chip, Segmented, ProgressRing, LevelChip, Dialog, Skeleton, LevelPicker, Toggle,
} from '../../components/index.js';
import {
  loadCandidates, todayPlan, goalOf, isFirstRun, reviewsByDay, streakDays, visibleStreak, dueForecast, levelStats, EXTRA_NEW,
} from '../learn/plan.js';
import './today.css';

const WEEKDAY_SHORT = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const weekdayShort = (key) => WEEKDAY_SHORT[parseDay(key).getDay()];

const LESSON_FORMS = ['занятие', 'занятия', 'занятий'];
const CHIP_LABEL = { words: 'Слова', phrasal: 'Фразовые', colloc: 'Коллокации', custom: 'Мои слова', images: 'С картинок' };

import {News} from '../guide/News.jsx';
import { Homework } from '../../components/Homework.jsx';
import { TeacherWords } from '../../components/TeacherWords.jsx';
export default function Today({ now: nowProp } = {}) {
  const now = nowProp ? new Date(nowProp) : new Date();
  const today = dayKey(now);
  const config=settings.value;
  const tasks=config.usePath===false?[]:schedule(theory.value.path,config,today).tasks;
  const s=config;
  const pathMinutes=tasks.reduce((n,k)=>n+duration[k],0);
  const items = progress.value;
  const d = daily.value;
  const log = reviews.value;
  const level = s.level || 'A1';
  const { fresh: dailyNew } = limitsOf(s);
  const contentKey = [...resolveContent(s.dailyContent).set].join(',');

  // The plan itself is recomputed on every change; words are loaded again only when more of them are needed.
  const loadedState = useAsync(
    () => loadCandidates({ items: progress.peek(), settings: { ...settings.peek(), dailyNew: Math.max(30, dailyNew) } }),
    [level, Math.max(30, dailyNew), contentKey],
  );
  const manifest = useAsync(() => getManifest(), []);
  const [levelOpen, setLevelOpen] = useState(false);

  const loaded = loadedState.data;
  const plan = todayPlan({ items, loaded, settings: s, daily: d, reviewLog: log, now });
  const goal = goalOf(d, plan, today);
  const firstRun = isFirstRun(items, log, d);
  const byDay = reviewsByDay(log);
  const week = streakDays(d, byDay, { today, days: 7 });
  const streak = visibleStreak(d, byDay, { today });
  const forecast = dueForecast(items, { now, days: 7 });
  const rowLevels = new Map((loaded?.items ?? []).filter((it) => it.collection === 'words').map((it) => [it.id, it.level]));
  const { known = 0, learning = 0, total = 0 } = levelStats(items, manifest.data?.counts ?? {}, (id) => rowLevels.get(id) ?? null).levels[level] ?? {};
  const studied = known + learning;
  // Before the first lesson the page has one thing to do, unless the learner came for the grammar route or an exam.
  const [goalOpen, showGoal] = useState(false);
  const bare = firstRun && !s.exam && !theory.value.route?.level;
  const name = String(s.name ?? '').trim().split(/\s+/)[0].slice(0, 24);
  const introducedToday = [...items.values()].some((it) => it.firstSeen === today);

  const route = <RouteCard today={dayKey(now)} vocabText={describePlan(plan.estimate).replace(/ · около \d+ мин$/, '')} vocabMinutes={plan.estimate?.minutes} />;

  return (
    <div class="page today">
      <header class="page-head">
        <div class="page-head__text">
          <h1>{!firstRun && name ? `Привет, ${name}!` : 'Сегодня'}</h1>
          <p class="page-head__lead">{capitalize(formatWeekday(now, now))}</p>
        </div>
        <button type="button" class="today-level" data-feature="today-level" aria-haspopup="dialog" onClick={() => setLevelOpen(true)}>
          <LevelChip level={level} />
          <span>{LEVEL_NAMES[level]}</span>
          <ChevronDown aria-hidden="true" />
        </button>
      </header>
      {bare && <><button type="button" class="link-btn route-card__goal" onClick={()=>showGoal(true)}>Цель, время и повторение</button>
        {goalOpen && <GoalDialog open onClose={()=>showGoal(false)}/>}</>}
      {!firstRun&&!draftForToday()&&<News/>}
      <Homework />
      <TeacherWords />

      {!bare && !firstRun && route}
      <div class="today__grid">
        <PlanCard
          second={!bare && !firstRun}
          firstRun={firstRun}
          plan={plan}
          goal={goal}
          settings={s}
          pathMinutes={pathMinutes}
          loading={loadedState.loading && !loaded}
          error={loadedState.error ?? loaded?.errors?.[0] ?? null}
          onRetry={loadedState.reload}
          started={goal.started || introducedToday}
          tomorrow={forecast[1]?.n ?? 0}
        />

        {!firstRun && <StreakCard streak={streak} week={week} />}
      </div>

      {!firstRun && byDay.size > 1 && <GuestNote />}

      {!bare && firstRun && route}
      {!firstRun && config.usePath !== false && <p class="muted">Ещё есть <a href="#/path">практика по цели</a>: {tasks.length ? `${tasks.map((k) => names[k]).join(', ').toLowerCase()}, ${pathMinutes} мин` : 'на сегодня пройдена'}.</p>}

      <Dialog
        open={levelOpen}
        onClose={() => setLevelOpen(false)}
        title="Уровень"
        description="Новые слова берутся из этого уровня. Когда слова уровня закончатся, начнутся слова следующего."
        footer={<Button variant="secondary" onClick={() => setLevelOpen(false)}>Готово</Button>}
      >
        <LevelPicker
          value={level}
          onChange={(l) => { updateSettings({ level: l }); setLevelOpen(false); }}
        />
        <p class="today__dialog-note">{LEVEL_CAN[level]}</p>
        <p class="muted today__dialog-note">
          {level}: изучено {formatNumber(studied)} из {countLabel(total, ['слова', 'слов', 'слов'])}.
          {s.placement?.level ? ` По тесту уровня: ${s.placement.level}.` : ''} Сомневаешься? <a href="#/placement" onClick={() => setLevelOpen(false)}>Пройди тест уровня</a>.
        </p>
      </Dialog>
    </div>
  );
}

const capitalize = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);

// ---------------------------------------------------------------- plan (primary action)

/** How many new words and reviews a day, and what to take them from (settings.dailyNew / dailyReviews / dailyContent). */
export function LessonPickers({ settings: s }) {
  const { all, set } = resolveContent(s.dailyContent);
  const { fresh, reviews } = limitsOf(s);
  const length = LESSON_MINUTES.find((m) => { const p = sizeFor(m); return p.dailyNew === fresh && p.dailyReviews === reviews; }) ?? null;
  return (
    <div class="today-pick" data-feature="lesson-size">
      <Segmented label="Сколько времени на слова" value={length} onChange={(m) => updateSettings(sizeFor(m))} options={LESSON_MINUTES.map((m) => ({ value: m, label: `${m} мин` }))} />
      <div class="counts">
        <CountStepper label="Новых слов" value={fresh} steps={NEW_STEPS} max={500} onChange={(dailyNew) => updateSettings({ dailyNew })} />
        <CountStepper label="Повторений" value={reviews} steps={REVIEW_STEPS} all={ALL_REVIEWS} onChange={(dailyReviews) => updateSettings({ dailyReviews })} />
      </div>
      <div data-feature="lesson-listening">
        <Toggle checked={s.listening !== false} onChange={(listening) => updateSettings({ listening })} label="Задания на слух" />
      </div>
      <details class="today-pick__what">
        <summary>Что учить нового: {all ? 'всё вместе' : CONTENT_KEYS.filter((c) => set.has(c)).map((c) => CONTENT_LABELS[c].toLowerCase()).join(', ')}</summary>
        <div class="today-pick__chips" role="group" aria-label="Что учить нового">
          <Chip selected={all} onClick={() => updateSettings({ dailyContent: [...BASE_CONTENT] })}>Всё вместе</Chip>
          {CONTENT_KEYS.map((c) => (
            <Chip
              key={c}
              selected={!all && set.has(c)}
              onClick={() => updateSettings({ dailyContent: toggleContent(s.dailyContent, c) })}
              title={CONTENT_LABELS[c]}
            >
              {CHIP_LABEL[c]}
            </Chip>
          ))}
        </div>
      </details>
    </div>
  );
}

function PlanCard({ second, firstRun, plan, goal, settings: s, pathMinutes, loading, error, onRetry, started, tomorrow }) {
  const main = second ? 'secondary' : 'primary'; // the route above has the main button
  const draft=draftForToday();
  if(draft) goal={...goal,...wordProgress(draft.session),met:false};
  const line = describePlan(plan.estimate);
  const hasWork = goal.left > 0;
  const limits = limitsOf(s);
  const ring = (
    <ProgressRing
      class="today-plan__ring"
      size={104}
      stroke={8}
      value={goal.done}
      max={Math.max(goal.total, 1)}
      tone={goal.met ? 'good' : 'accent'}
      label="Цель дня"
      valueText={goal.met ? 'Цель дня выполнена' : `${goal.done} из ${goal.total}`}
    >
      {goal.met ? (
        <span class="today-plan__ring-text"><Check aria-hidden="true" /><span class="today-plan__ring-sub">готово</span></span>
      ) : (
        <span class="today-plan__ring-text">
          <span class="today-plan__ring-num">{goal.done}</span>
          <span class="today-plan__ring-sub">из {goal.total}</span>
        </span>
      )}
    </ProgressRing>
  );

  let title;
  let text;
  let note = null;
  let actions;
  if(draft) {
    title='Занятие начато';
    text=draft.session.queue.length ? 'Продолжим с последнего задания. Твои ответы сохранены.' : 'Слова пройдены. Осталось закрепить материал.';
    actions=<><Button href="#/learn" size="l" variant={main} icon={Play}>Продолжить</Button>
      <button class="link-btn" type="button" onClick={()=>{if(window.confirm('Собрать новый план? Выполненные ответы останутся в истории.'))saveLesson(null)}}>Собрать заново</button></>;
  } else if (loading && !line) {
    // Candidates are still loading: do not guess «done» or «nothing to do» yet.
    title = firstRun ? 'Первое занятие' : started ? 'Занятие начато' : 'Занятие дня';
    text = null;
    actions = <Button href="#/learn" size="l" variant={main} icon={Play}>{started ? 'Продолжить' : 'Начать занятие'}</Button>;
  } else if (firstRun) {
    title = 'Первое занятие';
    text = line
      ? `${line}. Каждое новое слово проходит четыре шага: знакомство, выбор перевода, на слух и ввод.`
      : limits.fresh ? 'Слова уровня пока не загрузились.' : 'Новых слов в плане 0. Прибавь их в «Настроить занятие».';
    actions = (
      <>
        <Button href="#/learn" size="l" icon={Play} disabled={!hasWork}>Начать занятие</Button>
        {!s.placement && <Button href="#/placement" size="l" variant="secondary" icon={Gauge}>Пройти тест уровня</Button>}
      </>
    );
  } else if (hasWork) {
    title = started ? 'Занятие начато' : 'Слова на сегодня';
    text = started ? `Осталось: ${line}` : line;
    // A missed week: nobody has to catch up in one day.
    if (plan.notes?.includes('backlog') && plan.counts.reviews) {
      note = `Накопилось ${countLabel(plan.counts.due, REVIEW_FORMS)}. Сегодня самые забытые, остальное разойдётся примерно за ${countLabel(Math.ceil(plan.counts.due / plan.counts.reviews), LESSON_FORMS)}. Новые слова можно на время убавить.`;
    } else if (!limits.reviews && plan.counts.due) note = `Накопилось к повторению: ${countLabel(plan.counts.due, WORD_FORMS)}. В плане 0 повторений, а без них новое быстро забывается.`;
    else if (plan.notes?.includes('accuracy')) note = 'В последних занятиях было много ошибок. Можно на время убавить новые слова, чтобы закрепить старые.';
    actions = (
      <>
        <Button href="#/learn" size="l" variant={main} icon={Play}>{started ? 'Продолжить' : second ? 'Начать слова' : 'Начать занятие'}</Button>
        {plan.counts.reviews > 0 && plan.counts.fresh > 0 && <Button href={`#/review?n=${plan.counts.reviews}`} size="l" variant="ghost" icon={RotateCcw}>Только повторение</Button>}
      </>
    );
  } else if (goal.met || goal.started) {
    const due = plan.counts.due ?? 0; // did not fit into the lesson
    title = 'План на сегодня выполнен';
    text = due
      ? `Ждут повторения ещё ${countLabel(due, REVIEW_FORMS)}. Они разойдутся по следующим занятиям, а если есть время, повтори часть сейчас.`
      : tomorrow
        ? `На завтра запланировано: ${countLabel(tomorrow, REVIEW_FORMS)}. Если есть время, позанимайся ещё.`
        : 'Если есть время, позанимайся ещё.';
    actions = (
      <>
        {due > 0 && <Button href={`#/review?n=${Math.min(20, due)}`} size="l" icon={RotateCcw}>Повторить {Math.min(20, due)}</Button>}
        <Button href={`#/learn?more=${EXTRA_NEW}`} size="l" variant={due ? 'secondary' : 'primary'} icon={Plus}>Ещё {EXTRA_NEW} слов</Button>
      </>
    );
  } else {
    // The learner's own zeros are the reason, not the sections.
    const due = plan?.counts?.due ?? 0;
    const off = !limits.reviews && due ? `Накопилось к повторению: ${countLabel(due, WORD_FORMS)}. В плане 0 повторений, прибавь их ниже.`
      : !limits.fresh ? 'Повторять сегодня нечего, а новых слов в плане 0. Прибавь их ниже, если хочется учить дальше.' : null;
    title = 'Сейчас учить нечего';
    text = error
      ? error.message || 'Не получилось загрузить слова.'
      : off ?? 'В выбранных разделах нет ни повторений, ни новых слов. Выбери другие разделы или добавь своё слово в словаре.';
    actions = error
      ? <Button variant="secondary" onClick={onRetry}>Попробовать ещё раз</Button>
      : <Button href="#/library?add=1" variant="secondary" icon={Plus}>Добавить слово</Button>;
  }

  return (
    <Card padding="l" class="today-plan" aria-labelledby="today-plan-title">
      <div class="today-plan__body">
        <h2 id="today-plan-title" class="today-plan__title">{title}</h2>
        {!draft && loading && !line ? (
          <Skeleton lines={1} label="Считаем план на сегодня…" />
        ) : (
          text && <p class="today-plan__work" aria-live="polite">{text}</p>
        )}
        {note && !draft && <p class="today-plan__note">{note}</p>}
        {error && hasWork && (
          <p class="today-plan__note">Не всё загрузилось, в занятии будут только повторения. <button type="button" class="link-btn" onClick={onRetry}>Попробовать ещё раз</button></p>
        )}
        <div class="today-plan__actions">{actions}</div>
        {!draft && (firstRun
          ? <details class="today-plan__more"><summary>Настроить занятие</summary><LessonPickers settings={s} /></details>
          : <LessonPickers settings={s} />)}
        {!goal.met && hasWork && pathMinutes>0 && <p class="muted today-plan__then">Затем практика по цели · {pathMinutes} мин</p>}
      </div>
      {!firstRun && !(loading && !line) && (goal.total > 0 || goal.met) && ring}
    </Card>
  );
}

// ---------------------------------------------------------------- streak
const STATE_TEXT = { goal: 'день засчитан', active: 'были занятия, цель не выполнена', none: 'занятий не было' };

function StreakCard({ streak, week }) {
  return (
    <Card padding="l" class="today-card today-streak" aria-labelledby="today-streak-title">
      <h2 id="today-streak-title" class="today-card__title">Серия</h2>
      <p class="today-streak__value">
        <Flame class={streak ? 'today-streak__flame is-on' : 'today-streak__flame'} aria-hidden="true" />
        {streak ? (
          <span><strong class="tabular">{formatNumber(streak)}</strong> {plural(streak, DAY_FORMS)} подряд</span>
        ) : (
          <span>Серии пока нет</span>
        )}
      </p>
      <ol class="today-week" aria-label="Последние 7 дней">
        {week.map((day) => (
          <li key={day.key} class={`today-day today-day--${day.state}${day.today ? ' is-today' : ''}`}>
            <span class="today-day__mark" aria-hidden="true">{day.state === 'goal' && <Check />}</span>
            <span class="today-day__label" aria-hidden="true">{day.today ? 'сег.' : weekdayShort(day.key)}</span>
            <span class="visually-hidden">{`${day.today ? 'Сегодня' : capitalize(weekdayShort(day.key))}, ${formatDay(day.key)}: ${STATE_TEXT[day.state]}`}</span>
          </li>
        ))}
      </ol>
      <p class="today-card__hint">День засчитывается, когда занятие закончено или сделано 10 повторений.</p>
    </Card>
  );
}
