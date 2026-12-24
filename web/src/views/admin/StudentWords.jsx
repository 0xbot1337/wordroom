// A student's words: filters, search, sorting, paging and ticks for the lesson.
import { useEffect, useState } from 'preact/hooks';
import { useDebouncedValue } from '../../lib/hooks.js';
import { WORD_FORMS, countLabel } from '../../lib/labels.js';
import { getWords, nameWords, siteKeys } from './StudentData.js';
import { StudentPager, StudentWordList } from './StudentWordList.jsx';

const PERIODS = { 0: 'За всё время', 7: 'За 7 дней', 14: 'За 14 дней', 30: 'За 30 дней' };
const STATUSES = { all: 'Все', learning: 'Учит', known: 'Знает', hard: 'Трудные' };
const SOURCES = { all: 'Все', dict: 'Из словаря', own: 'Свои слова' };
const SORTS = { new: 'Сначала новые', old: 'Сначала старые', weak: 'Сначала слабые', az: 'По алфавиту' };
const COURSES = { en: 'Английский', de: 'Немецкий' };

function Choice({ label, value, options, onChange }) {
  return (
    <label class="st-field">{label}
      <select value={value} onChange={(e) => onChange(e.currentTarget.value)}>
        {Object.entries(options).map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  );
}

export function StudentWords({ student, german, version, picked, onToggle, onPick, fail }) {
  const [filters, setFilters] = useState({ course: 'en', days: '0', status: 'all', source: 'all', sort: 'new' });
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const q = useDebouncedValue(query.trim(), 250);
  const set = (name) => (value) => { setFilters((f) => ({ ...f, [name]: value })); setPage(0); };

  useEffect(() => {
    let live = true;
    setBusy(true);
    (async () => {
      const res = await getWords(student.id, { ...filters, days: Number(filters.days), q, keys: await siteKeys(q, filters.course), page });
      const words = await nameWords(res.words);
      if (!live) return;
      if (!words.length && page) setPage(0);
      else setData({ ...res, words });
    })().catch((err) => { if (live) fail(err); }).finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [student.id, filters, q, page, version]);

  const words = data?.words ?? [];
  const allTicked = words.length > 0 && words.every((w) => picked.has(w.key));
  return (
    <>
      <div class="st-filters">
        <label class="st-field st-field--wide">Поиск
          <input type="search" value={query} maxLength={100} placeholder="Слово или перевод" onInput={(e) => { setQuery(e.currentTarget.value); setPage(0); }} />
        </label>
        {german && <Choice label="Язык" value={filters.course} options={COURSES} onChange={set('course')} />}
        <Choice label="Начаты" value={filters.days} options={PERIODS} onChange={set('days')} />
        <Choice label="Состояние" value={filters.status} options={STATUSES} onChange={set('status')} />
        {filters.course === 'en' && <Choice label="Откуда" value={filters.source} options={SOURCES} onChange={set('source')} />}
        <Choice label="Порядок" value={filters.sort} options={SORTS} onChange={set('sort')} />
      </div>
      {!data ? <p role="status">Загружаем слова…</p> : (
        <div aria-busy={busy} class="st-block">
          <div class="desk-row">
            <strong role="status">Найдено: {countLabel(data.total, WORD_FORMS)}</strong>
            {words.length > 0 && (
              <button type="button" onClick={() => onPick(words, !allTicked)}>{allTicked ? 'Снять отметки на странице' : 'Отметить всю страницу'}</button>
            )}
          </div>
          <StudentWordList words={words} picked={picked} onToggle={onToggle} empty="Под эти условия не подходит ни одно слово. Измени фильтры или поиск." />
          <StudentPager page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} disabled={busy} />
        </div>
      )}
    </>
  );
}
