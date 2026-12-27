// A student's progress: goal, activity, levels, grammar and exam results, the weakest words.
import { useEffect, useState } from 'preact/hooks';
import { LevelChip } from '../../components/index.js';
import { formatDay, parseDay } from '../../lib/date.js';
import { getExamsIndex, getLessonsIndex } from '../../lib/data.js';
import { COLLECTIONS, DAY_FORMS, REVIEW_FORMS, WORD_FORMS, countLabel, formatNumber } from '../../lib/labels.js';
import { goals } from '../path/plan.js';
import { BarChart } from '../stats/BarChart.jsx';
import { ExamMistakes, GrammarRouteBlock, SinceLesson } from './StudentProgress.jsx';
import { StudentWordList } from './StudentWordList.jsx';

/** The two numbers of the lesson; null: the student has never changed the number. */
export function planText({ dailyNew = null, dailyReviews = null } = {}) {
  const fresh = dailyNew === 0 ? 'без новых слов' : dailyNew && countLabel(dailyNew, ['новое слово', 'новых слова', 'новых слов']);
  const reviews = dailyReviews === 0 ? 'без повторений' : dailyReviews >= 1000 ? 'все повторения' : dailyReviews && `до ${countLabel(dailyReviews, ['повторения', 'повторений', 'повторений'])}`;
  return [fresh, reviews].filter(Boolean).join(', ') || 'По умолчанию';
}

const PARTS = { ...COLLECTIONS, custom: 'Свои слова', de: 'Немецкий курс' };
const sum = (list, key) => list.reduce((n, x) => n + x[key], 0);
const percent = (ok, total) => (total ? `${Math.round((ok / total) * 100)}%` : '');
const day = (ms) => (ms ? formatDay(new Date(ms)) : '');
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

/** Titles of lessons and exams from the site data; ids are shown until (or if) they load. */
function useTitles() {
  const [titles, setTitles] = useState(new Map());
  useEffect(() => {
    let live = true;
    Promise.allSettled([getLessonsIndex(), getExamsIndex()]).then(([lessons, exams]) => {
      if (!live) return;
      const map = new Map();
      for (const l of [...(lessons.value?.grammar ?? []), ...(lessons.value?.speaking ?? [])]) map.set(l.id, l.title);
      for (const e of exams.value?.exams ?? []) {
        map.set(e.id, e.title);
        map.set(`${e.id}/random`, 'Случайный вариант');
        for (const t of [...(e.topics ?? []), ...(e.tests ?? [])]) map.set(`${e.id}/${t.id}`, t.title);
      }
      setTitles(map);
    });
    return () => { live = false; };
  }, []);
  return (id, exam = '') => String(titles.get(exam ? `${exam}/${id}` : id) || id).replace(/\*+/g, '');
}

