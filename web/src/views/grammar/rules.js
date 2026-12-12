// Select a reading section from this lesson. Weight the exercise title more
// than generic instructions and never send a learner to an answer key.
const tokens = s => String(s ?? '').toLowerCase().match(/[\p{L}]+/gu)?.filter(w =>
  w.length > 2 && !/^(the|and|или|для|что|как|это|часть|выберите|упражнение|правильно|форму|формы)$/.test(w)) ?? [];

export function ruleFor(sections, part, ex) {
  const title = tokens(ex.title), unit = tokens(part.title), task = tokens(ex.instruction);
  let best = null, max = 0;
  sections.forEach((section, index) => {
    if (/упражнен|exercise|ключи|ответы|практик|quiz|тест|самопровер/i.test(section.title)) return;
    const words = new Set(tokens(section.title));
    const hits = list => list.reduce((s,w)=>s+Number(words.has(w)),0);
    const score = 5*hits(title)+3*hits(unit)+hits(task);
    if (score > max) { best = { ...section, index }; max = score; }
  });
  return best;
}
