// The grammar route: every part of every workbook, split by level, becomes one step of about ten minutes.
// A step only names exercises; the items stay in the practice files. Steps are ordered by level and, inside a level,
// by the tutor's teaching order (content/practice/40-teaching-order.json).
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const MIN_ITEMS = 6;
const TERMS = 35; // names of parts of speech: from A2 on they wait until the grammar in use is done
const levelOf = (label) => LEVELS.indexOf(String(label || '').match(/[ABC][12]/)?.[0]);
const keyed = (item) => Array.isArray(item.answers) && item.answers.some((a) => String(a ?? '').trim());

/** Items that can be shown one at a time and checked by the site. */
export const stepItems = (ex) => (ex.selfCheck || (ex.kind !== 'items' && ex.kind !== 'choice') ? [] : (ex.items || []).filter(keyed));

/** «Часть 6. B2 – C2: тонкие случаи» → «Тонкие случаи»: the level has its own place in a step. */
const partTitle = (title) => {
  const t = String(title).replace(/^Часть\s*\d+\.?\s*/i, '').replace(/^[ABC][12]\s*[–-]\s*[ABC][12]\s*:?\s*/, '').trim() || 'Тонкие случаи';
  return t[0].toUpperCase() + t.slice(1);
};

/** Lesson numbers in the teaching order: some appear twice, first for the basics and later in full. */
export function teachingNumbers(orderDoc) {
  const out = [];
  for (const section of orderDoc?.sections || []) {
    let inStage = false;
    for (const b of section.blocks || []) {
      if (b.t === 'note' && /^этап/i.test(b.title || '')) inStage = true;
      else if (b.t === 'table' && inStage && /^№|номер/i.test(String(b.head?.[0] || ''))) for (const row of b.rows) { const n = parseInt(row[0], 10); if (n) out.push(n); }
    }
  }
  return out;
}

/** @returns {{id: string, lesson: string, part: number, level: string, title: string, ex: string[], items: number}[]} */
export function buildRoute(lessons, practiceByLesson, orderDoc) {
  const order = teachingNumbers(orderDoc);
  const steps = [];
  for (const lesson of lessons) {
    const practice = practiceByLesson.get(lesson.id);
    if (!practice) continue;
    practice.parts.forEach((part, p) => {
      const byLevel = new Map();
      for (const ex of part.exercises) {
        const level = levelOf(ex.level);
        const n = stepItems(ex).length;
        if (level < 0 || !n) continue;
        const group = byLevel.get(level) || { ex: [], items: 0 };
        group.ex.push(ex.id);
        group.items += n;
        byLevel.set(level, group);
      }
      const levels = [...byLevel.keys()].sort((a, b) => a - b);
      levels.forEach((level, i) => {
        const group = byLevel.get(level);
        // Too little for a step of its own: joins the next level of this part, or the previous one.
        if (group.items < MIN_ITEMS && levels.length > 1) {
          const other = byLevel.get(levels[i + 1] ?? levels[i - 1]);
          other.ex.push(...group.ex);
          other.items += group.items;
          byLevel.delete(level);
        }
      });
      for (const [level, group] of byLevel) {
        if (group.items < MIN_ITEMS) continue;
        const places = order.flatMap((n, i) => (n === lesson.n ? [i] : []));
        const place = lesson.n === TERMS && level > 0 ? Infinity : places.length ? (level <= 1 ? places[0] : places.at(-1)) : order.length + lesson.n;
        steps.push({ sort: [level, place, p], id: `${String(lesson.n).padStart(2, '0')}.${p + 1}.${LEVELS[level]}`, lesson: lesson.id, part: p, level: LEVELS[level], title: partTitle(part.title), ex: group.ex, items: group.items });
      }
    });
  }
  steps.sort((a, b) => a.sort[0] - b.sort[0] || (a.sort[1] === b.sort[1] ? 0 : a.sort[1] - b.sort[1]) || a.sort[2] - b.sort[2]);
  return steps.map(({ sort, ...step }) => step);
}
