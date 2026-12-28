// «Упражнения» (/practice): pick an exercise, a word set and a size, then start a run
// (/practice/:mode?…). Port of the old setup panels of Карточки / Тесты / Spelling / Предложения
// (spec/legacy-app.md §7.2, §7.3) in one compact panel; the last choices are remembered.
import { useMemo, useState } from 'preact/hooks';
import { Flame, Headphones, Play } from 'lucide-preact';
import { Button, Card, ErrorState, Field, Select, Segmented, Toggle } from '../../components/index.js';
import { progress, reviews, settings } from '../../lib/store.js';
import { navigate, href } from '../../lib/router.js';
import { useAsync } from '../../lib/hooks.js';
import { countLabel, formatNumber, LEVEL_NAMES, WORD_FORMS } from '../../lib/labels.js';
import {
  PRACTICE_MODES, MODE_INFO, COLLECTION_OPTIONS, LIST_OPTIONS, POOL_OPTIONS, COUNTS, DIRECTION_OPTIONS,
  QUIZ_TYPES, SCOPE_LABEL, normalizeOptions, scopeOptions, scopeData, loadPool, filterItems, tagOptions,
  mistakeStats, listKeys, toQuery, queryString, usesDirection, emptyText,
} from './deck.js';
import { readPrefs, resolveOptions, savedMode, savePrefs } from './prefs.js';
import './practice.css';
import { Options, simple } from '../../say/Options.jsx';

const MODE_OPTIONS = PRACTICE_MODES.map((m) => ({ value: m, label: MODE_INFO[m].label }));
const COUNT_OPTIONS = COUNTS.map((n) => ({ value: n, label: String(n) }));
const QUERY_KEYS = ['c', 'scope', 'list', 'tag', 'pool', 'n', 'dir', 'type', 'order'];

/** Query values that prefill the panel (links from other sections, old #study/… redirects). */
function prefill(query = {}) {
  const out = {};
  for (const k of QUERY_KEYS) if (query[k] != null && query[k] !== '') out[k] = query[k];
  return out;
}

const UNIT = {
  cards: ['карточка', 'карточки', 'карточек'],
  quiz: ['вопрос', 'вопроса', 'вопросов'],
  spelling: ['задание', 'задания', 'заданий'],
  sentences: ['предложение', 'предложения', 'предложений'],
  mix: ['задание', 'задания', 'заданий'],
};

