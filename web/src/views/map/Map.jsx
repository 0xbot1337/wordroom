// Word map ("/map", "/map/:id", "/map?w=<id>", "/map?mode=semantic|phrasal"): three modes behind tabs.
//   «Все слова»         — every word as a star (graph.json, precomputed layout, sigma / WebGL 2)
//   «Смысловая карта»   — the semantic neighbourhood of one word (rel.json ego network, SVG)
//   «Фразовые глаголы»  — verbs ↔ particles (phrasal.json, layout computed here, sigma)
// Existing deep links keep working: /map, /map/:id and /map?w=<id> open «Все слова» (the semantic
// tab needs ?mode=semantic). Prefs per mode live in the mode views; this shell only picks the tab.

import { Tabs } from '../../components/index.js';
import { navigate, buildPath } from '../../lib/router.js';
import GraphMap from './GraphMap.jsx';
import SemanticMap from './SemanticMap.jsx';
import './map.css';

export const MAP_TABS = [
  { id: 'words', label: 'Все слова' },
  { id: 'semantic', label: 'Смысловая карта' },
  { id: 'phrasal', label: 'Фразовые глаголы' },
];

/** Pure: the tab for a ?mode= value (unknown or missing → «Все слова»). */
export const tabFromQuery = (mode) => (MAP_TABS.some((t) => t.id === mode) ? mode : 'words');

export default function WordMap({ params = {}, query = {} }) {
  // The URL is the source of truth, so links («Смысловая карта» in the word card), back/forward and deep links all work.
  const tab = tabFromQuery(query.mode);
  const seed = params.id || query.w || null;
  // «w» is the selected word of one mode: only the word map and the semantic map share it.
  const setTab = (id) => {
    if (id === tab) return;
    navigate(buildPath('/map', {}, { mode: id === 'words' ? null : id, w: id === 'phrasal' || tab === 'phrasal' ? null : seed }), { replace: true });
  };
  const common = { params: seed ? { id: seed } : {}, query: {} };

  return (
    <div class="page map-page">
      <header class="map-head">
        <div class="map-head__text">
          <h1>Карта слов</h1>
        </div>
        <Tabs id="map" label="Режим карты" tabs={MAP_TABS} value={tab} onChange={setTab} class="map-tabs" />
      </header>
      <div role="tabpanel" id={`map-panel-${tab}`} aria-labelledby={`map-tab-${tab}`} class="map-body">
        {tab === 'words' && <GraphMap key="words" kind="words" {...common} />}
        {tab === 'phrasal' && <GraphMap key="phrasal" kind="phrasal" {...common} />}
        {tab === 'semantic' && <SemanticMap key={`semantic-${seed ?? ""}`} {...common} />}
      </div>
    </div>
  );
}
