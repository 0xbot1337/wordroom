// Pure logic of the v3 map: semantic ego network, phrasal graph, tabs, breadcrumb, hover card placement.
import { describe, it, expect } from 'vitest';
import { relEdgesOf, fallbackEdges, buildEgo, layoutEgo, kindsIn, kindOfType } from './semantic.js';
import { buildPhrasalGraph, searchPhrasal, PHRASAL_KINDS } from './phrasal-data.js';
import { tabFromQuery, MAP_TABS } from './Map.jsx';
import { pushTrail } from './SemanticMap.jsx';
import { nodeSlots, visibleEgo, placeNodes } from './node-layout.js';
import { placeCard } from './HoverCard.jsx';

const rel = {
  types: ['hyper', 'hypo', 'part', 'whole', 'assoc', 'syn', 'ant', 'colloc', 'family'],
  adj: {
    'A1:door': [[0, 'A2:entrance', 0.9], [2, 'A2:handle', 0.8], [4, 'A1:key', 0.7], [5, 'A2:gate', 0.6], [99, 'x', 1]],
    'A2:handle': [[3, 'A1:door', 0.8], [4, 'A1:key', 0.4]],
    'A1:key': [[4, 'A1:door', 0.7]],
  },
};
const edgesOf = (id) => relEdgesOf(rel, id);

describe('semantic map', () => {
  it('reads rel.json edges and skips unknown types', () => {
    const e = edgesOf('A1:door');
    expect(e).toHaveLength(4);
    expect(e[0]).toEqual({ to: 'A2:entrance', type: 'hyper', w: 0.9 });
    expect(relEdgesOf(null, 'x')).toEqual([]);
    expect(relEdgesOf(rel, 'nope')).toEqual([]);
  });

  it('groups relation types into legend kinds', () => {
    expect(kindOfType('hyper')).toBe('taxonomy');
    expect(kindOfType('hypo')).toBe('taxonomy');
    expect(kindOfType('whole')).toBe('part');
    expect(kindOfType('weird')).toBe('assoc');
  });

  it('builds a one-step ego network with directions', () => {
    const ego = buildEgo('A1:door', edgesOf, { depth: 1 });
    expect(ego.nodes.find((n) => n.ring === 0).id).toBe('A1:door');
    expect(ego.nodes.filter((n) => n.ring === 1)).toHaveLength(4);
    const part = ego.edges.find((e) => e.kind === 'part');
    expect(part.from).toBe('A1:door'); // the whole points at its part
    const hyper = ego.edges.find((e) => e.type === 'hyper');
    expect(hyper.from).toBe('A2:entrance'); // the general word points at the specific one
    expect(ego.edges.find((e) => e.kind === 'syn').from).toBeNull();
  });

  it('filters by kind and expands to a second ring', () => {
    const only = buildEgo('A1:door', edgesOf, { kinds: new Set(['part']) });
    expect(only.nodes.map((n) => n.id).sort()).toEqual(['A1:door', 'A2:handle']);
    const deep = buildEgo('A1:door', edgesOf, { depth: 2 });
    expect(deep.edges.some((e) => e.a === 'A2:handle' && e.b === 'A1:key' || e.a === 'A1:key' && e.b === 'A2:handle')).toBe(true);
    expect(kindsIn(deep).map((k) => k.kind)).toContain('assoc');
  });

  it('lays the ego out deterministically with the centre at the origin', () => {
    const ego = buildEgo('A1:door', edgesOf, { depth: 2 });
    const a = layoutEgo(ego);
    const b = layoutEgo(ego);
    expect(a.get('A1:door')).toEqual({ x: 0, y: 0 });
    for (const n of ego.nodes) {
      expect(Number.isFinite(a.get(n.id).x)).toBe(true);
      expect(a.get(n.id)).toEqual(b.get(n.id));
    }
  });

  it('falls back to details when there is no rel.json', () => {
    const e = fallbackEdges(null, 'A1:door', {
      details: { synonyms: ['gate'], antonyms: [], family: [], collocations: ['open the door'] },
      lemmaToId: (l) => (l === 'gate' ? 'A2:gate' : null),
    });
    expect(e.find((x) => x.type === 'syn').to).toBe('A2:gate');
    expect(e.find((x) => x.type === 'colloc').phrase).toBe('open the door');
  });
});

