import { NextSteps } from './NextSteps.jsx';
import { GuestNote } from '../../components/GuestNote.jsx';
import {CustomMinutes} from '../../components/CustomMinutes.jsx';
// «Сегодня» — the learner's home (route '/'). One primary action: start (or continue) the daily
// lesson with the exact work stated («15 мин · 12 повторений · 8 новых: …»); the learner picks the
// length and what to learn; then the daily goal, streak, due forecast, level and quick links.
// First visit gets a welcome state instead of empty numbers.
import { useState } from 'preact/hooks';
import {
  Play, RotateCcw, Flame, Check, BookOpen, Waypoints, Headphones, Blocks, Plus, Gauge, CalendarCheck, Link2,
} from 'lucide-preact';
import { schedule, names, duration } from '../path/plan.js';
import {draftForToday, planHelp} from '../../study/checkpoint.js';
import {wordProgress} from '../../lib/session.js';
import {saveLesson} from '../../lib/store.js';
import { theory, progress, settings, daily, reviews, updateSettings } from '../../lib/store.js';
import { getManifest } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { dayKey, formatWeekday, formatDay, parseDay } from '../../lib/date.js';
import {
  LEVEL_NAMES, countLabel, plural, formatNumber, REVIEW_FORMS, DAY_FORMS,
} from '../../lib/labels.js';
import {
  DURATIONS, CONTENT_KEYS, CONTENT_LABELS, resolveContent, toggleContent, minutesOf, describePlan, BASE_CONTENT,
} from '../../lib/daily-plan.js';
import {
  Button, Card, Chip, ProgressRing, ProgressBar, LevelChip, Dialog, Skeleton, LevelPicker, Segmented,
} from '../../components/index.js';
import {
  loadCandidates, todayPlan, goalOf, isFirstRun, reviewsByDay, streakDays, visibleStreak, dueForecast, levelStats, EXTRA_MINUTES,
} from '../learn/plan.js';
import { BarChart } from '../stats/BarChart.jsx';
import './today.css';

const WEEKDAY_SHORT = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const weekdayShort = (key) => WEEKDAY_SHORT[parseDay(key).getDay()];

const QUICK_LINKS = [
  { href: '#/library', icon: BookOpen, title: 'Словарь', text: 'Все слова, поиск и твои списки' },
  { href: '#/collocations', icon: Link2, title: 'Коллокации', text: 'Слова, которые живут вместе' },
  { href: '#/map', icon: Waypoints, title: 'Карта слов', text: 'Слова и связи между ними' },
  { href: '#/listening', icon: Headphones, title: 'Аудирование', text: 'Слова и предложения на слух, диктант' },
  { href: '#/phrasal', icon: Blocks, title: 'Фразовые глаголы', text: 'По частицам и главным глаголам' },
];

const DURATION_OPTIONS = DURATIONS.map((m) => ({ value: m, label: String(m) }));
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
  const s={...config,pathMinutes:tasks.reduce((n,k)=>n+duration[k],0)};
  const items = progress.value;
  const d = daily.value;
  const log = reviews.value;
  const level = s.level || 'A1';
  const dailyNew = s.dailyNew ?? 10;
  const contentKey = [...resolveContent(s.dailyContent).set].join(',');

  // Candidates are loaded once for the longest lesson; the plan itself is recomputed on every change.
  const loadedState = useAsync(
    () => loadCandidates({ items: progress.peek(), settings: { ...settings.peek(), dailyMinutes: Math.max(45,minutesOf(s.dailyMinutes)) }, minutes: Math.max(45,minutesOf(s.dailyMinutes)) }),
    [level, dailyNew, contentKey,Math.max(45,minutesOf(s.dailyMinutes))],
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
  const stats = levelStats(items, manifest.data?.counts ?? {}, (id) => rowLevels.get(id) ?? null);
  // Before the first lesson the page has one thing to do, unless the learner came for the grammar route or an exam.
  const bare = firstRun && !s.exam && !theory.value.route?.level;
  const introducedToday = [...items.values()].some((it) => it.firstSeen === today);

  return (
    <div class="page today">
      <header class="page-head">
        <div class="page-head__text">
          <h1>Сегодня</h1>
          <p class="page-head__lead">{capitalize(formatWeekday(now, now))}</p>
        </div>
      </header>
      {!firstRun&&!draftForToday()&&<News/>}
      <Homework />
      <TeacherWords />

      <div class="today__grid">
        <PlanCard
          firstRun={firstRun}
          plan={plan}
          goal={goal}
          settings={s}
          loading={loadedState.loading && !loaded}
          error={loadedState.error ?? loaded?.errors?.[0] ?? null}
          onRetry={loadedState.reload}
          started={goal.started || introducedToday}
          tomorrow={forecast[1]?.n ?? 0}
        />

        {!firstRun && (
          <>
            <StreakCard streak={streak} week={week} />
            <ForecastCard forecast={forecast} />
          </>
        )}

        <LevelCard
          level={level}
          stat={stats.levels[level]}
          placement={s.placement}
          onChange={() => setLevelOpen(true)}
        />
      </div>

      {!firstRun && byDay.size > 1 && <GuestNote />}

      {!bare && <NextSteps practice={firstRun || config.usePath === false ? null : {
        text: tasks.length ? `${tasks.map((k) => names[k]).join(' · ')} · ${s.pathMinutes} мин` : 'Чтение, диалоги и письмо под твою цель',
        done: !tasks.length,
      }} />}

      {!bare && <section class="section" aria-labelledby="today-links">
        <h2 id="today-links" class="section__title">Разделы</h2>
        <div class="today__links">
          {QUICK_LINKS.map((l) => (
            <Card key={l.href} href={l.href} class="today-link">
              <span class="today-link__icon" aria-hidden="true"><l.icon /></span>
              <span class="today-link__text">
                <span class="today-link__title">{l.title}</span>
                <span class="today-link__hint">{l.text}</span>
              </span>
            </Card>
          ))}
        </div>
      </section>}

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
        <p class="muted today__dialog-note">
          Не уверен в уровне? <a href="#/placement" onClick={() => setLevelOpen(false)}>Пройди тест уровня</a>.
        </p>
      </Dialog>
    </div>
  );
}

