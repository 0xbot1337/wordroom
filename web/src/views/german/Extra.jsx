// Sections of the German course that the English one has too: own verb lists, mistakes, and honest «В разработке» pages.
import ExamReading from './ExamReading.jsx';
import { useState } from 'preact/hooks';
import { Button } from '../../components/index.js';
import { german } from '../../lib/store.js';
import { Soon, SoonBadge } from '../languages/Soon.jsx';
import { PREPOSITION_VERBS, SEPARABLE_VERBS } from './verbs.js';
import { Entry } from './Session.jsx';

function Rows({ rows }) {
  return (
    <ul class="lang-verbs">
      {rows.map(([head, ru, ex, exRu]) => (
        <li key={head + ex} class="card"><strong lang="de">{head}</strong><span>{ru}</span><span lang="de">{ex}</span><span class="muted">{exRu}</span></li>
      ))}
    </ul>
  );
}

function Prepositions() {
  const [prep, pick] = useState('');
  const kinds = [...new Set(PREPOSITION_VERBS.map((v) => v[1].split(' ')[0]))].sort();
  const rows = PREPOSITION_VERBS.filter((v) => !prep || v[1].startsWith(`${prep} `));
  return (
    <>
      <p>Предлог и падеж учи сразу вместе с глаголом: их нельзя перевести с русского слово в слово.</p>
      <div class="de-row" role="group" aria-label="Предлог"><button aria-pressed={!prep} onClick={() => pick('')}>Все</button>{kinds.map((k) => <button key={k} aria-pressed={prep === k} onClick={() => pick(k)}>{k}</button>)}</div>
      <Rows rows={rows.map(([v, p, ru, ex, exRu]) => [`${v} ${p}`, ru, ex, exRu])} />
    </>
  );
}

/** Words with wrong answers, the weakest first. */
function Mistakes({ words, onPractice }) {
  const map = german.value;
  const weak = words.map((w) => ({ w, r: map.get(w.id) })).filter(({ r }) => r && (r.tries || 0) > (r.right || 0))
    .sort((a, b) => a.r.right / a.r.tries - b.r.right / b.r.tries).slice(0, 40);
  if (!weak.length) return <section><h2>Ошибок пока нет</h2><p>Здесь соберутся слова, в которых будут неверные ответы.</p><a href="#/de/practice">К упражнениям</a></section>;
  return <><div class="row"><Button onClick={onPractice}>Повторить слова</Button></div>{weak.map(({ w }) => <Entry key={w.id} w={w} />)}</>;
}

export const EXTRA = ['coach', 'prepositions', 'verbs', 'images', 'map', 'exams', 'history'];

export function Extra({ tab, words, onPractice }) {
  if (tab === 'exams') return <ExamReading />;
  if (tab === 'coach') return <Mistakes words={words} onPractice={onPractice} />;
  if (tab === 'prepositions') return <Prepositions />;
  if (tab === 'verbs') return <><p>Приставка отделяется и уходит в конец предложения. Вместе с ней меняется и смысл глагола.</p><Rows rows={SEPARABLE_VERBS} /><SoonBadge /></>;
  return <Soon lang="de" section={tab} home="#/de" />;
}
