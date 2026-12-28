// «Группы» (/groups): a student joins a teacher's group with a code and may leave; a teacher opens groups, sets tasks and
// sees the week of each member (server/src/routes/groups.js). What the teacher sees is said before joining.
import { useState } from 'preact/hooks';
import { Button, Card, EmptyState, ErrorState, Field, Select, Skeleton, TextInput } from '../../components/index.js';
import { api } from '../../lib/api.js';
import { formatDay } from '../../lib/date.js';
import { useAsync } from '../../lib/hooks.js';
import { SKILLS } from '../../lib/journal.js';
import { countLabel } from '../../lib/labels.js';
import { href } from '../../lib/router.js';
import { user } from '../../lib/store.js';
import { toastError, toastSuccess } from '../../lib/toast.js';
import { THEMES } from '../themes/themes.js';
import { CopyButton } from '../plus/CopyButton.jsx';
import '../../study/kit/kit.css';
import '../stats/stats.css';

const PEOPLE = ['ученик', 'ученика', 'учеников'];
const TASKS = [['', 'Своими словами'], ['/learn', 'Занятие дня'], ['/review?n=20', 'Повторить слова'], ['/weak', 'Слабые места'], ['/writing', 'Письмо'], ['/dialogs', 'Свободный диалог'], ['/shadow', 'Повтор за диктором'], ['/confusing', 'Похожие слова'], ...THEMES.map((t) => [`/themes/${t.id}`, `Тема «${t.title}», ${t.level}`])];
const attempt = async (fn, done) => { try { await fn(); done?.(); } catch (err) { toastError(err.message); } };

function Join({ onDone }) {
  const [code, type] = useState(''), [found, see] = useState(null), [error, fail] = useState('');
  const look = async (e) => { e.preventDefault(); fail(''); try { see(await api.post('/api/groups/look', { code })); } catch (err) { see(null); fail(err.message); } };
  return (
    <Card padding="l" class="kit"><h2>Присоединиться к группе</h2>
      <form class="row" onSubmit={look}><TextInput aria-label="Код группы" placeholder="Код от преподавателя" value={code} maxLength={20} autocomplete="off" onInput={(e) => { type(e.currentTarget.value); see(null); }} /><Button type="submit" variant="secondary" disabled={code.trim().length < 4}>Найти</Button></form>
      {error && <p role="alert">{error}</p>}
      {found && <div role="status" class="kit"><p><strong>{found.name}</strong>, ведёт {found.teacher || 'преподаватель без имени'}.</p>
        <p>Преподаватель увидит твоё имя, дни занятий, минуты по навыкам и долю верных ответов за последние семь дней, начиная с сегодняшнего. Почту, слова, тексты и заметки он не увидит. Выйти можно в любой момент.</p>
        <Button onClick={() => attempt(() => api.post('/api/groups/join', { code }), () => { type(''); see(null); toastSuccess('Ты в группе'); onDone(); })}>Вступить</Button></div>}
    </Card>
  );
}

function Joined({ groups, reload }) {
  const [sure, ask] = useState(null);
  if (!groups.length) return null;
  return <Card padding="l" class="kit"><h2>Я учусь</h2><ul class="kit-variants">{groups.map((g) => <li key={g.id}><strong>{g.name}</strong><span class="muted">{g.teacher}</span><Button variant="ghost" onClick={() => ask(sure === g.id ? null : g.id)}>Выйти</Button>
    {sure === g.id && <span role="alert">Преподаватель перестанет видеть твои занятия. <Button variant="danger" onClick={() => attempt(() => api.post(`/api/groups/${g.id}/leave`, {}), reload)}>Выйти из группы</Button></span>}</li>)}</ul></Card>;
}

