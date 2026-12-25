// Homework of one student: a lesson, an exercise set, a test, a topic to talk about or a task in the tutor's own
// words, with a due date. Work on the site is ticked off by its results (server/src/routes/homework.js).
import { useEffect, useMemo, useState } from 'preact/hooks';
import { getExamsIndex, getLessonsIndex } from '../../lib/data.js';
import { addDays, dayKey, formatDay } from '../../lib/date.js';
import { KINDS, dueOf, progressOf } from '../../lib/homework.js';
import { addHomework, getHomework, removeHomework } from './StudentData.js';

const plain = (s) => String(s ?? '').replace(/\*+/g, '');
const nameOf = (exam) => exam.short ?? plain(exam.title).split(' · ')[0];

/** What can be set on the site: { grammar | topic | test | speaking: [{ group, items: [{ ref, title, max }] }] }. */
export function materialsOf(lessons, exams) {
  const groups = new Map();
  for (const l of lessons?.grammar ?? []) {
    if (!groups.has(l.group)) groups.set(l.group, []);
    groups.get(l.group).push({ ref: l.id, title: plain(l.title), max: l.exercises || 1 });
  }
  const list = exams?.exams ?? [];
  const tests = (e) => [
    ...(e.variant && e.topics.some((t) => t.sets?.some((s) => s.exam)) ? [{ ref: `${e.id}/random`, title: 'Случайный вариант', max: 1 }] : []),
    ...e.tests.map((t) => ({ ref: `${e.id}/${t.id}`, title: plain(t.title), max: 1 })),
  ];
  return {
    grammar: [...groups].map(([group, items]) => ({ group, items })),
    topic: list.map((e) => ({ group: nameOf(e), items: e.topics.filter((t) => t.sets?.length).map((t) => ({ ref: `${e.id}/${t.id}`, title: `${/^[A-ZА-Я]?\d/.test(t.tasks) ? `${t.tasks}. ` : ''}${plain(t.title)}`, max: t.sets.length })) })),
    test: list.map((e) => ({ group: nameOf(e), items: tests(e) })).filter((g) => g.items.length),
    speaking: [{ group: 'Темы', items: (lessons?.speaking ?? []).map((l) => ({ ref: l.id, title: plain(l.title), max: 1 })) }],
  };
}

const EMPTY = { ref: '', title: '', note: '', need: 1 };
const NEED = { grammar: 'Сколько упражнений сделать', topic: 'Сколько наборов решить' };

