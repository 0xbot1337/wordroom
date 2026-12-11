// «Смысловые связи» block of the word page (spec/v3-plan.md F2): the strongest typed relations of a
// word from rel.json (hypernyms, hyponyms, parts, associations, …) as links, and a link to the
// semantic map. Hidden when rel.json is not built yet or the word has no edges.
import { Network } from 'lucide-preact';
import { getRelations, getSearch } from '../lib/data.js';
import { useAsync } from '../lib/hooks.js';
import { buildPath, href } from '../lib/router.js';

/** Display order and Russian labels of relation types (rel.json `types`). */
export const REL_GROUPS = [
  ['hyper', 'Общее понятие'],
  ['hypo', 'Виды'],
  ['part', 'Части'],
  ['whole', 'Целое'],
  ['assoc', 'Ассоциации'],
  ['syn', 'Синонимы'],
  ['ant', 'Антонимы'],
  ['family', 'Однокоренные'],
];

/**
 * Pure: groups the edges of word `id` from rel.json.
 * rel = { types: [...], adj: { id: [[typeIndex, targetId, weight], …] } };
 * labelOf(id) → headword or null (targets that are not headwords are dropped).
 * Returns [{ type, label, items: [{ id, en, w }] }] in REL_GROUPS order, strongest first, ≤ max per group.
 */
export function groupRelations(rel, id, labelOf, max = 8) {
  const edges = rel?.adj?.[id];
  if (!edges?.length) return [];
  const byType = new Map();
  for (const [ti, target, w] of edges) {
    const type = rel.types?.[ti];
    const en = labelOf(target);
    if (!type || !en || target === id) continue;
    if (!byType.has(type)) byType.set(type, new Map());
    const m = byType.get(type);
    if (!m.has(target) || m.get(target).w < w) m.set(target, { id: target, en, w: Number(w) || 0 });
  }
  const out = [];
  for (const [type, label] of REL_GROUPS) {
    const m = byType.get(type);
    if (!m?.size) continue;
    out.push({ type, label, items: [...m.values()].sort((a, b) => b.w - a.w).slice(0, max) });
  }
  return out;
}

export function SemanticLinks({ id, level = 2, onOpenWord }) {
  const { data } = useAsync(async () => {
    const rel = await getRelations().catch(() => null);
    if (!rel?.adj?.[id]) return [];
    const search = await getSearch();
    return groupRelations(rel, id, (t) => search.byId.get(t)?.[search.col.en] ?? null);
  }, [id]);
  if (!data?.length) return null;
  const H = level === 1 ? 'h2' : 'h3';
  const mapHref = href(buildPath('/map/:id', { id }, { mode: 'semantic' }));
  return (
    <section class="wd-sec" aria-labelledby="wd-rel-title">
      <H id="wd-rel-title" class="wd-sec__title">Смысловые связи</H>
      <dl class="wd-dl">
        {data.map((g) => (
          <div key={g.type}>
            <dt>{g.label}</dt>
            <dd class="wd-chips">
              {g.items.map((it) => (
                <a
                  key={it.id}
                  class="wd-chip wd-chip--link"
                  lang="en"
                  href={href(`/word/${encodeURIComponent(it.id)}`)}
                  onClick={onOpenWord ? (e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
                    e.preventDefault();
                    onOpenWord(it.id);
                  } : undefined}
                >
                  {it.en}
                </a>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <p class="wd-rel-map">
        <a class="wd-inline-link" href={mapHref}>
          <Network aria-hidden="true" /> Открыть на смысловой карте
        </a>
      </p>
    </section>
  );
}
