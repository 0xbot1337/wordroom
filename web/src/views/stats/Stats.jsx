// «Статистика» (/stats): reviews per day (30/90 days, with a table), accuracy, words by level,
// a 12-week activity strip and time spent. Everything is computed from local progress and the
// review log, so it works offline and without an account.
import { useMemo, useState } from 'preact/hooks';
import { ChartColumn, Table } from 'lucide-preact';
import { progress, reviews, daily, theory, german } from '../../lib/store.js';
import { getLessonsIndex, getManifest } from '../../lib/data.js';
import { isDue } from '../../lib/srs.js';
import { advice, grammarNeeds, learningPlan } from '../../lib/training.js';
import { useAsync } from '../../lib/hooks.js';
import { skillTable, timeOf, workByDay } from '../../lib/journal.js';
import { vocabulary } from '../../lib/mastery.js';
import { activeDates } from '../path/plan.js';
import { dayKey, addDays, parseDay, formatDay, dayStart } from '../../lib/date.js';
import {
  LEVELS, LEVEL_NAMES, MODES, COLLECTIONS, countLabel, formatNumber, REVIEW_FORMS, DAY_FORMS, WORD_FORMS,
} from '../../lib/labels.js';
import { Card, Segmented, EmptyState, Button, LevelChip } from '../../components/index.js';
import {
  dueForecast, reviewsByDay, reviewTotals, dailySeries, levelStats, longestRun, formatDuration, visibleStreak,
} from '../learn/plan.js';
import { Courses } from '../account/Courses.jsx';
import { BarChart } from './BarChart.jsx';
import { Extras, HabitCharts, MonthResults, Visits } from './Habits.jsx';
import './stats.css';

const PERIODS = [
  { value: 30, label: '30 дней' },
  { value: 90, label: '90 дней' },
];
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const WEEKDAY = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const WEEKDAY_ROWS = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
export const HEAT_WEEKS = 12;

/** Axis label for day i of a series: day numbers on Mondays (and the 1st), the month on the 1st. */
function tickLabel(key, i, len) {
  const d = parseDay(key);
  const step = len > 40 ? 14 : 7;
  if (i === len - 1) return 'сег.';
  if ((len - 1 - i) % step !== 0 || len - 1 - i < step / 2) return '';
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

/** 12 weeks × 7 days ending with the current week (Monday first). Cells after today are null. */
export function heatGrid(byDay, { today = dayKey(), weeks = HEAT_WEEKS } = {}) {
  const dow = (parseDay(today).getDay() + 6) % 7; // 0 = Monday
  const start = addDays(today, -dow - (weeks - 1) * 7);
  const max = Math.max(1, ...[...byDay.values()].map((d) => d.n));
  const cols = [];
  for (let w = 0; w < weeks; w++) {
    const col = [];
    for (let r = 0; r < 7; r++) {
      const key = addDays(start, w * 7 + r);
      if (key > today) { col.push(null); continue; }
      const n = byDay.get(key)?.n ?? 0;
      const level = n === 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4));
      col.push({ key, n, level });
    }
    cols.push(col);
  }
  return cols;
}

/** How many words come back in the next seven days. */
function Forecast({ items, now }) {
  const days = dueForecast(items, { now, days: 7 });
  const total = days.reduce((n, d) => n + d.n, 0);
  const data = days.map((d, i) => ({ key: d.key, n: d.n, label: i ? WEEKDAY[parseDay(d.key).getDay()] : 'сег.', title: formatDay(d.key), current: i === 0 }));
  return (
    <section class="section" aria-labelledby="stats-forecast" data-feature="forecast">
      <h2 id="stats-forecast" class="section__title">Повторения на неделю</h2>
      <Card>
        {total
          ? <><p class="stats__lead">Впереди {countLabel(total, REVIEW_FORMS)}.</p><BarChart data={data} caption="Сколько слов придёт на повторение в ближайшие 7 дней" valueHead="Повторений" showValues height={110} /></>
          : <p class="muted">На этой неделе повторений нет. Они появятся, когда ты выучишь новые слова.</p>}
      </Card>
    </section>
  );
}

