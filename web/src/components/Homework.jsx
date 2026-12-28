// «Домашнее задание»: what the tutor set (server/src/routes/homework.js). Work on the site is found done by its
// results after a sync; only a task in the tutor's own words has a button. Renders nothing when there is none,
// when signed out and when the server does not answer.
//   <Homework />
import { useEffect, useRef, useState } from 'preact/hooks';
import { ArrowRight, Check, CircleCheck, RotateCcw } from 'lucide-preact';
import { api } from '../lib/api.js';
import { formatDay } from '../lib/date.js';
import { KINDS, dueOf, homeworkPath, progressOf } from '../lib/homework.js';
import { href } from '../lib/router.js';
import { online, syncMeta, user } from '../lib/store.js';
import { toastError } from '../lib/toast.js';
import { Button } from './Button.jsx';
import { Card } from './Card.jsx';
import { Chip } from './Chip.jsx';
import { GroupTasks } from './GroupTasks.jsx';
import './homework.css';

const ENDPOINT = '/api/homework';

export function Homework() {
  const viewer = user.value?.id;
  return viewer ? <><List key={viewer} viewer={viewer} /><GroupTasks /></> : null;
}

function List({ viewer }) {
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(null);
  const title = useRef(null);
  const connected = online.value;
  const synced = syncMeta.value.lastSync; // results reach the server with a sync, then the work may be done
  const mine = () => user.peek()?.id === viewer;

  const load = () => api.get(ENDPOINT).then((res) => (Array.isArray(res?.items) ? res.items.filter((h) => KINDS[h?.kind]) : []));
  useEffect(() => {
    if (!connected) return undefined;
    let alive = true;
    load().then((list) => { if (alive && mine()) setItems(list); }, () => {}); // no server: nothing to show
    return () => { alive = false; };
  }, [connected, synced]);

  async function mark(item, done) {
    if (busy) return;
    setBusy(item.id);
    try {
      await api.post(`${ENDPOINT}/${item.id}`, { done });
      if (!mine()) return;
      setItems((prev) => prev.map((h) => (h.id === item.id ? { ...h, done_at: done ? new Date().toISOString() : null } : h)));
      title.current?.focus();
    } catch (err) {
      if (!mine()) return;
      if (err?.status === 404) {
        setItems((prev) => prev.filter((h) => h.id !== item.id));
        toastError('Преподаватель уже убрал это задание.');
      } else toastError('Не получилось сохранить отметку. Проверь соединение и попробуй ещё раз.');
    } finally { setBusy(null); }
  }

  if (!items.length) return null;
  const open = items.filter((h) => !h.done_at);
  const done = items.filter((h) => h.done_at);
  return (
    <Card as="section" class="homework" aria-labelledby="homework-title">
      <h2 id="homework-title" class="homework__title" tabIndex={-1} ref={title}>Домашнее задание</h2>
      {!open.length && <p class="homework__all"><CircleCheck aria-hidden="true" /> Всё сделано. Преподаватель увидит результаты.</p>}
      {open.length > 0 && <ul class="homework__list">{open.map((h) => <Item key={h.id} item={h} busy={busy === h.id} onMark={mark} />)}</ul>}
      {done.length > 0 && (
        <details class="homework__done">
          <summary>Сделано за неделю: {done.length}</summary>
          <ul class="homework__list">{done.map((h) => <Item key={h.id} item={h} busy={busy === h.id} onMark={mark} />)}</ul>
        </details>
      )}
    </Card>
  );
}

function Item({ item, busy, onMark }) {
  const path = homeworkPath(item);
  const due = dueOf(item);
  const progress = progressOf(item);
  const done = Boolean(item.done_at);
  return (
    <li class="homework__item">
      <div class="homework__text">
        <p class="homework__name">{item.title}</p>
        <p class="homework__meta">
          <span>{item.kind === 'task' ? 'От преподавателя' : KINDS[item.kind]}</span>
          {done ? <span>Сделано {formatDay(new Date(item.done_at))}</span>
            : due.text && (due.late ? <Chip size="s" tone="warn">{due.text}</Chip> : <span>{due.text}</span>)}
          {progress && <span>{progress}</span>}
        </p>
        {item.note && <p class="homework__note">{item.note}</p>}
      </div>
      {path
        ? <Button variant={done ? 'ghost' : 'secondary'} href={href(path)} iconRight={ArrowRight} aria-label={`${done ? 'Открыть' : 'Начать'}: ${item.title}`}>{done ? 'Открыть' : item.count ? 'Продолжить' : 'Начать'}</Button>
        : <Button variant={done ? 'ghost' : 'secondary'} icon={done ? RotateCcw : Check} loading={busy} aria-label={`${done ? 'Вернуть' : 'Сделано'}: ${item.title}`} onClick={() => onMark(item, !done)}>{done ? 'Вернуть' : 'Сделано'}</Button>}
    </li>
  );
}

export default Homework;