function Table({ caption, head, rows }) {
  return (
    <div class="st-table" role="region" aria-label={caption} tabIndex={0}>
      <table>
        <caption class="visually-hidden">{caption}</caption>
        <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>
          {rows.map(([key, ...cells]) => (
            <tr key={key}>{cells.map((cell, i) => (i ? <td key={i}>{cell}</td> : <th key={i} scope="row">{cell}</th>))}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function StudentOverview({ data, weak, picked, onToggle }) {
  const title = useTitles();
  const { goal, placement, days, collections, levels } = data;
  const english = Object.entries(collections).filter(([c]) => c !== 'de').map(([, v]) => v);
  const active = days.filter((d) => d.reviews || d.fresh).length;
  const answers = sum(days, 'reviews');
  const wrong = sum(days, 'wrong');
  const facts = [
    ['Знает', countLabel(sum(english, 'known'), WORD_FORMS)],
    ['Учит', countLabel(sum(english, 'learning'), WORD_FORMS)],
    ['Новые за 7 дней', countLabel(sum(days.slice(-7), 'fresh'), WORD_FORMS)],
    ['Серия', countLabel(data.streak, DAY_FORMS)],
    ['Уровень', data.level ?? 'Не выбран'],
    ['Тест уровня', placement ? `${placement.level}${placement.vocab ? `, около ${countLabel(placement.vocab, ['слова', 'слов', 'слов'])}` : ''}` : 'Не пройден'],
    ['Цель', goals[goal.id] ?? 'Не выбрана'],
    ['План на день', planText(goal)],
  ];
  const bars = days.map((d) => {
    const date = parseDay(d.date);
    return { key: d.date, n: d.reviews, label: date.getDate() === 1 ? MONTHS[date.getMonth()] : '', title: formatDay(d.date) };
  });
  const levelRows = levels.filter((l) => l.known || l.learning)
    .map((l) => [l.level, <LevelChip level={l.level} />, formatNumber(l.known), formatNumber(l.learning)]);
  const partRows = Object.entries(collections)
    .map(([c, v]) => [c, PARTS[c] ?? c, formatNumber(v.known), formatNumber(v.learning), formatNumber(v.hard)]);
  return (
    <>
      <dl class="st-facts">
        {facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
      </dl>

      <SinceLesson data={data} title={title} />

      <section class="panel st-block">
        <h4>Занятия за 90 дней</h4>
        <p>
          {active
            ? `Дней с занятиями: ${active} из ${days.length}. ${countLabel(answers, REVIEW_FORMS)}${answers ? `, верно ${percent(answers - wrong, answers)}` : ''}. Начато новых слов: ${formatNumber(sum(days, 'fresh'))}.`
            : 'За это время занятий не было.'}
        </p>
        {active > 0 && <BarChart data={bars} caption="Повторения по дням за 90 дней" height={96} />}
      </section>

      {partRows.length > 0 && (
        <section class="panel st-block">
          <h4>Словарный запас</h4>
          <Table caption="Слова по разделам" head={['Раздел', 'Знает', 'Учит', 'Трудные']} rows={partRows} />
          {levelRows.length > 0 && <Table caption="Слова из словаря по уровням" head={['Уровень слова', 'Знает', 'Учит']} rows={levelRows} />}
        </section>
      )}

      <section class="panel st-block">
        <h4>Слабые слова</h4>
        <p>Слова, которые ученик чаще всего забывал или в которых ошибался. Отметь нужные, чтобы взять их на урок.</p>
        <StudentWordList words={weak} picked={picked} onToggle={onToggle} empty="Ошибок в словах пока нет." />
      </section>

      <section class="panel st-block">
        <h4>Грамматика</h4>
        {data.grammar.length ? (
          <Table
            caption="Уроки грамматики" head={['Тема', 'Урок', 'Упражнения', 'Верно', 'Когда']}
            rows={data.grammar.map((g) => [g.id, title(g.id), g.read ? 'Прочитан' : 'Не отмечен', formatNumber(g.exercises), percent(g.ok, g.total), day(g.at)])}
          />
        ) : <p>Результатов по грамматике пока нет.</p>}
        {data.speaking.length > 0 && <p>Темы для разговора: {data.speaking.map((s) => title(s.id)).join(', ')}.</p>}
      </section>

      <GrammarRouteBlock route={data.route} />

      {data.exams.map((exam) => (
        <section class="panel st-block" key={exam.id}>
          <h4>{title(exam.id)}</h4>
          {exam.tests.length > 0 && (
            <Table
              caption="Лучшие результаты пробных тестов" head={['Пробный тест', 'Лучший результат', 'Балл', 'Когда']}
              rows={exam.tests.map((t) => [t.id, title(t.id, exam.id), `${t.points} из ${t.max}`, t.scaled ?? '', day(t.at)])}
            />
          )}
          {exam.topics.length > 0 && (
            <Table
              caption="Задания по темам" head={['Тема', 'Наборов', 'В среднем', 'Ошибок не исправлено', 'Когда']}
              rows={exam.topics.map((t) => [t.id, title(t.id, exam.id), t.sets, t.average === null ? '' : `${t.average}%`, t.mistakes, day(t.at)])}
            />
          )}
          {exam.topics.map((t) => <ExamMistakes key={t.id} exam={exam.id} topic={t} title={title(t.id, exam.id)} />)}
        </section>
      ))}
      {!data.exams.length && <p>Результатов экзаменов пока нет.</p>}
    </>
  );
}
