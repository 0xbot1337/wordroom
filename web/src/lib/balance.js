// A preference changes exercise selection only, never ratings or FSRS due dates.
export function evidence(rows) {
  const groups = { choice: new Map(), type: new Map(), sentence: new Map(), listen: new Map() };
  for (const row of rows) {
    const group = Object.hasOwn(groups, row.mode) && groups[row.mode];
    if (!group || !row.k || !(row.r >= 1 && row.r <= 4)) continue;
    if (!group.has(row.k) || group.get(row.k).t <= row.t) group.set(row.k, row);
  }
  return Object.fromEntries(Object.entries(groups).map(([key, group]) => [key, {
    n: group.size, ok: [...group.values()].filter(r => r.r >= 3).length,
  }]));
}

// Prioritise words recognised but not yet recalled. Use the latest attempt per modality.
export function vocabularyProfile(rows) {
  const latest = new Map();
  for (const {k, mode, r, t} of rows) {
    if (!k || !['choice','type','sentence'].includes(mode) || !(r>=1 && r<=4) || !Number.isFinite(t)) continue;
    const entry = latest.get(k) ?? {};
    const kind = mode==='choice' ? 'choice' : 'active';
    if (!entry[kind] || entry[kind].t<=t) entry[kind]={t, ok:r>=3};
    latest.set(k,entry);
  }
  const recall = new Set(), recognition = new Set(), bridge = new Set();
  for (const [k,v] of latest) {
    if (v.active?.ok) recall.add(k);
    if (v.choice?.ok) {
      recognition.add(k);
      if (!v.active?.ok) bridge.add(k);
    }
  }
  return {recall, recognition, bridge};
}

export function balanceFor(settings, rows) {
  if (Number.isFinite(settings.activeShare)) return Math.max(0, Math.min(100, settings.activeShare));
  const recent = rows.slice(-100).filter(x => x.mode === 'choice' || x.mode === 'type' || x.mode === 'sentence');
  if (recent.length < 8) return undefined; // cold start: use card stability
  const recognition = recent.filter(x => x.mode === 'choice');
  const recall = recent.filter(x => x.mode !== 'choice');
  const rate = list => (list.filter(x => x.r >= 3).length + 2) / (list.length + 4);
  if (recognition.length >= 5 && rate(recognition) < 0.6) return 30;
  if (recall.length >= 5 && rate(recall) < 0.45) return 40;
  return rate(recognition) > 0.78 || rate(recall) > 0.75 ? 75 : 55;
}
