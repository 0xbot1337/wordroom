// «Слова от преподавателя»: words the tutor assigned to the signed-in learner (server/src/routes/students.js).
// Renders nothing when there are none, when signed out and when the server does not answer. Also before the
// first sync of the account on this device: a word the learner already studies elsewhere would look new here,
// and adding it would replace its progress on the server.
//   <TeacherWords />
import { useEffect, useRef, useState } from 'preact/hooks';
import { Plus, X } from 'lucide-preact';
import { api } from '../lib/api.js';
import { online, parseItemKey, getStatus, syncMeta, updateItems, user } from '../lib/store.js';
import { statusPatch } from '../lib/study.js';
import { WORD_FORMS, countLabel } from '../lib/labels.js';
import { toastError, toastSuccess } from '../lib/toast.js';
import { Button } from './Button.jsx';
import { Card } from './Card.jsx';
import { IconButton } from './IconButton.jsx';
import './teacher-words.css';

const ENDPOINT = '/api/teacher-words';
const SHOWN = 5;

/**
 * Puts assigned words into learning: a new word joins the queue of the daily lesson (`queued`, like «Учить»),
 * a known or postponed one returns to reviews, one already being learned stays as it is. A word outside the
 * dictionary becomes the learner's own word; its id comes from the server, so two devices make one card.
 */
export function learnAssigned(items, now = Date.now()) {
  return updateItems(items.map((word, i) => {
    const { c, id } = parseItemKey(word.key);
    return [c, id, (prev) => {
      const own = c === 'custom' && !prev.en
        ? { en: word.en, ru: word.ru, pos: 'phrase', example: '', kind: 'word', origin: 'custom' }
        : null;
      if (prev.status === 'new') return { ...own, queued: i + 1 }; // the queue goes by number: before the learner's own words
      if (prev.status === 'known' || prev.status === 'paused') return { ...own, ...statusPatch(prev, 'review', new Date(now)) };
      return own;
    }];
  }));
}

function addedMessage(items, statuses) {
  if (items.length > 1) return `Добавлено: ${countLabel(items.length, WORD_FORMS)}. Новые попадут в ближайшие занятия`;
  const [word] = items;
  if (statuses[0] === 'new') return `«${word.en}» попадёт в ближайшее занятие дня`;
  if (statuses[0] === 'known' || statuses[0] === 'paused') return `«${word.en}» возвращено в повторение`;
  return `«${word.en}» ты уже учишь`;
}

export function TeacherWords() {
  const viewer = user.value?.id;
  const synced = syncMeta.value.syncedUser;
  return viewer && String(synced) === String(viewer) ? <Assigned key={viewer} viewer={viewer} /> : null;
}

function Assigned({ viewer }) {
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const title = useRef(null);
  const connected = online.value;
  const mine = () => user.peek()?.id === viewer;

  const load = () => api.get(ENDPOINT).then((res) => (Array.isArray(res?.items) ? res.items.filter((w) => w.state === 'new' && parseItemKey(w.key)) : []));
  useEffect(() => {
    if (!connected) return undefined;
    let alive = true;
    load().then((list) => { if (alive && mine()) setItems(list); }, () => {}); // no server: nothing to show
    return () => { alive = false; };
  }, [connected]);

  // The server is asked first: without its answer nothing changes on the device either.
  async function answer(list, state) {
    if (busy) return;
    setBusy(true);
    try {
      let accepted = list;
      if (list.length === 1) await api.post(`${ENDPOINT}/${list[0].id}`, { state });
      else {
        const { ids = [] } = await api.post(ENDPOINT, { ids: list.map((w) => w.id), state });
        accepted = list.filter((w) => ids.includes(w.id));
      }
      if (!mine()) return;
      if (state === 'added' && accepted.length) {
        const statuses = accepted.map((w) => { const { c, id } = parseItemKey(w.key); return getStatus(c, id); });
        learnAssigned(accepted);
        toastSuccess(addedMessage(accepted, statuses));
      }
      const gone = new Set(list.map((w) => w.id));
      setItems((prev) => prev.filter((w) => !gone.has(w.id)));
      title.current?.focus();
    } catch (err) {
      if (!mine()) return;
      if (err?.status === 404) {
        setItems((prev) => prev.filter((w) => !list.includes(w)));
        toastError('Преподаватель уже убрал это слово.');
      } else toastError('Не получилось сохранить ответ. Проверь соединение и попробуй ещё раз.');
    } finally {
      setBusy(false);
    }
  }

  if (!items.length) return null;
  const shown = all ? items : items.slice(0, SHOWN);
  return (
    <Card as="section" class="teacher-words" aria-labelledby="teacher-words-title">
      <h2 id="teacher-words-title" class="teacher-words__title" tabIndex={-1} ref={title}>Слова от преподавателя</h2>
      <p class="muted">Добавь слова, и они попадут в ближайшие занятия.</p>
      <ul class="teacher-words__list">
        {shown.map((w, i) => (
          <li key={w.id}>
            {w.note && w.note !== shown[i - 1]?.note && <p class="teacher-words__note">{w.note}</p>}
            <div class="teacher-words__item">
              <div class="teacher-words__text">
                <Name word={w} />
                {w.ru && <span class="teacher-words__ru">{w.ru}</span>}
              </div>
              <div class="teacher-words__actions">
                <Button variant="secondary" icon={Plus} disabled={busy} aria-label={`Учить «${w.en}»`} onClick={() => answer([w], 'added')}>Учить</Button>
                <IconButton icon={X} label={`Убрать «${w.en}» из списка`} disabled={busy} onClick={() => answer([w], 'dismissed')} />
              </div>
            </div>
          </li>
        ))}
      </ul>
      {items.length > 1 && (
        <div class="row">
          <Button icon={Plus} loading={busy} onClick={() => answer(items, 'added')}>Добавить все ({items.length})</Button>
          {items.length > shown.length && <Button variant="ghost" onClick={() => setAll(true)}>Показать весь список</Button>}
        </div>
      )}
    </Card>
  );
}

function Name({ word }) {
  const { c, id } = parseItemKey(word.key);
  if (c === 'custom') return <span class="teacher-words__en" lang="en">{word.en}</span>;
  return <a class="teacher-words__en" lang="en" href={`#/word/${encodeURIComponent(id)}${c === 'words' ? '' : `?c=${c}`}`}>{word.en}</a>;
}

export default TeacherWords;