function Group({ id, onBack }) {
  const g = useAsync(() => api.get(`/api/groups/${id}`), [id]);
  const [title, name] = useState(''), [path, to] = useState(''), [due, until] = useState(''), [sure, ask] = useState(null);
  if (g.error) return <ErrorState error={g.error} onRetry={g.reload} />;
  if (!g.data) return <Skeleton height={240} />;
  const { members, tasks, code } = g.data, url = `/api/groups/${id}`;
  const add = (e) => { e.preventDefault(); attempt(() => api.post(`${url}/tasks`, { title: title.trim() || TASKS.find((t) => t[0] === path)[1], path, due: due || null }), () => { name(''); g.reload(); }); };
  const remove = (key, label, fn) => (sure === key ? <Button variant="danger" onClick={() => attempt(fn, () => { ask(null); if (key === 'group') onBack(); else g.reload(); })}>{label}</Button> : <Button variant="ghost" onClick={() => ask(key)}>{label}</Button>);
  return (
    <div class="kit"><Button variant="ghost" onClick={onBack}>← Все группы</Button><h2>{g.data.name}</h2>
      <p class="row">Код для учеников: <strong class="tabular">{code}</strong> <CopyButton text={code}>Скопировать</CopyButton></p>
      <Card padding="l" class="kit"><h3>Неделя группы</h3>
        {members.length ? <div class="stats-skills__scroll"><table class="stats-skills"><thead><tr><th scope="col">Ученик</th><th scope="col">Дней</th>{SKILLS.map((s) => <th scope="col" key={s.id}>{s.label}</th>)}<th scope="col">Верно</th><th scope="col">Заданий</th><th scope="col"><span class="visually-hidden">Убрать</span></th></tr></thead>
          <tbody>{members.map((m) => <tr key={m.id}><th scope="row">{m.name || 'Без имени'}</th><td>{m.days}</td>{SKILLS.map((s) => <td key={s.id}>{m.minutes[s.id] ? `${m.minutes[s.id]} мин` : '—'}</td>)}<td>{m.right == null ? '—' : `${m.right}%`}</td><td>{m.done.length} из {tasks.length}</td><td>{remove(`m${m.id}`, 'Убрать', () => api.del(`${url}/members/${m.id}`))}</td></tr>)}</tbody></table></div>
          : <p>Пока никого нет. Дай ученикам код: они сами вступят на странице «Группы».</p>}
        <p class="muted">Числа за семь дней, но не раньше дня вступления.</p></Card>
      <Card padding="l" class="kit"><h3>Задания группы</h3>
        <form class="kit" onSubmit={add}>
          <Field label="Раздел"><Select value={path} onChange={(v) => to(v)} options={TASKS.map(([value, label]) => ({ value, label }))} /></Field>
          <Field label="Что сделать"><TextInput value={title} maxLength={200} placeholder={path ? 'Можно оставить пустым' : 'Например: принести тетрадь'} onInput={(e) => name(e.currentTarget.value)} /></Field>
          <Field label="Срок, если нужен"><TextInput type="date" value={due} onInput={(e) => until(e.currentTarget.value)} /></Field>
          <Button type="submit" disabled={!path && !title.trim()}>Задать всей группе</Button>
        </form>
        <ul class="kit-variants">{tasks.map((t) => <li key={t.id}><strong>{t.title}</strong>{t.due && <span class="muted">до {formatDay(t.due)}</span>}<span>сделали {members.filter((m) => m.done.includes(t.id)).length} из {members.length}</span><Button variant="ghost" onClick={() => attempt(() => api.del(`${url}/tasks/${t.id}`), g.reload)}>Убрать</Button></li>)}</ul></Card>
      {remove('group', 'Удалить группу', () => api.del(url))}
    </div>
  );
}

export default function Groups() {
  const me = user.value?.id;
  const list = useAsync(() => (me ? api.get('/api/groups') : null), [me]);
  const [open, set] = useState(null), [name, type] = useState('');
  if (!me) return <div class="page"><h1>Группы</h1><EmptyState title="Нужен аккаунт" text="Группа связывает аккаунты ученика и преподавателя." action={<Button href={href('/account')}>Войти</Button>} /></div>;
  if (open) return <div class="page"><h1>Группы</h1><Group id={open} onBack={() => { set(null); list.reload(); }} /></div>;
  const create = (e) => { e.preventDefault(); attempt(() => api.post('/api/groups', { name }), () => { type(''); list.reload(); }); };
  return (
    <div class="page kit"><h1>Группы</h1>
      <p>Вступать в группу необязательно: сайт полностью работает и без неё.</p>
      {list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : !list.data ? <Skeleton height={160} /> : <>
        <Joined groups={list.data.joined} reload={list.reload} />
        <Join onDone={list.reload} />
        <Card padding="l" class="kit"><h2>Я преподаю</h2>
          {list.data.own.length > 0 && <ul class="kit-variants">{list.data.own.map((g) => <li key={g.id}><Button variant="secondary" onClick={() => set(g.id)}>{g.name}</Button><span class="muted">{countLabel(g.members, PEOPLE)}, код {g.code}</span></li>)}</ul>}
          <form class="row" onSubmit={create}><TextInput aria-label="Название группы" placeholder="Например: 9 «Б», вторник" value={name} maxLength={80} onInput={(e) => type(e.currentTarget.value)} /><Button type="submit" variant="secondary" disabled={!name.trim()}>Создать группу</Button></form></Card>
      </>}
    </div>
  );
}
