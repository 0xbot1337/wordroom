// Every displayed edge is also a readable relation, including links between
// neighbours. The full list does not depend on the size of the drawing area.
import { LevelChip } from '../../components/index.js';
import { SEM_KINDS } from './semantic.js';

function RelationWord({ info, onPick }) {
  const name = (
    <>
      <span class="word" lang="en">{info.en}</span>
      {info.level && <LevelChip level={info.level} lsrc={info.lsrc} fine={info.fine} size="s" />}
      {info.ru && <span class="map-conn__translation" lang="ru">{info.ru}</span>}
    </>
  );
  return info.word
    ? <button class="map-conn__word" type="button" onClick={onPick}>{name}</button>
    : <span class="map-conn__word">{name}</span>;
}

function relationText(edge) {
  if (edge.kind === 'taxonomy') return edge.from === edge.a ? 'Частное' : 'Общее';
  return edge.from === edge.a ? 'Часть' : 'Целое';
}

export function SemanticConnections({ ego, infoOf, go }) {
  const direct = [];
  const further = [];
  for (const edge of ego.edges) (edge.a === ego.center ? direct : further).push(edge);
  const groups = (edges) => SEM_KINDS.map(({ kind, label, hint }) => {
    const items = edges.filter((e) => e.kind === kind);
    if (!items.length) return null;
    const word = (id) => <RelationWord info={infoOf(id)} onPick={() => go(id)} />;
    return (
      <section key={kind} class="map-conn__group" aria-label={label}>
        <h4 class="map-conn__title">
          <span class={`map-conn__swatch sem-swatch--${kind}`} aria-hidden="true" />
          {label}
          <span class="map-conn__count tabular">{items.length}</span>
        </h4>
        <p class="map-conn__hint">{hint}</p>
        <ul class="map-conn__list" role="list">
          {items.map((e) => (
            <li key={`${e.a}|${e.b}|${e.type}`}>
              {e.a !== ego.center && word(e.a)}
              {e.from && <span class="map-conn__direction">{relationText(e)}</span>}
              {e.a !== ego.center && !e.from && <span class="map-conn__direction">и</span>}
              {word(e.b)}
            </li>
          ))}
        </ul>
      </section>
    );
  });
  return (
    <div class="map-conn">
      {groups(direct)}
      {further.length > 0 && <>
        <h3 class="map-panel__subtitle">Связи на втором шаге</h3>
        {groups(further)}
      </>}
    </div>
  );
}