/** Three different things that are easy to mix up: studied today, met the goal of the day, really learned. */
function TodayState({ work, today, vocab }) {
  const ms = timeOf(work, [today]);
  const d = daily.value.date === today ? daily.value : {};
  return (
    <div class="stats__tiles" aria-label="Сегодня и память">
      <Tile label="Занятия сегодня" value={work.has(today) ? formatDuration(ms) : 'Не было'} hint="Любой раздел: слова, грамматика, чтение, речь" />
      <Tile label="Цель дня" value={d.lessonDone ? 'Выполнена' : d.goalMet ? 'День засчитан' : 'Не выполнена'} hint="Выполнена, когда занятие дня пройдено до конца" />
      <Tile label="Усвоено" value={countLabel(vocab.kept, WORD_FORMS)} hint="Вспомнил без вариантов через три дня и позже" />
      <Tile label="Активный запас" value={countLabel(vocab.active, WORD_FORMS)} hint={`Пишешь по памяти. Узнаёшь, но пока не пишешь: ${formatNumber(vocab.passive)}`} />
      <Tile label="На слух" value={countLabel(vocab.hear, WORD_FORMS)} hint="Слова, которые ты узнаёшь в звучании" />
      {vocab.ready.length > 0 && <Tile label="Пора в активную речь" value={countLabel(vocab.ready.length, WORD_FORMS)} hint={<a href="#/practice/spelling?c=all&list=ready&n=20">Написать по памяти</a>} />}
    </div>
  );
}