export default function Practice({ query = {} }) {
  const [mode, setMode] = useState(() => (PRACTICE_MODES.includes(query.mode) ? query.mode : savedMode()));
  const [o, setO] = useState(() => resolveOptions(prefill(query)));
  const level = settings.value.level;
  const progressMap = progress.value;
  const log = reviews.value;
  const stats = useMemo(() => mistakeStats(log, progressMap), [log, progressMap]);

  const set = (patch) => {
    setO((prev) => {
      if (patch.c && patch.c !== prev.c) {
        // another collection: its own remembered scope, any tag
        const scope = readPrefs().scopes?.[patch.c] ?? null;
        return normalizeOptions({ ...prev, ...patch, scope, tag: '' }, {}, { level });
      }
      return normalizeOptions({ ...prev, ...patch }, {}, { level });
    });
  };

  const groups = useAsync(() => scopeData(o.c), [o.c]);
  const pool = useAsync(() => loadPool(o, { progress: progressMap, stats }), [o.c, o.scope, o.list]);
  const items = pool.data?.items ?? null;

  const available = useMemo(
    () => (items ? filterItems(items, mode, o, { progress: progressMap, stats }).length : null),
    [items, mode, o, progressMap, stats],
  );
  const tags = useMemo(() => (items && o.c !== 'images' ? tagOptions(items, progressMap) : []), [items, o.c, progressMap]);
  const difficult = useMemo(() => listKeys('difficult', 'all', progressMap, stats).length, [progressMap, stats]);

  const start = () => {
    savePrefs(mode, o);
    navigate(`/practice/${mode}?${queryString(toQuery(mode, o))}`);
  };
  const startDifficult = () => {
    const q = toQuery(mode, { ...o, c: 'all', scope: 'all', list: 'difficult', tag: '', pool: 'all', order: 'order' });
    navigate(`/practice/${mode}?${queryString(q)}`);
  };

  const scopeOpts = scopeOptions(o.c, { ...(groups.data || {}), levelNames: LEVEL_NAMES });
  const info = MODE_INFO[mode];
  const ready = available != null && !pool.loading;
  const count = ready ? Math.min(o.n, available) : 0;
  const filters = <>
    <Field label="Список">
      <Select value={o.list} onChange={(list) => set({ list })} options={LIST_OPTIONS} />
    </Field>
    <Field label="Слова">
      <Select value={o.pool} onChange={(pool) => set({ pool })} options={POOL_OPTIONS} />
    </Field>
    {(tags.length > 0 || (simple && !!o.tag)) && (
      <Field label="Тема или тег">
        <Select value={o.tag} onChange={(tag) => set({ tag })} options={[{ value: '', label: 'Любые' }, ...tags.map((t) => ({ value: t, label: t }))]} />
      </Field>
    )}
  </>;

  return (
    <div class="page practice">
      <header class="page-head">
        <div class="page-head__text">
          <h1>{simple?'Практика':'Упражнения'}</h1>
          {!simple && <p class="page-head__lead">Выбери упражнение и набор слов. Настройки запомнятся до следующего раза.</p>}
        </div>
      </header>

      <section class="practice__panel card card--pad-m" aria-labelledby="practice-setup-title">
        <h2 id="practice-setup-title" class="visually-hidden">Настройка упражнения</h2>
        <div class="practice__mode">
          {simple && <div class="sd-mode-picker">
            <Field label="Упражнение"><Select value={mode} options={MODE_OPTIONS} onChange={setMode} /></Field>
          </div>}
          <Segmented block label="Упражнение" options={MODE_OPTIONS} value={mode} onChange={setMode} class="practice__modes" />
          <p class="practice__lead">{info.lead}</p>
        </div>

        <div class="practice__grid">
          <Field label="Что тренировать">
            <Select value={o.c} onChange={(c) => set({ c })} options={COLLECTION_OPTIONS} />
          </Field>
          {(o.c !== 'all' || o.list === 'all') && (
          <Field label={SCOPE_LABEL[o.c]} hint={(o.c === 'words' || o.c === 'all') && o.scope === 'all' ? 'Загрузим все уровни, около 5 МБ.' : undefined}>
            <Select value={o.scope} onChange={(scope) => set({ scope })}>
              {scopeOpts.map((opt) =>
                opt.options ? (
                  <optgroup key={opt.label} label={opt.label}>
                    {opt.options.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
                  </optgroup>
                ) : (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ),
              )}
            </Select>
          </Field>
          )}
          {!simple && filters}
        </div>

        {simple && <LabeledSegmented id="practice-size" label="Сколько заданий" options={COUNT_OPTIONS} value={o.n} onChange={(n) => set({ n })} />}
        <Options title="Ещё настройки" expanded={o.list!=='all'||o.pool!=='all'||!!o.tag||ready&&!available}>
        <div class="practice__grid practice__grid--controls">
          {simple && filters}
          {!simple && <LabeledSegmented id="practice-count" label="Сколько" options={COUNT_OPTIONS} value={o.n} onChange={(n) => set({ n })} />}
          {mode === 'quiz' && (
            <LabeledSegmented id="practice-type" label="Вид теста" options={QUIZ_TYPES} value={o.type} onChange={(type) => set({ type })} />
          )}
          {usesDirection(mode, o) && (
            <LabeledSegmented id="practice-dir" label="Направление" options={DIRECTION_OPTIONS} value={o.dir} onChange={(dir) => set({ dir })} />
          )}
          <div class="practice__toggle">
            <Toggle
              checked={o.order === 'shuffle'}
              onChange={(on) => set({ order: on ? 'shuffle' : 'order' })}
              label="Перемешать"
              hint={o.list === 'difficult' ? 'Без перемешивания сначала идут слова с наибольшим числом ошибок.' : 'Без перемешивания слова идут в порядке словаря.'}
            />
          </div>
        </div>

        </Options>
        <div class="practice__footer">
          <p class="practice__avail" role="status" aria-live="polite">
            {pool.error ? '' : !ready ? 'Считаем слова…' : available === 0 ? emptyText(o) : `${capital(countLabel(count, UNIT[mode]))} из ${formatNumber(available)} доступных.`}
          </p>
          <Button variant="primary" size="l" icon={Play} onClick={start} disabled={!ready || !available}>
            Начать
          </Button>
        </div>
        {pool.error && <ErrorState error={pool.error} onRetry={pool.reload} class="practice__error" />}
      </section>

      <Options title="Трудные слова и аудирование">
      <section class="section" aria-labelledby="practice-quick-title">
        <h2 id="practice-quick-title" class="section__title">Быстрый старт</h2>
        <div class="grid-cards">
          <Card class="practice__quick">
            <div class="practice__quick-head">
              <Flame class="practice__quick-icon" aria-hidden="true" />
              <h3 class="practice__quick-title">Трудные слова</h3>
            </div>
            <p class="muted">
              {difficult > 0
                ? `${capital(countLabel(difficult, WORD_FORMS))} с ошибками или пометкой «Трудное». Начнём с самых трудных, упражнение: ${info.label.toLowerCase()}.`
                : 'Сюда попадут слова, в которых ты ошибся, и слова с пометкой «Трудное».'}
            </p>
            <Button variant="secondary" onClick={startDifficult} disabled={difficult === 0}>Разобрать трудные</Button>
          </Card>
          <Card class="practice__quick">
            <div class="practice__quick-head">
              <Headphones class="practice__quick-icon" aria-hidden="true" />
              <h3 class="practice__quick-title">Аудирование</h3>
            </div>
            <p class="muted">Узнавай слова и предложения на слух и пиши диктант.</p>
            <Button variant="secondary" href={href('/listening')}>Открыть аудирование</Button>
          </Card>
        </div>
      </section>
      </Options>
    </div>
  );
}

/** Segmented control with a visible label (DESIGN.md §9: forms have visible labels). */
function LabeledSegmented({ id, label, options, value, onChange }) {
  return (
    <div class="field practice__seg">
      <span class="field__label" id={id}>{label}</span>
      <Segmented block aria-labelledby={id} options={options} value={value} onChange={onChange} />
    </div>
  );
}

const capital = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
