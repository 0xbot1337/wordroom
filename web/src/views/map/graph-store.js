// Loads graph.json once (lib/data.js caches the file) and keeps the parsed graph in memory, so
// returning to the map or opening another word's local graph is instant.
import { getGraph, getPhrasal } from '../../lib/data.js';
import { parseGraph } from './graph-data.js';
import { buildPhrasalGraph } from './phrasal-data.js';

let parsed = null;
let pending = null;

/** Parsed graph (see parseGraph), loaded on first call. */
export function loadParsedGraph() {
  if (parsed) return Promise.resolve(parsed);
  if (!pending) {
    pending = getGraph()
      .then((raw) => {
        parsed = parseGraph(raw);
        return parsed;
      })
      .finally(() => { pending = null; });
  }
  return pending;
}

/** Already-parsed graph or null (no loading). */
export const cachedGraph = () => parsed;

/** Test helper. */
export function __resetGraphStore(value = null) {
  parsed = value;
  pending = null;
}

// ---- phrasal verbs map (phrasal.json → graph with computed layout), cached the same way
let phrasal = null;
let phrasalPending = null;

/** Phrasal map graph (see buildPhrasalGraph) or null when phrasal.json has no entries. */
export function loadPhrasalGraph() {
  if (phrasal) return Promise.resolve(phrasal);
  if (!phrasalPending) {
    phrasalPending = getPhrasal()
      .then((raw) => {
        phrasal = { g: buildPhrasalGraph(raw), groups: raw?.groups ?? {} };
        return phrasal;
      })
      .finally(() => { phrasalPending = null; });
  }
  return phrasalPending;
}