function SkillTable({ work, today }) {
  const rows = skillTable(work, today);
  const show = (r, n) => (r.time ? `${n} мин` : countLabel(n, r.unit));
  return (
    <section class="section" aria-labelledby="stats-skills">
      <h2 id="stats-skills" class="section__title">По навыкам</h2>
      <Card>
        <div class="stats-skills__scroll">
          <table class="stats-skills">
            <thead><tr><th scope="col">Навык</th><th scope="col">Сегодня</th><th scope="col">За 7 дней</th><th scope="col">Изменение</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} data-skill={r.id}>
                  <th scope="row">{r.label}</th><td>{show(r, r.today)}</td><td>{show(r, r.week)}</td>
                  <td>{r.change == null ? (r.week ? 'Первая неделя' : '—') : `${r.change > 0 ? '+' : ''}${r.change}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p class="muted">Изменение считается по сравнению с предыдущими семью днями. Чтение, речь и письмо записываются с этой версии сайта.</p>
      </Card>
    </section>
  );
}

export default function Stats({ now: nowProp } = {}) {
  const now = nowProp ? new Date(nowProp) : new Date();
  const today = dayKey(now);
  const [period, setPeriod] = useState(30);
  const [table, setTable] = useState(false);
  const log = reviews.value;
  const items = progress.value;
  const manifest = useAsync(() => getManifest(), []);

  const lessons = useAsync(() => getLessonsIndex().catch(() => null), []);
  const mistakes = useMemo(() => learningPlan(log, items, now.getTime()).mistakes, [log, items, today]);

  const byDay = reviewsByDay(log);
  const streak = visibleStreak(daily.value, byDay, { today });
  const from = dayStart(addDays(today, -(period - 1))).getTime();
  const totals = reviewTotals(log, { from });
  const allTime = reviewTotals(log);
  const series = dailySeries(byDay, { today, days: period });
  const levels = levelStats(items, manifest.data?.counts ?? {});

  const work = workByDay(log, theory.value.days, activeDates(theory.value.path ?? {}));
  const vocab = vocabulary(items);

  if (!log.length && !work.size && !Object.values(levels.levels).some((l) => l.known + l.learning)) {
    return (
      <div class="page stats">
        <Head />
        <EmptyState
          icon={ChartColumn}
          title="Статистика появится после первого занятия"
          text="Здесь будут повторения по дням, точность ответов, изученные слова по уровням и время занятий."
          action={<Button href="#/learn">Начать занятие</Button>}
        />
        <Extras german={german.value} theory={theory.value} />
        <Visits />
        <Courses started />
      </div>
    );
  }

  const steps = advice({
    due: [...items.values()].filter((it) => isDue(it, now)).length,
    mistakes,
    byMode: totals.byMode,
    needs: grammarNeeds(theory.value),
    lesson: (id) => lessons.data?.grammar?.find((l) => l.id === id)?.title,
  });
  const chartData = series.map((d, i) => ({
    key: d.key,
    n: d.n,
    label: tickLabel(d.key, i, series.length),
    title: formatDay(d.key, now),
    current: d.key === today,
  }));

  return (
    <div class="page stats">
      <Head />

      <div class="stats__tiles">
        <Tile label="Серия" value={countLabel(streak, DAY_FORMS)} hint={`Лучшая: ${countLabel(longestRun(byDay), DAY_FORMS)} подряд`} />
        <Tile label="Точность" value={allTime.pct == null ? '—' : `${allTime.pct}%`} hint={allTime.answers ? `${formatNumber(allTime.correct)} из ${formatNumber(allTime.answers)} ответов верно` : 'Пока нет проверяемых ответов'} />
        <Tile label="Всего повторений" value={formatNumber(allTime.n)} hint={`Дней с занятиями: ${formatNumber(work.size)}`} />
        <Tile label="Время занятий" value={formatDuration(timeOf(work, [...work.keys()]))} hint="Все разделы вместе, без времени в свёрнутой вкладке" />
      </div>

      <TodayState work={work} today={today} vocab={vocab} />
      <SkillTable work={work} today={today} />

      <Card class="stats-next" padding="l" aria-labelledby="stats-next">
        <h2 id="stats-next" class="section__title">Что сделать дальше</h2>
        {steps.length > 0 ? (
          <ul role="list">
            {steps.map((x) => (
              <li key={x.to}>
                <div><p class="stats-next__title">{x.title}</p><p class="muted">{x.text}.</p></div>
                <Button href={`#${x.to}`} variant="secondary">{x.action}</Button>
              </li>
            ))}
          </ul>
        ) : (
          <div class="stats-next__row"><p>Ошибок и просроченных повторений нет. Можно взять новые слова.</p><Button href="#/learn">Начать занятие</Button></div>
        )}
        <p class="muted">Что осталось в памяти через 7, 30 и 90 дней, смотри в разделе <a href="#/coach">«Мои ошибки»</a>.</p>
      </Card>
      <section class="section" aria-labelledby="stats-days">
        <div class="stats__head">
          <h2 id="stats-days" class="section__title">Повторения по дням</h2>
          <div class="stats__controls">
            <Segmented label="Период" value={period} onChange={setPeriod} options={PERIODS} />
            <Button variant="ghost" icon={table ? ChartColumn : Table} aria-pressed={table} onClick={() => setTable((t) => !t)}>
              {table ? 'Показать график' : 'Показать таблицей'}
            </Button>
          </div>
        </div>
        <Card>
          <p class="stats__lead">
            {totals.n
              ? `${countLabel(totals.n, REVIEW_FORMS)} за ${period} дней. Дней с занятиями: ${totals.days}${totals.pct != null ? `, верных ответов ${totals.pct}%` : ''}.`
              : `За последние ${period} дней повторений не было.`}
          </p>
          {table ? (
            <BarChart data={chartData} caption={`Повторения по дням за ${period} дней`} showTable chart={false} />
          ) : (
            <BarChart data={chartData} caption={`Повторения по дням за ${period} дней`} height={160} summary={`Больше всего за день: ${Math.max(0, ...series.map((d) => d.n))}.`} />
          )}
        </Card>
      </section>

      <MonthResults log={log} now={now} />
      <HabitCharts log={log} now={now} />
      <Forecast items={progress.value} now={now} />

      <div class="stats__two">
        <section class="section" aria-labelledby="stats-accuracy">
          <h2 id="stats-accuracy" class="section__title">Оценки памяти</h2>
          {daily.value.attempts?.length>0&&<AttemptTotals rows={daily.value.attempts}/>}
          <Card>
            <AccuracyList byMode={totals.byMode} period={period} />
            <p class="muted">Самооценки в карточках учитываются в повторениях. Точность рассчитывается только по проверяемым ответам.</p>
          </Card>
        </section>

        <section class="section" aria-labelledby="stats-heat">
          <h2 id="stats-heat" class="section__title">Последние 12 недель</h2>
          <Card>
            <HeatStrip byDay={byDay} today={today} now={now} />
          </Card>
        </section>
      </div>

      <section class="section" aria-labelledby="stats-levels">
        <h2 id="stats-levels" class="section__title">Слова по уровням</h2>
        <Card>
          <LevelBars levels={levels.levels} />
          <OtherCollections other={levels.other} />
        </Card>
      </section>

      <Extras german={german.value} theory={theory.value} />
      <Visits />
      <Courses started />
    </div>
  );
}

function Head() {
  return (
    <header class="page-head">
      <div class="page-head__text">
        <h1>Статистика</h1>
        <p class="page-head__lead">Считается по прогрессу на этом устройстве. После входа в аккаунт сюда добавляются занятия с других устройств.</p>
      </div>
    </header>
  );
}

function Tile({ label, value, hint }) {
  return (
    <Card class="stats-tile">
      <p class="stats-tile__label">{label}</p>
      <p class="stats-tile__value">{value}</p>
      {hint && <p class="stats-tile__hint">{hint}</p>}
    </Card>
  );
}

