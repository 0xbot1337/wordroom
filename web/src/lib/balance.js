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