describe('responsive semantic layout', () => {
  const edges = (id) => {
    if (id === 'root') return Array.from({ length: 24 }, (_, i) => ({ type: 'syn', to: `a${i}`, w: 1 - i / 50 }));
    return id.startsWith('a') ? [{ type: 'ant', to: `b${id.slice(1)}`, w: 0.9 }] : [];
  };
  const full = buildEgo('root', edges, { depth: 2 });

  // Representative drawing areas after subtracting gutters, navigation, card and border.
  it.each([
    [360, 326, 382],
    [768, 642, 710],
    [1366, 678, 454],
    [1920, 1206, 766],
  ])('at %i px, dots and their labels fit and every second step retains its parent', (_, w, h) => {
    for (const bilingual of [false, true]) {
      const box = nodeSlots({ w, h }, bilingual);
      const small = visibleEgo(full, box.slots.length);
      expect(small.nodes.length).toBeLessThanOrEqual(box.slots.length + 1);
      expect(small.nodes.some((n) => n.ring === 2)).toBe(true);
      if (w === 326) expect(small.nodes.length - 1).toBe(4);
      const preferred = layoutEgo(small);
      const pos = placeNodes(small.nodes, box, (n) => preferred.get(n.id));
      expect(pos.get('root')).toEqual({ x: w / 2, y: h / 2 });
      expect(small.edges.every((e) => pos.has(e.a) && pos.has(e.b))).toBe(true);
      const bounds = [];
      for (const n of small.nodes) {
        if (n.ring === 2) expect(pos.has(n.via)).toBe(true);
        const { x, y } = pos.get(n.id);
        const r = [24, 17, 12][n.ring];
        const left = x - box.width / 2;
        const right = x + box.width / 2;
        const top = y - (n.ring ? 22 : 30);
        const bottom = y + r + 4 + (bilingual && n.ring < 2 ? 48 : 24);
        expect(left >= 0 && right <= w && top >= 0 && bottom <= h).toBe(true);
        expect(bounds.every((b) => b.right <= left || right <= b.left || b.bottom <= top || bottom <= b.top)).toBe(true);
        bounds.push({ left, right, top, bottom });
      }
    }
    expect(full.nodes).toHaveLength(49);
  });

  it('keeps multiple relation types and merges equivalent reverse directions', () => {
    const ego = buildEgo('door', (id) => ({
      door: [{ type: 'assoc', to: 'key', w: 1 }, { type: 'colloc', to: 'key', w: 0.7 }, { type: 'part', to: 'handle', w: 0.6 }],
      key: [{ type: 'part', to: 'handle', w: 0.8 }],
      handle: [{ type: 'whole', to: 'key', w: 0.8 }],
    }[id] ?? []), { depth: 2 });
    expect(ego.edges.filter((e) => e.a === 'door' && e.b === 'key').map((e) => e.kind)).toEqual(['assoc', 'colloc']);
    expect(ego.edges.filter((e) => e.from === 'key')).toHaveLength(1);
  });
});

describe('phrasal map', () => {
  const data = {
    groups: { particles: { 'p:up': ['up'], 'p:out': ['out'] }, verbs: { 'v:give': ['give'], 'v:take': ['take'] } },
    entries: [
      { id: 'pv-give-up', en: 'give up', ru: 'сдаваться', level: 'B1', groups: ['p:up', 'v:give'] },
      { id: 'pv-take-out', en: 'take out', ru: 'вынимать', level: 'A2', groups: ['p:out', 'v:take'] },
      { id: 'pv-lone', en: 'lone thing', ru: 'одиночка', level: 'B2', groups: [] },
    ],
  };

  it('returns null without entries', () => {
    expect(buildPhrasalGraph({ entries: [] })).toBeNull();
    expect(buildPhrasalGraph(null)).toBeNull();
  });

  it('builds particles, verbs and entries with finite positions', () => {
    const g = buildPhrasalGraph(data);
    expect(g.n).toBe(2 + 2 + 3);
    expect(g.kind.filter((k) => k === PHRASAL_KINDS.entry)).toHaveLength(3);
    for (let i = 0; i < g.n; i++) expect(Number.isFinite(g.x[i]) && Number.isFinite(g.y[i])).toBe(true);
    expect(g.m).toBe(4); // two links per entry that has a particle and a verb
  });

  it('searches by English phrase and by Russian', () => {
    const g = buildPhrasalGraph(data);
    expect(searchPhrasal(g, 'give')[0].id).toBe('pv-give-up');
    expect(searchPhrasal(g, 'вынимать')).toHaveLength(1);
    expect(searchPhrasal(g, '')).toEqual([]);
  });
});

describe('shell and helpers', () => {
  it('maps ?mode= to a tab', () => {
    expect(tabFromQuery('semantic')).toBe('semantic');
    expect(tabFromQuery('phrasal')).toBe('phrasal');
    expect(tabFromQuery(undefined)).toBe('words');
    expect(tabFromQuery('junk')).toBe('words');
    expect(MAP_TABS.map((t) => t.label)).toEqual(['Все слова', 'Смысловая карта', 'Фразовые глаголы']);
  });

  it('keeps a breadcrumb without duplicates and cuts the forward part', () => {
    let s = { trail: ['a'], at: 0 };
    s = pushTrail(s.trail, s.at, 'b');
    s = pushTrail(s.trail, s.at, 'c');
    expect(s).toEqual({ trail: ['a', 'b', 'c'], at: 2 });
    expect(pushTrail(s.trail, s.at, 'c').trail).toBe(s.trail);
    const back = pushTrail(s.trail, 0, 'z');
    expect(back).toEqual({ trail: ['a', 'z'], at: 1 });
  });

  it('places the hover card inside the stage', () => {
    const stage = { w: 400, h: 300 };
    const size = { w: 200, h: 60 };
    expect(placeCard({ x: 50, y: 150, r: 4 }, size, stage).x).toBeGreaterThan(50);
    expect(placeCard({ x: 380, y: 150, r: 4 }, size, stage).x).toBeLessThan(380);
    const p = placeCard({ x: 10, y: 2, r: 4 }, size, stage);
    expect(p.y).toBeGreaterThanOrEqual(8);
  });
});