export function StudentHomework({ student, fail, say }) {
  const [kind, setKind] = useState('grammar');
  const [form, setForm] = useState(EMPTY);
  const [due, setDue] = useState('');
  const [items, setItems] = useState(null);
  const [index, setIndex] = useState(null);
  const [busy, setBusy] = useState(false);

  const refresh = () => getHomework(student.id).then((res) => setItems(res.items));
  useEffect(() => { refresh().catch(fail); }, [student.id]);
  useEffect(() => {
    let live = true;
    Promise.allSettled([getLessonsIndex(), getExamsIndex()]).then(([l, e]) => { if (live) setIndex(materialsOf(l.value, e.value)); });
    return () => { live = false; };
  }, []);

  const groups = index?.[kind] ?? [];
  const found = useMemo(() => groups.flatMap((g) => g.items.map((i) => ({ ...i, group: g.group }))).find((i) => i.ref === form.ref), [groups, form.ref]);
  const own = kind === 'task';
  const ready = own ? form.title.trim() : found;
  const change = (patch) => setForm((f) => ({ ...f, ...patch }));
  const pickKind = (next) => { setKind(next); setForm((f) => ({ ...EMPTY, note: f.note })); };

  async function act(run, message) {
    setBusy(true);
    try {
      await run();
      say(message);
      await refresh();
    } catch (err) { fail(err); } finally { setBusy(false); }
  }
  const send = (e) => {
    e.preventDefault();
    const title = own ? form.title.trim() : kind === 'topic' || kind === 'test' ? `${found.group}: ${found.title}` : found.title;
    act(async () => {
      await addHomework(student.id, {
        kind, title: title.slice(0, 200), note: form.note.trim(), due: due || null,
        ...(own ? {} : { ref: form.ref }), ...(NEED[kind] ? { need: Math.min(form.need, found.max, 100) } : {}),
      });
      setForm(EMPTY);
    }, `Задано: ${title}. Ученик увидит задание на странице «Сегодня».`);
  };

  const today = dayKey();
  const open = (items ?? []).filter((h) => !h.done_at);
  const done = (items ?? []).filter((h) => h.done_at);
  const quick = [['завтра', 1], ['через 3 дня', 3], ['через неделю', 7]];
  return (
    <>
      <form class="panel st-block" onSubmit={send}>
        <h4>Новое задание</h4>
        <div class="desk-row" role="group" aria-label="Что задать">
          {Object.entries(KINDS).map(([k, label]) => <button type="button" key={k} aria-pressed={kind === k} onClick={() => pickKind(k)}>{label}</button>)}
        </div>
        {own ? (
          <label class="st-field">Что сделать
            <input value={form.title} maxLength={200} placeholder="Например, написать рассказ о выходных" onInput={(e) => change({ title: e.currentTarget.value })} />
          </label>
        ) : (
          <label class="st-field">Материал
            <select value={form.ref} disabled={!index} onChange={(e) => change({ ref: e.currentTarget.value, need: 1 })}>
              <option value="">{index ? 'Выбери из списка' : 'Загружаем…'}</option>
              {groups.map((g) => <optgroup key={g.group} label={g.group}>{g.items.map((i) => <option key={i.ref} value={i.ref}>{i.title}</option>)}</optgroup>)}
            </select>
          </label>
        )}
        {NEED[kind] && found && (
          <label class="st-field">{NEED[kind]}, всего {found.max}
            <input type="number" inputMode="numeric" min={1} max={Math.min(found.max, 100)} value={form.need} onInput={(e) => change({ need: Math.max(1, Math.min(found.max, 100, Math.round(Number(e.currentTarget.value)) || 1)) })} />
          </label>
        )}
        <div class="st-mark">
          <label class="st-field">Срок, необязательно
            <input type="date" min={today} value={due} onInput={(e) => setDue(e.currentTarget.value)} />
          </label>
          {quick.map(([label, n]) => <button type="button" key={n} aria-pressed={due === addDays(today, n)} onClick={() => setDue(addDays(today, n))}>{label}</button>)}
        </div>
        <label class="st-field">Комментарий, необязательно
          <textarea rows={2} maxLength={1000} value={form.note} placeholder="На что обратить внимание" onInput={(e) => change({ note: e.currentTarget.value })} />
        </label>
        <div class="desk-row"><button class="primary" disabled={busy || !ready}>Задать</button></div>
        {!own && <small>Сайт сам отметит, что задание сделано, когда у ученика появится новый результат.</small>}
      </form>
      <section class="st-block">
        <h4>Задано</h4>
        {!items ? <p role="status">Загружаем…</p> : !items.length ? <p>Заданий пока не было.</p> : <Rows items={open} busy={busy} onRemove={(h) => act(() => removeHomework(student.id, h.id), `Задание «${h.title}» убрано.`)} />}
        {items?.length > 0 && !open.length && <p>Невыполненных заданий нет.</p>}
      </section>
      {done.length > 0 && (
        <section class="st-block">
          <h4>Выполнено</h4>
          <Rows items={done} busy={busy} onRemove={(h) => act(() => removeHomework(student.id, h.id), `Задание «${h.title}» убрано.`)} />
        </section>
      )}
    </>
  );
}

function Rows({ items, busy, onRemove }) {
  return (
    <ul class="st-words">
      {items.map((h) => {
        const due = dueOf(h);
        const progress = progressOf(h);
        const state = h.done_at ? `Выполнено ${formatDay(new Date(h.done_at))}` : progress ? '' : 'Ещё не начато';
        return (
          <li key={h.id} class="st-word">
            <span class="st-word__text"><strong>{h.title}</strong></span>
            <div class="st-word__meta">
              <small>{KINDS[h.kind]}</small>
              {due.text && <small>{due.late ? <b>{due.text}</b> : due.text}</small>}
              {state && <small>{state}</small>}
              {progress && <small>{progress}</small>}
              <small>Задано {formatDay(new Date(h.created_at))}</small>
              {h.note && <small>{h.note}</small>}
              <button type="button" disabled={busy} aria-label={`Убрать задание «${h.title}»`} onClick={() => onRemove(h)}>Убрать</button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
