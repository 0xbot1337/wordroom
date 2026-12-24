// Assigning words: dictionary search, a word of one's own, a comment, and the list of what was assigned before.
import { useEffect, useState } from 'preact/hooks';
import { LevelChip } from '../../components/index.js';
import { formatDay } from '../../lib/date.js';
import { useDebouncedValue } from '../../lib/hooks.js';
import { WORD_FORMS, countLabel } from '../../lib/labels.js';
import { assignWords, findToAssign, getAssigned, unassignWord } from './StudentData.js';

const STATES = { new: 'Ученик ещё не ответил', added: 'Добавлено в обучение', dismissed: 'Ученик отказался' };
const same = (a, b) => (a.key && b.key ? a.key === b.key : a.en.toLowerCase() === b.en.toLowerCase());

/** `initial` — words ticked in the other tabs; onDone() after they were sent. */
export function StudentAssign({ student, initial, onDone, fail, say }) {
  const [chosen, setChosen] = useState(() => initial.map(({ key, en, ru }) => ({ key, en, ru })));
  const [query, setQuery] = useState('');
  const [found, setFound] = useState(null);
  const [own, setOwn] = useState({ en: '', ru: '' });
  const [note, setNote] = useState('');
  const [items, setItems] = useState(null);
  const [busy, setBusy] = useState(false);
  const q = useDebouncedValue(query.trim(), 250);

  const refresh = () => getAssigned(student.id).then((res) => setItems(res.items));
  useEffect(() => { refresh().catch(fail); }, [student.id]);
  useEffect(() => {
    let live = true;
    if (q.length < 2) { setFound(null); return undefined; }
    findToAssign(q).then((list) => { if (live) setFound(list); }, (err) => { if (live) { setFound([]); fail(err); } });
    return () => { live = false; };
  }, [q]);

  const has = (w) => chosen.some((c) => same(c, w));
  const toggle = (w) => setChosen((list) => (list.some((c) => same(c, w)) ? list.filter((c) => !same(c, w)) : [...list, { key: w.key, en: w.en, ru: w.ru }]));
  const ownReady = /[a-z]/i.test(own.en) && own.ru.trim();
  const addOwn = (e) => {
    e.preventDefault();
    const word = { en: own.en.trim(), ru: own.ru.trim() };
    if (!has(word)) toggle(word);
    setOwn({ en: '', ru: '' });
  };

  async function act(run, message) {
    setBusy(true);
    try {
      await run();
      say(message);
      await refresh();
    } catch (err) { fail(err); } finally { setBusy(false); }
  }
  const send = () => act(async () => {
    await assignWords(student.id, chosen.map(({ key, en, ru }) => (key ? { key, en, ru } : { en, ru })), note.trim());
    setChosen([]);
    setNote('');
    onDone();
  }, `Назначено: ${countLabel(chosen.length, WORD_FORMS)}. Ученик увидит их на странице «Сегодня».`);

  return (
    <>
      <section class="panel st-block">
        <h4>Новое назначение</h4>
        <label class="st-field">Найти в словаре
          <input type="search" value={query} maxLength={100} placeholder="Слово, фразовый глагол, сочетание или перевод" onInput={(e) => setQuery(e.currentTarget.value)} />
        </label>
        {found && (found.length ? (
          <div class="st-found">
            {found.map((w) => (
              <button type="button" key={w.key} aria-pressed={has(w)} onClick={() => toggle(w)}>
                <strong lang="en">{w.en}</strong> {w.level && <LevelChip level={w.level} size="s" />} <span class="st-word__ru">{w.ru}</span>
              </button>
            ))}
          </div>
        ) : <p role="status">В словаре такого нет. Добавь своё слово с переводом ниже.</p>)}
        <details>
          <summary>Своё слово или выражение</summary>
          <form class="desk st-own" onSubmit={addOwn}>
            <label class="st-field">По-английски<input lang="en" value={own.en} maxLength={200} onInput={(e) => setOwn({ ...own, en: e.currentTarget.value })} /></label>
            <label class="st-field">Перевод<input value={own.ru} maxLength={300} onInput={(e) => setOwn({ ...own, ru: e.currentTarget.value })} /></label>
            <button disabled={!ownReady}>Добавить к назначению</button>
          </form>
        </details>
        {chosen.length > 0 && (
          <div class="st-block">
            <strong>Выбрано: {countLabel(chosen.length, WORD_FORMS)}</strong>
            <div class="desk-row">
              {chosen.map((w) => <button type="button" key={w.key ?? w.en} aria-label={`Убрать «${w.en}» из назначения`} onClick={() => toggle(w)}><span lang="en">{w.en}</span> <span aria-hidden="true">×</span></button>)}
            </div>
          </div>
        )}
        <label class="st-field">Комментарий для ученика, необязательно
          <textarea rows={2} maxLength={500} value={note} placeholder="Например, используй эти слова в рассказе к пятнице" onInput={(e) => setNote(e.currentTarget.value)} />
        </label>
        <div class="desk-row">
          <button type="button" class="primary" disabled={busy || !chosen.length || chosen.length > 100} onClick={send}>Назначить{chosen.length ? ` (${chosen.length})` : ''}</button>
          {chosen.length > 100 && <small>За один раз можно назначить до 100 слов.</small>}
        </div>
      </section>
      <section class="st-block">
        <h4>Назначено раньше</h4>
        {!items ? <p role="status">Загружаем…</p> : !items.length ? <p>Назначений пока нет.</p> : (
          <ul class="st-words">
            {items.map((w) => (
              <li key={w.id} class="st-word">
                <span class="st-word__text">
                  <span class="st-word__en" lang="en">{w.en}</span><span class="st-word__ru">{w.ru}</span>
                </span>
                <div class="st-word__meta">
                  <small>{STATES[w.state]}</small><small>{formatDay(new Date(w.created_at))}</small>
                  {w.note && <small>{w.note}</small>}
                  <button type="button" disabled={busy} aria-label={`Отменить назначение «${w.en}»`} onClick={() => act(() => unassignWord(student.id, w.id), `Назначение «${w.en}» отменено.`)}>Отменить</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