const capitalize = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);

// ---------------------------------------------------------------- plan (primary action)

/** Length and content pickers of the daily lesson (saved in settings.dailyMinutes / dailyContent). */
export function LessonPickers({ settings: s }) {
  const { all, set } = resolveContent(s.dailyContent);
  return (
    <div class="today-pick">
      <div class="today-pick__row">
        <span class="today-pick__label" id="today-minutes-label">Сколько времени, минут</span>
        <Segmented
          block
          aria-labelledby="today-minutes-label"
          class="today-pick__minutes"
          options={DURATION_OPTIONS}
          value={minutesOf(s.dailyMinutes)}
          onChange={(m) => updateSettings({ dailyMinutes: m })}
        />
        <CustomMinutes choices={DURATIONS} value={minutesOf(s.dailyMinutes)} onChange={dailyMinutes=>updateSettings({dailyMinutes})}/>
      </div>
      <div class="today-pick__row">
        <span class="today-pick__label" id="today-content-label">Что учить нового</span>
        <div class="today-pick__chips" role="group" aria-labelledby="today-content-label">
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
      </div>
    </div>
  );
}

function PlanCard({ firstRun, plan, goal, settings: s, loading, error, onRetry, started, tomorrow }) {
  const draft=draftForToday();
  if(draft) goal={...goal,...wordProgress(draft.session),met:false};
  const line = describePlan(plan.estimate);
  const hasWork = goal.left > 0;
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
    actions=<><Button href="#/learn" size="l" icon={Play}>Продолжить</Button>
      <button class="link-btn" type="button" onClick={()=>{if(window.confirm('Собрать новый план? Выполненные ответы останутся в истории.'))saveLesson(null)}}>Собрать заново</button></>;
  } else if (loading && !line) {
    // Candidates are still loading: do not guess «done» or «nothing to do» yet.
    title = firstRun ? 'Первое занятие' : started ? 'Занятие начато' : 'Занятие дня';
    text = null;
    actions = <Button href="#/learn" size="l" icon={Play}>{started ? 'Продолжить' : 'Начать занятие'}</Button>;
  } else if (firstRun) {
    title = 'Первое занятие';
    text = line
      ? `${line}. Каждое новое слово проходит четыре шага: знакомство, выбор перевода, на слух и ввод.`
      : 'Слова уровня пока не загрузились.';
    actions = (
      <>
        <Button href="#/learn" size="l" icon={Play} disabled={!hasWork}>Начать занятие</Button>
        {!s.placement && <Button href="#/placement" size="l" variant="secondary" icon={Gauge}>Пройти тест уровня</Button>}
      </>
    );
  } else if (hasWork) {
    title = started ? 'Занятие начато' : 'Занятие дня';
    text = started ? `Осталось: ${line}` : line;
    // A missed week: say why there are so few new words, and that nobody has to catch up in one day.
    if (plan.notes?.includes('backlog') && plan.counts.reviews) {
      note = `Накопилось ${countLabel(plan.counts.due, REVIEW_FORMS)}. Сегодня самые забытые, остальное разойдётся примерно за ${countLabel(Math.ceil(plan.counts.due / plan.counts.reviews), LESSON_FORMS)}. Новых слов пока меньше.`;
    } else if (plan.notes?.includes('accuracy')) note = 'Новых слов сегодня меньше: сначала закрепим те, в которых были ошибки.';
    actions = (
      <>
        <Button href="#/learn" size="l" icon={Play}>{started ? 'Продолжить' : 'Начать занятие'}</Button>
        {plan.counts.reviews > 0 && (plan.counts.reviews<=10?
            <Button href="#/review" variant="ghost" icon={RotateCcw}>Только повторение ({plan.counts.reviews})</Button>:
            <details class="review-count">
              <summary>Только повторение · до {plan.counts.reviews}</summary>
              <p>Сколько слов повторить сейчас?</p>
              <div class="row">{[10,20,30,40].filter(n=>n<plan.counts.reviews).map(n=>
                <Button key={n} href={'#/review?n='+n} variant="ghost">{n}</Button>)}
                <Button href={'#/review?n='+plan.counts.reviews} variant="ghost" icon={RotateCcw}>{plan.counts.reviews}</Button></div>
            </details>
          )}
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
        <Button href={`#/learn?more=${EXTRA_MINUTES}`} size="l" variant={due ? 'secondary' : 'primary'} icon={Plus}>Ещё {EXTRA_MINUTES} минут</Button>
      </>
    );
  } else {
    title = 'Сейчас учить нечего';
    text = error
      ? error.message || 'Не получилось загрузить слова.'
      : 'В выбранных разделах нет ни повторений, ни новых слов. Выбери другие разделы или добавь своё слово в словаре.';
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
        <small class="muted">{planHelp}</small>
        {!goal.met && hasWork && s.pathMinutes>0 && <p class="today-plan__note">Затем практика по цели · {s.pathMinutes} мин</p>}
      </div>
      {!firstRun && !(loading && !line) && (goal.total > 0 || goal.met) && ring}
    </Card>
  );
}

