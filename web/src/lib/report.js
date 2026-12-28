// The week in numbers and one thing to do next. Pure: counted from the journal, the review log and the profile of mistakes.
import { addDays } from './date.js';
import { SKILLS, lastDays, timeOf } from './journal.js';
import { slipProfile } from './slips.js';

const inRange = (d, from, to) => d >= from && d <= to;
/** { days, minutes, before, skills: [{…, minutes, change}], learned, kept, slips, focus, best } for the seven days up to `today`. */
export function weekReport({ work, items, slips, log, today }) {
  const week = lastDays(today, 7), prev = lastDays(addDays(today, -7), 7), from = week.at(-1);
  const min = (keys, skill) => Math.round(keys.reduce((n, d) => n + (work.get(d)?.[skill]?.[1] ?? 0), 0) / 60_000);
  const skills = SKILLS.map((s) => ({ ...s, minutes: min(week, s.id), before: min(prev, s.id) })).filter((s) => s.minutes || s.before);
  const all = [...items.values()];
  const profile = slipProfile(slips, log, today);
  const recent = profile.map((p) => ({ ...p, week: weekOfKind(slips, log, p.kind, from, today) })).filter((p) => p.week).sort((a, b) => b.week - a.week);
  const fell = [...skills].filter((s) => s.before >= 5 && s.minutes < s.before / 2).sort((a, b) => b.before - a.before)[0] ?? null;
  return {
    from, days: week.filter((d) => work.has(d)).length, minutes: Math.round(timeOf(work, week) / 60_000), before: Math.round(timeOf(work, prev) / 60_000),
    skills, learned: all.filter((it) => it.firstSeen && inRange(it.firstSeen, from, today) && it.status !== 'new').length,
    kept: all.filter((it) => it.skill?.later && inRange(it.skill.later[1], from, today)).length,
    slips: recent.slice(0, 3), better: profile.filter((p) => p.before >= 3 && p.n < p.before).sort((a, b) => (b.before - b.n) - (a.before - a.n))[0] ?? null, fell,
  };
}
function weekOfKind(slips, log, kind, from, today) {
  let n = 0;
  for (const [d, row] of Object.entries(slips ?? {})) if (inRange(d, from, today)) n += row[kind] ?? 0;
  const mode = { spelling: 'type', ear: 'listen' }[kind];
  if (mode) for (const r of log) if (r?.r === 1 && r.mode === mode && r.t >= new Date(`${from}T00:00`).getTime()) n += 1;
  return n;
}

/**
 * Does the site help: first answers a week and a month after the first meeting, for words started in each of the last
 * six months. [{ month, started, week: {ok, n}, late: {ok, n}, active }]
 */
export function effect(log, items, today) {
  const rows = new Map(), seen = new Map();
  for (const r of [...log].sort((a, b) => a.t - b.t)) {
    if (!r?.k) continue;
    const s = seen.get(r.k) ?? { first: r.t };
    const days = (r.t - s.first) / 86_400_000;
    if (days >= 6 && days < 25 && s.week == null) s.week = r.r > 1;
    if (days >= 25 && s.late == null) s.late = r.r > 1;
    seen.set(r.k, s);
  }
  for (const [k, s] of seen) {
    const d = new Date(s.first), month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const row = rows.get(month) ?? { month, started: 0, week: { ok: 0, n: 0 }, late: { ok: 0, n: 0 }, active: 0 };
    row.started += 1;
    if (s.week != null) { row.week.n += 1; if (s.week) row.week.ok += 1; }
    if (s.late != null) { row.late.n += 1; if (s.late) row.late.ok += 1; }
    const sk = items.get(k)?.skill;
    if (sk?.use || sk?.write) row.active += 1;
    rows.set(month, row);
  }
  return [...rows.values()].filter((r) => r.month <= today.slice(0, 7)).sort((a, b) => (a.month < b.month ? 1 : -1)).slice(0, 6);
}
