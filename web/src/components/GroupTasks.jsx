// Tasks of the groups the learner has joined. Nothing without groups, without an account or without the server.
import { useEffect, useState } from 'preact/hooks';
import { api } from '../lib/api.js';
import { formatDay } from '../lib/date.js';
import { href } from '../lib/router.js';
import { online, user } from '../lib/store.js';
import { toastError } from '../lib/toast.js';
import { Button } from './Button.jsx';
import { Card } from './Card.jsx';
import '../study/kit/kit.css';

export function GroupTasks() {
  const me = user.value?.id, on = online.value;
  const [groups, set] = useState([]);
  useEffect(() => {
    set([]);
    if (!me || !on) return undefined;
    let alive = true;
    api.get('/api/groups').then((r) => { if (alive) set((r?.joined ?? []).filter((g) => g.tasks?.length)); }, () => {});
    return () => { alive = false; };
  }, [me, on]);
  if (!groups.length) return null;
  const mark = async (g, t) => {
    try {
      await api.post(`/api/groups/${g.id}/tasks/${t.id}/done`, { done: !t.done });
      set((all) => all.map((x) => (x.id === g.id ? { ...x, tasks: x.tasks.map((y) => (y.id === t.id ? { ...y, done: !t.done } : y)) } : x)));
    } catch (err) { toastError(err.message); }
  };
  return (
    <Card padding="l" class="kit"><h2>Задания группы</h2>
      {groups.map((g) => <section key={g.id} class="kit"><h3>{g.name}</h3><ul class="kit-variants">{g.tasks.map((t) => <li key={t.id}>{t.path ? <a href={href(t.path)}>{t.title}</a> : <span>{t.title}</span>}{t.due && <span class="muted">до {formatDay(t.due)}</span>}<Button variant={t.done ? 'soft' : 'secondary'} aria-pressed={t.done} onClick={() => mark(g, t)}>{t.done ? 'Сделано' : 'Отметить'}</Button></li>)}</ul></section>)}
    </Card>
  );
}
