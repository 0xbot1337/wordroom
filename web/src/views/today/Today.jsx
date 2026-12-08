// «Сегодня» — the learner's home (route '/'). One primary action: start (or continue) today's
// session with the exact work stated; then the daily goal, streak, due forecast, level and
// quick links. First visit gets a welcome state instead of empty numbers.
import { useState } from 'preact/hooks';
import {
  Play, RotateCcw, Flame, Check, BookOpen, Waypoints, Headphones, Blocks, Plus, Gauge, CalendarCheck,
} from 'lucide-preact';
import { progress, settings, daily, reviews, updateSettings } from '../../lib/store.js';
import { getManifest } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { dayKey, formatWeekday, formatDay, parseDay } from '../../lib/date.js';
import {
  LEVEL_NAMES, countLabel, plural, formatNumber, REVIEW_FORMS, DAY_FORMS,
} from '../../lib/labels.js';
import {
  Button, Card, ProgressRing, ProgressBar, LevelChip, Dialog, Skeleton, LevelPicker,
} from '../../components/index.js';
import { queueLabel } from '../../study/text.js';
import {
  loadLevelRows, todayQueue, goalOf, isFirstRun, reviewsByDay, streakDays, visibleStreak, dueForecast, levelStats, MORE_N, learnQuery,
} from '../learn/plan.js';
import { BarChart } from '../stats/BarChart.jsx';
import './today.css';

/** «около 1 минуты / 2 минут / 15 минут» (genitive after «около»). */
const MINUTES_GEN = ['минуты', 'минут', 'минут'];
const WEEKDAY_SHORT = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const weekdayShort = (key) => WEEKDAY_SHORT[parseDay(key).getDay()];

const QUICK_LINKS = [
  { href: '#/library', icon: BookOpen, title: 'Словарь', text: 'Все слова, поиск и твои списки' },
  { href: '#/map', icon: Waypoints, title: 'Карта слов', text: 'Слова и связи между ними' },
  { href: '#/listening', icon: Headphones, title: 'Аудирование', text: 'Слова и предложения на слух, диктант' },
  { href: '#/phrasal', icon: Blocks, title: 'Фразовые глаголы', text: 'По частицам и главным глаголам' },
];

/** «12 повторений и 10 новых слов, около 15 минут». */
export function workLine(queue) {
  const what = queueLabel(queue);
  if (!what) return '';
  return `${what}, около ${countLabel(Math.max(1, queue.minutes || 1), MINUTES_GEN)}`;
}

export default function Today({ now: nowProp } = {}) {
  const now = nowProp ? new Date(nowProp) : new Date();
  const today = dayKey(now);
  const s = settings.value;
  const items = progress.value;
  const d = daily.value;
  const log = reviews.value;
  const level = s.level || 'A1';
  const dailyNew = s.dailyNew ?? 10;

  const rowsState = useAsync(() => loadLevelRows(level, { items: progress.peek(), need: dailyNew + MORE_N }), [level, dailyNew]);
  const manifest = useAsync(() => getManifest(), []);
  const [levelOpen, setLevelOpen] = useState(false);

  const rows = rowsState.data?.rows ?? [];
  const queue = todayQueue({ items, rows, settings: s, daily: d, now });
  const goal = goalOf(d, queue, today);
  const firstRun = isFirstRun(items, log, d);
  const byDay = reviewsByDay(log);
  const week = streakDays(d, byDay, { today, days: 7 });
  const streak = visibleStreak(d, byDay, { today });
  const forecast = dueForecast(items, { now, days: 7 });
  const stats = levelStats(items, manifest.data?.counts ?? {});
  const introducedToday = [...items.values()].some((it) => it.firstSeen === today);

  return (
    <div class="page today">
      <header class="page-head">
        <div class="page-head__text">
          <h1>Сегодня</h1>
          <p class="page-head__lead">{capitalize(formatWeekday(now, now))}</p>
        </div>
      </header>

      <div class="today__grid">
        <PlanCard
          firstRun={firstRun}
          queue={queue}
          goal={goal}
          level={level}
          loading={rowsState.loading}
          rowsError={rowsState.error}
          onRetry={rowsState.reload}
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

      <section class="section" aria-labelledby="today-links">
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
      </section>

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
function PlanCard({ firstRun, queue, goal, level, loading, rowsError, onRetry, started, tomorrow }) {
  const work = workLine(queue);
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
  let actions;
  if (loading && !work) {
    // Level words are still loading: do not guess «done» or «nothing to do» yet.
    title = firstRun ? 'Первое занятие' : started ? 'Занятие начато' : 'Занятие на сегодня';
    text = null;
    actions = <Button href="#/learn" size="l" icon={Play}>{started ? 'Продолжить' : 'Начать занятие'}</Button>;
  } else if (firstRun) {
    title = 'Первое занятие';
    text = work
      ? `${work}. Каждое новое слово проходит четыре шага: знакомство, выбор перевода, на слух и ввод.`
      : 'Слова уровня пока не загрузились.';
    actions = (
      <>
        <Button href="#/learn" size="l" icon={Play} disabled={!hasWork}>Начать занятие</Button>
        <Button href="#/placement" size="l" variant="secondary" icon={Gauge}>Пройти тест уровня</Button>
      </>
    );
  } else if (hasWork) {
    title = started ? 'Занятие начато' : 'Занятие на сегодня';
    text = started ? `Осталось: ${work}.` : `${work}.`;
    actions = (
      <>
        <Button href="#/learn" size="l" icon={Play}>{started ? 'Продолжить' : 'Начать занятие'}</Button>
        {queue.counts.reviews > 0 && queue.counts.fresh > 0 && (
          <Button href="#/review" variant="ghost" icon={RotateCcw}>
            Только повторение ({queue.counts.reviews})
          </Button>
        )}
      </>
    );
  } else if (goal.met || goal.started) {
    title = 'План на сегодня выполнен';
    text = tomorrow
      ? `На завтра запланировано: ${countLabel(tomorrow, REVIEW_FORMS)}. Если есть время, выучи ещё несколько слов.`
      : 'Если есть время, выучи ещё несколько слов.';
    actions = <Button href={`#/learn?${learnQuery({ n: MORE_N })}`} size="l" icon={Plus}>Ещё {MORE_N} слов</Button>;
  } else {
    title = 'Сейчас повторять нечего';
    text = rowsError
      ? rowsError.message || 'Не получилось загрузить слова уровня.'
      : 'Новые слова закончились: ты прошёл все уровни до C2. Повторения будут появляться здесь, а свои слова можно добавить в словаре.';
    actions = rowsError
      ? <Button variant="secondary" onClick={onRetry}>Попробовать ещё раз</Button>
      : <Button href="#/library?add=1" variant="secondary" icon={Plus}>Добавить слово</Button>;
  }

  return (
    <Card padding="l" class="today-plan" aria-labelledby="today-plan-title">
      <div class="today-plan__body">
        <h2 id="today-plan-title" class="today-plan__title">{title}</h2>
        {loading && !work ? (
          <Skeleton lines={1} label="Считаем план на сегодня…" />
        ) : (
          text && <p class="today-plan__work" aria-live="polite">{text}</p>
        )}
        {rowsError && hasWork && (
          <p class="today-plan__note">Слова уровня не загрузились, в занятии будут только повторения. <button type="button" class="link-btn" onClick={onRetry}>Попробовать ещё раз</button></p>
        )}
        <div class="today-plan__actions">{actions}</div>
      </div>
      {!firstRun && !(loading && !work) && (goal.total > 0 || goal.met) && ring}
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
