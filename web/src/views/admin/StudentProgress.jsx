// Parts of the tutor's overview that prepare the next lesson: what happened since the last one, the grammar
// route, and the exam questions the student still gets wrong.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Chip, LevelChip } from '../../components/index.js';
import { getExamsIndex, getLessonFile, getLessonsIndex } from '../../lib/data.js';
import { dayKey, formatDay } from '../../lib/date.js';
import { countLabel } from '../../lib/labels.js';
import { answerText, mistakeQuestions, testSets } from '../exams/model.js';
import { testOf } from '../exams/progress.js';

const REVIEWS = ['повторение', 'повторения', 'повторений'];
const plain = (s) => String(s ?? '').replace(/\*+/g, '');
const share = (ok, total) => (total ? `${Math.round((ok / total) * 100)}%` : '');

/** Work after the day of the last lesson: [text]. `title(id, exam)` names lessons and topics. */
export function sinceLesson(data, title) {
  const last = data.lastLesson;
  if (!last) return [];
  const after = (at) => at && dayKey(new Date(at)) > last;
  const days = data.days.filter((d) => d.date > last);
  const sum = (k) => days.reduce((n, d) => n + d[k], 0);
  const active = days.filter((d) => d.reviews || d.fresh).length;
  const [reviews, wrong, fresh] = [sum('reviews'), sum('wrong'), sum('fresh')];
  const names = (list) => list.slice(0, 5).join(', ') + (list.length > 5 ? ` и ещё ${list.length - 5}` : '');
  const grammar = data.grammar.filter((g) => after(g.at)).map((g) => `${title(g.id)}${g.total ? ` (${share(g.ok, g.total)})` : ''}`);
  const topics = data.exams.flatMap((e) => e.topics.filter((t) => after(t.at)).map((t) => `${title(t.id, e.id)}${t.average != null ? ` (${t.average}%)` : ''}`));
  const tests = data.exams.flatMap((e) => e.tests.filter((t) => after(t.at)).map((t) => `${title(t.id, e.id)} (${t.points} из ${t.max})`));
  return [
    active
      ? `Дней со словами: ${active} из ${days.length}. ${countLabel(reviews, REVIEWS)}${reviews ? `, верно ${share(reviews - wrong, reviews)}` : ''}, начато новых слов: ${fresh}.`
      : 'Слова не повторялись.',
    grammar.length && `Грамматика: ${names(grammar)}.`,
    topics.length && `Задания экзамена: ${names(topics)}.`,
    tests.length && `Пробные тесты: ${names(tests)}.`,
  ].filter(Boolean);
}

export function SinceLesson({ data, title }) {
  const lines = sinceLesson(data, title);
  if (!lines.length) return null;
  return (
    <section class="panel st-block">
      <h4>С прошлого урока, {formatDay(data.lastLesson)}</h4>
      <ul class="st-lines">{lines.map((l) => <li key={l}>{l}</li>)}</ul>
    </section>
  );
}

const WEAK = 0.8;

/** Steps of the grammar route: how many are done, which are open again after a failed check, the lowest scores. */
export function GrammarRouteBlock({ route }) {
  const [names, setNames] = useState(new Map());
  useEffect(() => {
    let live = true;
    getLessonsIndex().then((i) => { if (live) setNames(new Map((i?.route ?? []).map((s) => [s.id, s]))); }, () => {});
    return () => { live = false; };
  }, []);
  if (!route?.level && !route?.steps?.length) return null;
  const steps = route.steps.map((s) => ({ ...s, ...(names.get(s.id) ?? { title: s.id }) }));
  const done = steps.filter((s) => s.stage > 0).length;
  const hard = steps.filter((s) => s.stage === 0 || (s.total && s.ok / s.total < WEAK))
    .sort((a, b) => a.stage - b.stage || a.ok / (a.total || 1) - b.ok / (b.total || 1)).slice(0, 10);
  return (
    <section class="panel st-block">
      <h4>Маршрут по грамматике</h4>
      <p>{route.level ? `Уровень маршрута ${route.level}. ` : ''}Пройдено {countLabel(done, ['шаг', 'шага', 'шагов'])}.</p>
      {hard.length > 0 && (
        <>
          <p>Что стоит разобрать на уроке:</p>
          <ul class="st-words">
            {hard.map((s) => (
              <li key={s.id} class="st-word">
                <span class="st-word__text">{plain(s.title)}</span>
                <div class="st-word__meta">
                  {s.level && <LevelChip level={s.level} size="s" />}
                  {s.total > 0 && <small>Верно {s.ok} из {s.total}</small>}
                  {s.stage === 0 && <Chip size="s" tone="warn">Проверка не пройдена</Chip>}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** The sentence of a text that holds the gap of the question, or the question itself. */
function questionText({ item, passage }) {
  const gap = /\((\d{1,2})\)/.exec(item.q ?? '');
  const sentence = gap && passage?.text?.split(/(?<=[.!?])\s+/).find((s) => s.includes(`(${gap[1]}) ___`));
  return plain(item.type === 'error' ? item.parts.join(' ') : sentence ?? item.q);
}

export const mistakesText = (questions) => questions.map((q, i) => `${i + 1}. ${questionText(q)}\n   Ответ: ${plain(answerText(q.item))}`).join('\n');

/** Questions of one topic answered wrongly and not corrected since: loaded when the tutor opens them. */
export function ExamMistakes({ exam, topic, title }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState(null); // questions | 'error'
  const [copied, setCopied] = useState('');
  const ids = topic.wrong ?? [];
  useEffect(() => {
    if (!open || state) return undefined;
    let live = true;
    getExamsIndex().then(async (i) => {
      const entry = i.exams.find((e) => e.id === exam);
      const failed = (entry.tests ?? []).filter((t) => ids.some((id) => testOf(id) === t.id));
      const [file, ...tests] = await Promise.all([entry.topics.find((t) => t.id === topic.id), ...failed].map((x) => getLessonFile(x.file)));
      const sets = [...file.sets, ...testSets(tests.map((t, n) => ({ ...t, id: failed[n].id })), topic.id)];
      if (live) setState(mistakeQuestions(sets, ids));
    }).catch(() => { if (live) setState('error'); });
    return () => { live = false; };
  }, [open]);
  const text = useMemo(() => (Array.isArray(state) ? mistakesText(state) : ''), [state]);
  if (!ids.length) return null;
  const copy = async () => {
    try { await navigator.clipboard.writeText(`${title}\n\n${text}`); setCopied('Скопировано'); } catch { setCopied('Браузер не дал скопировать'); }
  };
  return (
    <details class="st-mistakes" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{title}: {countLabel(topic.mistakes, ['ошибка', 'ошибки', 'ошибок'])}</summary>
      {!state ? open && <p role="status">Загружаем вопросы…</p>
        : state === 'error' ? <p role="alert">Не получилось загрузить вопросы. Закрой список и открой ещё раз.</p>
          : !state.length ? <p>Этих вопросов на сайте уже нет.</p> : (
            <>
              {topic.mistakes > state.length && <p>Показаны последние {state.length}.</p>}
              <ol class="st-tasks">
                {state.map((q) => (
                  <li key={q.id}>
                    <p lang="en">{questionText(q)}</p>
                    <p><b>Ответ:</b> <span lang="en">{plain(answerText(q.item))}</span></p>
                    <small>{plain(q.item.why)}</small>
                  </li>
                ))}
              </ol>
              <div class="desk-row"><button type="button" onClick={copy}>Скопировать для урока</button><span role="status">{copied}</span></div>
            </>
          )}
    </details>
  );
}