function AccuracyList({ byMode, period }) {
  const rows = Object.entries(MODES)
    .map(([mode, label]) => ({ mode, label, ...(byMode[mode] ?? { n: 0, correct: 0 }) }))
    .filter((r) => r.n > 0);
  if (!rows.length) return <p class="muted">За последние {period} дней ответов не было.</p>;
  return (
    <ul class="stats-meter-list">
      {rows.map((r) => {
        const pct = Math.round((r.correct / r.n) * 100);
        return (
          <li key={r.mode} class="stats-meter">
            <div class="stats-meter__row">
              <span>{r.label}</span>
              <span class="tabular"><strong>{pct}%</strong> <span class="muted">из {formatNumber(r.n)}</span></span>
            </div>
            <div class="stats-meter__track" role="img" aria-label={`${r.label}: верно ${pct}% из ${r.n}`}>
              <span class="stats-meter__fill" style={{ width: `${pct}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const HEAT_TEXT = ['нет повторений', 'немного', 'средне', 'много', 'очень много'];

export function HeatStrip({ byDay, today, now }) {
  const cols = heatGrid(byDay, { today });
  const active = cols.flat().filter((c) => c && c.n > 0).length;
  return (
    <div class="heat">
      <p class="stats__lead">{active ? `Дней с занятиями: ${active} из ${cols.flat().filter(Boolean).length}.` : 'За 12 недель занятий не было.'}</p>
      <div class="heat__body">
        <div class="heat__rows" aria-hidden="true">
          {WEEKDAY_ROWS.map((d, i) => <span key={d}>{d}</span>)}
        </div>
        <div class="heat__grid" role="list" aria-label="Повторения по дням за 12 недель">
          {cols.map((col, w) => (
            <div key={w} class="heat__col" role="presentation">
              {col.map((cell, r) => (cell ? (
                <span
                  key={cell.key}
                  role="listitem"
                  class={`heat__cell heat__cell--${cell.level}${cell.key === today ? ' is-today' : ''}`}
                  title={`${formatDay(cell.key, now)}: ${cell.n ? countLabel(cell.n, REVIEW_FORMS) : 'нет повторений'}`}
                  aria-label={`${formatDay(cell.key, now)}: ${cell.n ? countLabel(cell.n, REVIEW_FORMS) : 'нет повторений'}`}
                />
              ) : <span key={`x${r}`} class="heat__cell heat__cell--future" aria-hidden="true" />))}
            </div>
          ))}
        </div>
      </div>
      <div class="heat__legend" aria-hidden="true">
        <span>Меньше</span>
        {[0, 1, 2, 3, 4].map((l) => <span key={l} class={`heat__cell heat__cell--${l}`} title={HEAT_TEXT[l]} />)}
        <span>Больше</span>
      </div>
    </div>
  );
}

function LevelBars({ levels }) {
  return (
    <div class="lvl">
      <div class="lvl__legend" aria-hidden="true">
        <span class="lvl__key lvl__key--known">Знаю</span>
        <span class="lvl__key lvl__key--learning">Учу</span>
        <span class="lvl__key lvl__key--rest">Ещё не начато</span>
      </div>
      <ul class="lvl__list">
        {LEVELS.map((l) => {
          const s = levels[l];
          const total = Math.max(s.total, s.known + s.learning);
          const pk = total ? (s.known / total) * 100 : 0;
          const pl = total ? (s.learning / total) * 100 : 0;
          return (
            <li key={l} class="lvl__row">
              <span class="lvl__name"><LevelChip level={l} size="s" /> <span class="lvl__title">{LEVEL_NAMES[l]}</span></span>
              <div class="lvl__track" aria-hidden="true">
                <span class="lvl__seg lvl__seg--known" style={{ width: `${pk}%` }} />
                <span class="lvl__seg lvl__seg--learning" style={{ width: `${pl}%` }} />
              </div>
              <span class="lvl__nums tabular">
                Знаю {formatNumber(s.known)}, учу {formatNumber(s.learning)}{total ? ` из ${formatNumber(total)}` : ''}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function OtherCollections({ other }) {
  const rows = Object.entries(other).filter(([, v]) => v.known + v.learning > 0);
  if (!rows.length) return null;
  return (
    <ul class="lvl__other">
      {rows.map(([c, v]) => (
        <li key={c}>
          <strong>{COLLECTIONS[c]}</strong>: знаю {countLabel(v.known, WORD_FORMS)}, учу {formatNumber(v.learning)}
        </li>
      ))}
    </ul>
  );
}

function AttemptTotals({rows}){
 const first=rows.filter(r=>!r.retry&&!r.helped);
 return <p>Сегодня · с первой попытки без подсказки {first.filter(r=>r.correct).length} из {first.length} · с подсказкой {rows.filter(r=>r.helped).length} · повторных попыток {rows.filter(r=>r.retry).length}. Ниже — оценки для графика повторений.</p>
}
