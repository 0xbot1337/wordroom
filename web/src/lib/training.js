import { dayKey, daysBetween } from './date.js';
import { lemmaCandidates } from './glossary.js';

export function learningPlan(log, progress, now = Date.now()) {
  const groups = new Map(), today = dayKey(now);
  for (const event of log) {
    if (!event.k || !(event.r >= 1 && event.r <= 4) || !Number.isFinite(event.t) || event.t > now) continue;
    if (!groups.has(event.k)) groups.set(event.k, []);
    groups.get(event.k).push(event);
  }
  const memory = [7,30,90].map(days => ({ days, ok: 0, tested: 0, due: [] }));
  const misses = [], recent = [];
  for (const [k, rows] of groups) {
    rows.sort((a,b)=>a.t-b.t);
    const last = rows.at(-1), item = progress.get(k);
    if (item?.status === 'paused' || (k.startsWith('custom:') && !item?.en)) continue;
    const failure = rows.findLastIndex(e=>e.r===1);
    const recovered = failure >= 0 && rows.some((e,i)=>i>failure+1 && e.r>=3 && rows[i-1].r>=3);
    if (failure >= 0 && !recovered) {
      misses.push({k, t:rows[failure].t, weight:rows.slice(-10).filter(e=>e.r===1).length});
    }
    recent.push({ k, t:last.t });
    const first = rows.find(e=>e.r>=2);
    if (!first) continue;
    const start = dayKey(first.t), age = daysBetween(start,today);
    let next;
    for (const band of memory) {
      if (age < band.days) break;
      const end = band.days===7 ? 30 : band.days===30 ? 90 : Infinity;
      const test = rows.find(e=>{
        const gap = daysBetween(start,dayKey(e.t));
        return gap>=band.days && gap<end;
      });
      if (test) {
        band.tested++;
        if (test.r>1) band.ok++;
      } else if (age < end) next=band;
    }
    if (next) next.due.push(k);
  }
  misses.sort((a,b)=>b.weight-a.weight || b.t-a.t);
  recent.sort((a,b)=>b.t-a.t);
  return { mistakes: misses.map(x=>x.k), recent: recent.map(x=>x.k), memory };
}

export function grammarNeeds(theory) {
  const needs = [];
  for (const [id, lesson] of Object.entries(theory?.grammar ?? {})) {
    for (const [exercise,score] of Object.entries(lesson.practice ?? {})) {
      if (score.total > 0 && score.ok < score.total) needs.push({id, exercise, ...score});
    }
  }
  return needs.sort((a,b)=>a.ok/a.total - b.ok/b.total || b.at-a.at);
}

const tokens = s => s.toLowerCase().replaceAll('’', "'").match(/[a-z]+(?:['-][a-z]+)*/g) ?? [];
export function sentenceCheck(text, target) {
  const words = tokens(text), goal = tokens(target);
  if (!goal.length) return 'manual';
  const hit = words.some((_,i)=>goal.every((g,j)=>{
    const w=words[i+j];
    return w && (g===w || (!j && lemmaCandidates(w).includes(g)));
  }));
  if (!hit) return 'missing';
  return words.length < goal.length+2 ? 'short' : 'matched';
}
