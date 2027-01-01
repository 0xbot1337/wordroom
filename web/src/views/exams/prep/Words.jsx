// «/exams/:exam/words»: words of the exam counted in its tasks. They are the cards of the dictionary: «Учить» puts them
// into the queue of the daily lesson, reviews, listening and writing by memory are the ones of the site.
import { useMemo, useState } from 'preact/hooks';
import { ArrowRight, Check, Plus } from 'lucide-preact';
import { Button, Card, Chip, ErrorState, LevelChip, Segmented, Skeleton, TextInput, WordLink } from '../../../components/index.js';
import { getLessonFile } from '../../../lib/data.js';
import { useAsync } from '../../../lib/hooks.js';
import { WORD_FORMS, countLabel } from '../../../lib/labels.js';
import { href } from '../../../lib/router.js';
import { progress, updateItems } from '../../../lib/store.js';
import { toastSuccess } from '../../../lib/toast.js';
import { PrepPage } from './shared.jsx';

const PAGE = 30, PACK = 10;
const TASKS = ['задании', 'заданиях', 'заданиях'];
const keyOf = (r) => `${r.c}:${r.id}`;
/** 'new' | 'queued' | 'learning' | 'known' of the learner's card. */
function stateOf(items, r) {
  const it = items.get(keyOf(r));
  if (!it || it.status === 'new') return it?.queued ? 'queued' : 'new';
  return it.status === 'known' ? 'known' : 'learning';
}
const LABEL = { queued: 'В очереди', learning: 'Учишь', known: 'Знаешь' };

/** New cards join the queue of the daily lesson; what is being learnt or known already is left alone. */
export function learnRows(rows) {
  const items = progress.peek(), at = Date.now(), cards = new Map(rows.flatMap((r) => [r, r.pair].filter((x) => x?.id)).map((r) => [keyOf(r), r]));
  const fresh = [...cards.values()].filter((r) => stateOf(items, r) === 'new');
  if (fresh.length) updateItems(fresh.map((r, i) => [r.c, r.id, { queued: at + i }]));
  return fresh.length;
}

const Name = ({ r }) => (r.c === 'words' ? <WordLink id={r.id} sheet><strong lang="en">{r.en}</strong></WordLink> : <strong lang="en">{r.en}</strong>);

function Row({ r, items }) {
  const state = r.id ? stateOf(items, r) : null;
  return (
    <li>
      <div class="prep-words__head"><span><Name r={r} />{r.pair && <> и <Name r={r.pair} /></>}</span>{r.level && <LevelChip level={r.level} size="s" />}</div>
      {r.ru && <p>{r.ru}{r.pair?.ru ? ` / ${r.pair.ru}` : ''}</p>}
      {r.more && <p class="muted" lang="en">{r.more.join(', ')}</p>}
      <div class="prep-words__head"><span class="muted">В {countLabel(r.n, TASKS)}</span>{state === 'new' ? <Button size="s" variant="ghost" icon={Plus} aria-label={`Учить ${r.en}`} onClick={() => { learnRows([r]); toastSuccess(`«${r.en}» попадёт в ближайшее занятие`); }}>Учить</Button> : state && <Chip size="s" icon={state === 'known' ? Check : undefined} tone={state === 'known' ? 'good' : 'neutral'}>{LABEL[state]}</Chip>}</div>
    </li>
  );
}

function Body({ exam }) {
  const file = useAsync(() => getLessonFile(exam.words), [exam.words]), [id, setId] = useState('words'), [show, setShow] = useState('all'), [q, setQ] = useState(''), [n, setN] = useState(PAGE), items = progress.value;
  const groups = file.data?.groups ?? [], group = groups.find((g) => g.id === id) ?? groups[0];
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (group?.rows ?? []).filter((r) => (show === 'all' || !r.id || stateOf(items, r) === 'new') && (!t || [r.en, r.ru, r.pair?.en, ...(r.more ?? [])].some((x) => x?.toLowerCase().includes(t))));
  }, [group, show, q, items]);
  if (file.error) return <ErrorState error={file.error} onRetry={file.reload} />;
  if (!file.data) return <Skeleton lines={8} />;
  const cards = group.rows.filter((r) => r.id), known = cards.filter((r) => ['known', 'learning'].includes(stateOf(items, r))).length, next = rows.filter((r) => r.id && stateOf(items, r) === 'new').slice(0, PACK);
  const queued = [...items.values()].filter((i) => i.queued && i.status === 'new').length;
  return (
    <div class="prep-stack">
      <div class="prep-pick" role="group" aria-label="Раздел слов">{groups.map((g) => <Chip key={g.id} selected={g === group} onClick={() => { setId(g.id); setN(PAGE); }}>{g.title}</Chip>)}</div>
      <Card class="prep-card" padding="l">
        <h2>{group.title}</h2>
        <p class="muted">{group.text}{cards.length ? ` Уже в карточках: ${known} из ${cards.length}.` : ''}</p>
        <div class="exm-buttons">
          {next.length > 0 && <Button icon={Plus} onClick={() => { const k = learnRows(next); toastSuccess(`В очередь добавлено: ${countLabel(k, WORD_FORMS)}`); }}>Учить следующие {next.length}</Button>}
          <Button variant="secondary" iconRight={ArrowRight} href={href('/learn')}>{queued ? `К занятию, в очереди ${queued}` : 'К занятию'}</Button>
        </div>
      </Card>
      <div class="prep-form__row">
        <label class="field"><span class="field__label">Найти слово</span><TextInput type="search" value={q} onInput={(e) => { setQ(e.currentTarget.value); setN(PAGE); }} /></label>
        {cards.length > 0 && <Segmented label="Какие слова показать" value={show} onChange={setShow} options={[{ value: 'all', label: 'Все' }, { value: 'new', label: 'Только новые' }]} />}
      </div>
      {rows.length ? <ul class="prep-words prep-map">{rows.slice(0, n).map((r) => <Row key={`${r.key ?? r.id ?? r.en}${r.pair?.id ?? ''}`} r={r} items={items} />)}</ul> : <p class="muted">Ничего не нашлось.</p>}
      {rows.length > n && <Button variant="secondary" onClick={() => setN(n + PAGE)}>Показать ещё</Button>}
    </div>
  );
}

export default function Words({ params = {} }) {
  return <PrepPage id={params.exam} page="words" title="Слова экзамена" lead="Посчитано по заданиям в базе. Учатся в тех же карточках, что и остальные слова.">{(exam) => (exam.words ? <Body exam={exam} /> : <p>Список слов ещё готовится.</p>)}</PrepPage>;
}
