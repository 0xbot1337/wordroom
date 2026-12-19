// Card of a node on the «Фразовые глаголы» map: a phrasal verb (meaning, example, link to the
// phrasal section) or a particle / base verb with the phrasal verbs that use it.
import { X, BookOpen, GraduationCap, CalendarCheck } from 'lucide-preact';
import { AudioButton, Button, Chip, IconButton, LevelChip, Translation, GlossText } from '../../components/index.js';
import { href } from '../../lib/router.js';
import { countLabel } from '../../lib/labels.js';
import { canLearn } from './WordPanel.jsx';
import { STATUS_GROUPS } from './graph-data.js';
import { PHRASAL_KINDS } from './phrasal-data.js';

const FORMS = ['фразовый глагол', 'фразовых глагола', 'фразовых глаголов'];
const STATUS_TONE = { known: 'good', review: 'accent', learning: 'warn', new: 'neutral', none: 'neutral' };

/** Pure: phrasal verbs attached to a particle / verb node, most connected first (by label). */
export function entriesOfNode(g, i) {
  const out = [];
  for (let p = g.adjStart[i]; p < g.adjStart[i + 1]; p++) {
    const j = g.adjNode[p];
    if (g.kind[j] === PHRASAL_KINDS.entry) out.push({ i: j, en: g.labels[j], ru: g.entryOf.get(j)?.ru ?? '' });
  }
  return out.sort((a, b) => a.en.localeCompare(b.en));
}

export function PhrasalPanel({ g, i, item, statusKey, onSelect, onClose, onLearn, variant = 'aside', titleId, desc = '' }) {
  const kind = g.kind[i];
  const entry = g.entryOf.get(i);
  const name = g.labels[i];
  const statusText = STATUS_GROUPS.find((s) => s.key === statusKey)?.label;
  const cluster = g.cluster[i] >= 0 ? g.clusters[g.cluster[i]] : null;
  const learnable = canLearn(item);
  const related = kind === PHRASAL_KINDS.entry ? [] : entriesOfNode(g, i);
  // the particle and the verb of an entry are its neighbours
  const parts = entry ? [...Array(g.adjStart[i + 1] - g.adjStart[i])].map((_, k) => g.adjNode[g.adjStart[i] + k]).filter((j) => g.kind[j] !== PHRASAL_KINDS.entry) : [];
  const groupId = entry?.groups?.find((x) => String(x).startsWith('p:')) ?? (kind === PHRASAL_KINDS.particle ? g.ids[i] : kind === PHRASAL_KINDS.verb ? g.ids[i] : null);

  const body = (
    <>
      <div class="map-panel__word">
        <div class="map-panel__head">
          {variant === 'aside'
            ? <h2 id={titleId} tabIndex={-1} class="map-panel__headword word" lang="en">{name}</h2>
            : <p id={titleId} tabIndex={-1} class="map-panel__headword word" lang="en">{name}</p>}
          {entry ? <AudioButton id={entry.id} text={entry.en} variant="soft" /> : null}
          {variant === 'aside' && <IconButton icon={X} label="Закрыть карточку" class="map-panel__close" onClick={onClose} />}
        </div>
        <div class="map-panel__chips">
          {entry?.level ? <LevelChip level={entry.level} fine={entry.fine} size="s" /> : null}
          {entry && statusText ? <Chip size="s" tone={STATUS_TONE[statusKey] ?? 'neutral'}>{statusText}</Chip> : null}
          {kind === PHRASAL_KINDS.particle ? <Chip size="s">частица</Chip> : null}
          {kind === PHRASAL_KINDS.verb ? <Chip size="s">основной глагол</Chip> : null}
          {entry && cluster ? <Chip size="s">{cluster}</Chip> : null}
        </div>
        {entry ? (
          <>
            <Translation block text={entry.ru} class="map-panel__ru" />
            {entry.example ? (
              <figure class="map-panel__example">
                <blockquote lang="en"><GlossText text={entry.example} /></blockquote>
                <Translation block text={entry.exampleRu} />
              </figure>
            ) : null}
          </>
        ) : null}
        {!entry && desc ? <p class="map-panel__ru">{desc}</p> : null}
        <div class="map-panel__actions">
          {groupId ? <Button variant="secondary" icon={BookOpen} href={href(`/phrasal/${encodeURIComponent(groupId)}`)}>В разделе «Фразовые глаголы»</Button> : null}
          {entry && (learnable
            ? <Button icon={GraduationCap} onClick={onLearn}>Учить</Button>
            : <span class="map-panel__scheduled"><CalendarCheck aria-hidden="true" />В повторении</span>)}
        </div>
      </div>
      {parts.length > 0 && (
        <div class="map-panel__links">
          <h3 class="map-panel__subtitle">Из чего состоит</h3>
          <ul class="map-conn__list" role="list">
            {parts.map((j) => (
              <li key={j}><button type="button" class="map-conn__word word" lang="en" onClick={() => onSelect(j)}>{g.labels[j]}</button></li>
            ))}
          </ul>
        </div>
      )}
      {related.length > 0 && (
        <div class="map-panel__links">
          <h3 class="map-panel__subtitle">{countLabel(related.length, FORMS)}</h3>
          <ul class="map-conn__list" role="list">
            {related.map((r) => (
              <li key={r.i}><button type="button" class="map-conn__word word" lang="en" onClick={() => onSelect(r.i)}>
                {r.en}{r.ru && <span class="map-conn__translation" lang="ru">{r.ru}</span>}
              </button></li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
  if (variant === 'sheet') return <div class="map-panel map-panel--sheet">{body}</div>;
  return (
    <aside class="map-panel map-panel--aside" aria-labelledby={titleId}
      onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.stopPropagation(); onClose(); } }}>
      {body}
    </aside>
  );
}
