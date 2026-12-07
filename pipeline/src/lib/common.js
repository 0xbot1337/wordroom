// Shared helpers for the legacy-only and the full build.
export function legacyExtras(L) {
  return {
    phrasal: {
      groups: L.phrasal.groups, entries: L.phrasal.entries,
      notes: { grammar: L.notes.grammar, senses: L.notes.senses, usage: L.notes.usage },
      lexicon: Object.fromEntries(Object.entries(L.lexicon).filter(([k]) => k.startsWith('pv-'))),
    },
    images: L.images,
    audio: L.audio,
  };
}

// rank = position by frequency among all entries (1 = most frequent), null when unknown
export function assignRanks(entries) {
  const sorted = entries.filter((e) => e.zipf > 0).sort((a, b) => b.zipf - a.zipf || a.order - b.order);
  sorted.forEach((e, i) => { e.rank = i + 1; });
  for (const e of entries) if (!(e.zipf > 0)) e.rank = null;
}