// ---------------------------------------------------------------- streak
const STATE_TEXT = { goal: 'день засчитан', active: 'были занятия, цель не выполнена', none: 'занятий не было' };

function StreakCard({ streak, week }) {
  return (
    <Card class="today-card today-streak" aria-labelledby="today-streak-title">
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

// ---------------------------------------------------------------- forecast
function ForecastCard({ forecast }) {
  const total = forecast.reduce((n, f) => n + f.n, 0);
  const data = forecast.map((f, i) => ({
    key: f.key,
    n: f.n,
    label: i === 0 ? 'сег.' : weekdayShort(f.key),
    title: i === 0 ? `Сегодня, ${formatDay(f.key)}` : `${capitalize(weekdayShort(f.key))}, ${formatDay(f.key)}`,
    current: i === 0,
  }));
  return (
    <Card class="today-card today-forecast" aria-labelledby="today-forecast-title">
      <h2 id="today-forecast-title" class="today-card__title">Повторения на неделю</h2>
      {total ? (
        <>
          <p class="today-card__lead">{countLabel(total, REVIEW_FORMS)} за 7 дней</p>
          <BarChart data={data} caption="Сколько слов придёт на повторение в ближайшие 7 дней" valueHead="Повторений" showValues height={88} />
        </>
      ) : (
        <p class="today-card__empty">
          <CalendarCheck aria-hidden="true" />
          <span>На этой неделе повторений нет. Они появятся, когда ты выучишь новые слова.</span>
        </p>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- level
function LevelCard({ level, stat, placement, onChange }) {
  const studied = (stat?.known ?? 0) + (stat?.learning ?? 0);
  const total = stat?.total ?? 0;
  return (
    <Card class="today-card today-level" aria-labelledby="today-level-title">
      <h2 id="today-level-title" class="today-card__title">Уровень</h2>
      <p class="today-level__value">
        <LevelChip level={level} />
        <span>{LEVEL_NAMES[level]}</span>
      </p>
      {total > 0 && (
        <div class="today-level__progress">
          <ProgressBar value={studied} max={total} label={`Изучено слов уровня ${level}`} valueText={`${studied} из ${total}`} tone="good" />
          <p class="today-card__hint">Изучено {formatNumber(studied)} из {countLabel(total, ['слова', 'слов', 'слов'])}</p>
        </div>
      )}
      {placement?.level && (
        <p class="today-card__hint">
          По тесту уровня: {placement.level}{placement.vocab ? `, словарный запас около ${formatNumber(placement.vocab)} слов` : ''}.
        </p>
      )}
      <div class="today-level__actions">
        <Button variant="secondary" onClick={onChange}>Сменить уровень</Button>
        <Button variant="ghost" href="#/placement" icon={Gauge}>{placement ? 'Пройти тест ещё раз' : 'Пройти тест уровня'}</Button>
      </div>
    </Card>
  );
}
