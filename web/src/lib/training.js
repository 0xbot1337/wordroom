import { dayKey, daysBetween } from './date.js';
import { lemmaCandidates } from './glossary.js';

/**
 * Mistakes still open: two confident answers (3 or 4) in a row after the last one close them.
 * `rows`: review log of one word, oldest first. `start`: mistakes brought from the old site.
 */
export function openMistakes(rows, start = 0) {
  let open = start, streak = 0;
  for (const { r } of rows) {
    if (Number(r) === 1) { open++; streak = 0; }
    else if (Number(r) >= 3) { if (++streak >= 2) open = 0; }
    else streak = 0;
  }
  return open;
}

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
    if (openMistakes(rows)) {
      misses.push({k, t:rows.findLast(e=>e.r===1).t, weight:rows.slice(-10).filter(e=>e.r===1).length});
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

const TRAINERS = {
  type: ['Ввод слова', '/practice/spelling'],
  sentence: ['Предложения', '/practice/sentences'],
  listen: ['На слух', '/listening'],
  choice: ['Выбор перевода', '/practice/quiz'],
};

/**
 * «Что сделать дальше» in the statistics: up to three steps, the most useful first: [{ title, text, to, action }].
 * due: words waiting today · mistakes: learningPlan().mistakes · byMode: reviewTotals().byMode · needs: grammarNeeds()
 */
export function advice({ due = 0, mistakes = [], byMode = {}, needs = [], lesson = () => null }) {
  const out = [];
  if (due) out.push({ title: 'Повторения на сегодня', text: `Ждут: ${due}. Вовремя повторённое слово забывается реже`, to: '/review', action: 'Повторить' });
  if (mistakes.length) out.push({ title: 'Слова с ошибками', text: `Пока не закрепились: ${mistakes.length}`, to: '/coach', action: 'Разобрать' });
  const [mode, m] = Object.entries(byMode).filter(([k, v]) => TRAINERS[k] && v.n >= 20 && v.correct / v.n < 0.8)
    .sort(([, a], [, b]) => a.correct / a.n - b.correct / b.n)[0] ?? [];
  if (mode) out.push({ title: TRAINERS[mode][0], text: `Верно ${Math.round((m.correct / m.n) * 100)}%, это самое трудное для тебя упражнение`, to: TRAINERS[mode][1], action: 'Тренировать' });
  const need = needs.find((n) => lesson(n.id));
  if (need) out.push({ title: lesson(need.id), text: `Грамматика: в упражнении верно ${need.ok} из ${need.total}`, to: `/grammar/${need.id}/practice?exercise=${encodeURIComponent(need.exercise)}`, action: 'Повторить' });
  return out.slice(0, 3);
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
