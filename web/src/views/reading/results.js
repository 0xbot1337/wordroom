// Results of the reading library: theory.reading = { [text id]: [right, questions, at ms] }, the last attempt.
const LIMIT = 400;
const isResult = (v) => Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(n) && n >= 0) && v[0] <= v[1];
const entries = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.entries(x) : []).filter(([, v]) => isResult(v));

/** Joins two devices: the later attempt stays. */
export function mergeReading(local, remote) {
  const out = new Map();
  for (const [id, v] of [...entries(local), ...entries(remote)]) if (!(out.get(id)?.[2] > v[2])) out.set(id, v);
  return Object.fromEntries([...out].sort((a, b) => b[1][2] - a[1][2]).slice(0, LIMIT));
}
export const resultOf = (theory, id) => (isResult(theory?.reading?.[id]) ? theory.reading[id] : null);
export const withResult = (theory, id, right, total, at = Date.now()) => ({ reading: mergeReading(theory?.reading, { [id]: [right, total, at] }) });
