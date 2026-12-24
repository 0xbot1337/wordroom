// «Ученики»: everyone who studies on the site, with search and sorting. A student opens in place.
import { useEffect, useRef, useState } from 'preact/hooks';
import { relativeDay, dayKey } from '../../lib/date.js';
import { useDebouncedValue } from '../../lib/hooks.js';
import { DAY_FORMS, countLabel, formatNumber } from '../../lib/labels.js';
import { getStudents } from './StudentData.js';
import { StudentPager } from './StudentWordList.jsx';
import { StudentView } from './StudentView.jsx';
import './Students.css';

const SORTS = {
  active: 'По последней активности', name: 'По имени', streak: 'По серии', known: 'По выученным словам',
  learning: 'По словам в работе', fresh: 'По новым словам за неделю', reviews: 'По повторениям за неделю',
};
const PEOPLE = ['ученик', 'ученика', 'учеников'];

export default function Students({ fail }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('active');
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(null);
  const last = useRef(null); // the student just closed: the focus returns to their card
  const q = useDebouncedValue(query.trim(), 250);

  useEffect(() => {
    if (open) return undefined;
    let live = true;
    setBusy(true);
    getStudents({ q, sort, page }).then((res) => {
      if (!live) return;
      if (!res.students.length && page) setPage(0);
      else setData(res);
    }, (err) => { if (live) fail(err); }).finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [q, sort, page, open]);

  if (open) return <section class="desk st"><StudentView key={open} id={open} fail={fail} onBack={() => { last.current = open; setOpen(null); }} /></section>;
  return (
    <section class="desk st">
      <h2>Ученики</h2>
      <p>Открой ученика, чтобы увидеть его слова и результаты, собрать лист урока и назначить новые слова. Личные заметки учеников здесь не показываются.</p>
      <div class="st-filters">
        <label class="st-field st-field--wide">Поиск
          <input type="search" value={query} maxLength={120} placeholder="Имя, почта или Telegram" onInput={(e) => { setQuery(e.currentTarget.value); setPage(0); }} />
        </label>
        <label class="st-field st-field--wide">Порядок
          <select value={sort} onChange={(e) => { setSort(e.currentTarget.value); setPage(0); }}>
            {Object.entries(SORTS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
      </div>
      {!data ? <p role="status">Загружаем учеников…</p> : (
        <div class="st-block" aria-busy={busy}>
          <strong role="status">{countLabel(data.total, PEOPLE)}</strong>
          {!data.students.length && <p>{q ? 'Никого не нашли. Проверь имя или почту.' : 'Здесь появятся ученики, когда они войдут на сайт.'}</p>}
          {data.students.map((s) => (
            <button type="button" key={s.id} class="st-card" onClick={() => setOpen(s.id)}
              ref={(el) => { if (el && last.current === s.id) { last.current = null; el.focus(); } }}>
              <span class="st-card__name">
                <strong>{s.name || s.email || s.telegram || 'Без имени'}</strong>
                <small>{s.active ? `Последняя активность ${relativeDay(dayKey(new Date(s.active)))}` : 'На сайт ещё не заходил'}{s.streak ? `, серия ${countLabel(s.streak, DAY_FORMS)}` : ''}</small>
              </span>
              <span class="st-card__facts">
                {[['Знает', s.known], ['Учит', s.learning], ['Новых за неделю', s.fresh], ['Повторений за неделю', s.reviews]]
                  .map(([label, n]) => <span key={label}><small>{label}</small> <b>{formatNumber(n)}</b></span>)}
              </span>
            </button>
          ))}
          <StudentPager page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} disabled={busy} />
        </div>
      )}
    </section>
  );
}
