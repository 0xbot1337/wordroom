// The detailed part of «Статистика»: results of a month, the time of day and the weekday, devices and visits.
import { useMemo, useState } from 'preact/hooks';
import { Card, Select } from '../../components/index.js';
import { useAsync } from '../../lib/hooks.js';
import { api } from '../../lib/api.js';
import { isSignedIn, user, progress, settings } from '../../lib/store.js';
import { countLabel, formatNumber, REVIEW_FORMS, DAY_FORMS, WORD_FORMS } from '../../lib/labels.js';
import { dayKey, formatDay } from '../../lib/date.js';
import { thisDevice } from '../../lib/visits.js';
import { formatDuration } from '../learn/plan.js';
import { BarChart } from './BarChart.jsx';
import { habits, monthName, monthTotals, pctOf, previousMonth } from './insights.js';

const SHORT = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
const APPS = { browser: 'браузер', pwa: 'приложение с экрана', telegram: 'Telegram' };
const hourText = (h) => `${String(h).padStart(2, '0')}:00`;
const wordOf = (k) => progress.value.get(k)?.en || k.split(':').slice(2).join(':') || k;

function Facts({ rows }) {
  return <dl class="facts">{rows.filter(([, v]) => v || v === 0).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

export function MonthResults({ log, now }) {
  const months = useMemo(() => monthTotals(log), [log]);
  const [picked, pick] = useState(null);
  if (!months.length) return null;
  const last = previousMonth(dayKey(now).slice(0, 7));
  // In the first week the finished month is the news.
  const key = picked ?? (now.getDate() <= 7 && months.some((m) => m.key === last) ? last : months[0].key);
  const m = months.find((x) => x.key === key) ?? months[0];
  const before = months.find((x) => x.key === previousMonth(m.key));
  const diff = before ? m.n - before.n : 0;
  return (
    <section class="section" aria-labelledby="stats-month" data-feature="month-results">
      <div class="stats__head">
        <h2 id="stats-month" class="section__title">Итоги месяца</h2>
        {months.length > 1 && <Select aria-label="Месяц" value={m.key} onChange={pick} options={months.slice(0, 24).map((x) => ({ value: x.key, label: monthName(x.key) }))} />}
      </div>
      <Card>
        <Facts rows={[
          ['Месяц', monthName(m.key)],
          ['Повторений', `${formatNumber(m.n)}${before ? `, ${diff ? `на ${formatNumber(Math.abs(diff))} ${diff > 0 ? 'больше' : 'меньше'}` : 'столько же'}, чем за ${monthName(before.key).split(' ')[0]}` : ''}`],
          ['Новых слов', formatNumber(m.fresh)],
          ['Разных слов', formatNumber(m.words)],
          ['Дней с занятиями', m.days],
          ['Время занятий', formatDuration(m.ms)],
          ['Верных ответов', m.answers > 0 && `${pctOf(m)}% из ${formatNumber(m.answers)}`],
          ['Самый активный день', m.best && `${formatDay(m.best.key, now)}, ${countLabel(m.best.n, REVIEW_FORMS)}`],
          ['Чаще всего', m.weekday && `${m.weekday.name}, около ${hourText(m.hour.hour)}`],
          ['Стоит повторить', m.hard.map(wordOf).join(', ')],
        ]} />
      </Card>
    </section>
  );
}

export function HabitCharts({ log, now }) {
  const h = useMemo(() => habits(log), [log]);
  if (!log.length) return null;
  const hour = now.getHours(), weekday = (now.getDay() + 6) % 7;
  return (
    <section class="section" aria-labelledby="stats-habits" data-feature="habits">
      <h2 id="stats-habits" class="section__title">Когда ты занимаешься</h2>
      <Card>
        <Facts rows={[
          ['Любимое время', h.topHour && hourText(h.topHour.hour)],
          ['Любимый день недели', h.topWeekday?.name],
          ['Рекорд за день', h.topDay && `${countLabel(h.topDay.n, REVIEW_FORMS)}, ${formatDay(h.topDay.key, now)}`],
          ['В среднем за день занятий', `${countLabel(h.perDay, REVIEW_FORMS)}, ${formatDuration(h.msPerDay)}`],
          ['Обычно на ответ', h.answerMs && `${(h.answerMs / 1000).toFixed(1).replace('.', ',')} с`],
          ['Точнее всего отвечаешь', h.sharp && `около ${hourText(h.sharp.hour)}, верно ${pctOf(h.sharp)}%`],
          ['Первое занятие', h.since && formatDay(new Date(h.since), now)],
        ]} />
        <div class="stats__two">
          <div><h3 class="stats__sub">По часам</h3><BarChart height={110} caption="Повторения по часам" labelHead="Час" data={h.hours.map((x) => ({ key: x.hour, n: x.n, label: x.hour % 6 === 0 ? String(x.hour) : '', title: hourText(x.hour), current: x.hour === hour }))} /></div>
          <div><h3 class="stats__sub">По дням недели</h3><BarChart height={110} caption="Повторения по дням недели" labelHead="День недели" data={h.weekdays.map((x) => ({ key: x.i, n: x.n, label: SHORT[x.i], title: x.name, current: x.i === weekday }))} /></div>
        </div>
      </Card>
    </section>
  );
}

const when = (iso) => new Date(iso).toLocaleString('ru', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const nameOf = (v) => [v.device, v.os, v.browser, v.app !== 'browser' && APPS[v.app]].filter(Boolean).join(' · ') || 'Неизвестное устройство';

export function Visits() {
  const [all, showAll] = useState(false);
  const signed = isSignedIn.value;
  const loaded = useAsync(() => (signed ? api.get('/api/visits').catch(() => null) : null), [signed, user.value?.id]);
  const d = loaded.data, here = thisDevice();
  return (
    <section class="section" aria-labelledby="stats-visits" data-feature="visits">
      <h2 id="stats-visits" class="section__title">Устройства и посещения</h2>
      <Card>
        <Facts rows={[
          ['Сейчас открыто', APPS[here.app]], ['Экран', here.screen?.replace('x', ' × ')], ['Язык устройства', here.lang], ['Часовой пояс', here.tz],
          ['Посещений', d?.total], ['Разных IP-адресов', d?.ips],
        ]} />
        {d?.devices?.length > 0 && <><h3 class="stats__sub">Устройства</h3><ul class="visits">{d.devices.map((v) => <li key={nameOf(v)}><span>{nameOf(v)}</span><span class="muted">{v.n}, последнее {when(v.last)}</span></li>)}</ul></>}
        {d?.visits?.length > 0 && <><h3 class="stats__sub">Последние посещения</h3>
          <ul class="visits">{d.visits.slice(0, all ? 30 : 5).map((v) => <li key={v.at}><span>{when(v.at)}</span><span class="muted">{[nameOf(v), v.ip ?? 'IP удалён', v.screen?.replace('x', ' × ')].filter(Boolean).join(' · ')}</span></li>)}</ul>
          {!all && d.visits.length > 5 && <button type="button" class="ex-link" onClick={() => showAll(true)}>Показать все</button>}</>}
        <p class="muted">{signed
          ? <>Список видишь только ты. IP-адрес хранится {countLabel(d?.keepIpDays ?? 90, DAY_FORMS)}, потом стирается. Подробнее в <a href="./privacy.html">политике конфиденциальности</a>.</>
          : 'Без аккаунта посещения никуда не отправляются. После входа здесь появятся твои устройства, время и IP-адреса.'}</p>
      </Card>
    </section>
  );
}

/** Other courses and sections, counted from what the site already keeps. */
export function Extras({ german, theory }) {
  const de = [...german.values()].filter((x) => x.card || x.tries);
  const tries = de.reduce((n, x) => n + (x.tries || 0), 0), right = de.reduce((n, x) => n + (x.right || 0), 0);
  const exams = Object.values(theory?.exams ?? {});
  const sets = exams.flatMap((e) => Object.values(e?.sets ?? {})).filter(Array.isArray);
  const tests = exams.flatMap((e) => e?.tests?.log ?? []);
  const lessons = Object.values(theory?.grammar ?? {}).filter((g) => g?.done || Object.keys(g?.practice ?? {}).length).length;
  const rows = [
    ['Немецкие слова', de.length > 0 && `${countLabel(de.length, WORD_FORMS)}, верно ${tries ? Math.round((right / tries) * 100) : 0}% из ${formatNumber(tries)}`],
    ['Уроков грамматики начато', lessons || null],
    ['Наборов экзаменов пройдено', sets.length || null],
    ['Заданий экзаменов решено', sets.reduce((n, s) => n + (Number(s[2]) || 0), 0) || null],
    ['Пробных тестов в журнале', tests.length || null],
    ['Материалов по немецкому', Object.keys(settings.value.deLessons ?? {}).length || null],
  ];
  if (!rows.some(([, v]) => v)) return null;
  return <section class="section" aria-labelledby="stats-extra"><h2 id="stats-extra" class="section__title">Всё остальное</h2><Card><Facts rows={rows} /></Card></section>;
}
