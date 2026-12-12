// Select a reading section from this lesson. Weight the exercise title more
// than generic instructions and never send a learner to an answer key.
const tokens = s => String(s ?? '').toLowerCase().match(/[\p{L}]+/gu)?.filter(w =>
  w.length > 2 && !/^(the|and|или|для|что|как|это|часть|выберите|упражнение|правильно|форму|формы)$/.test(w)) ?? [];

export function ruleFor(sections, part, ex) {
  const simple = {
    '01-1': 'Окончание -s / -es', '01-2': 'Present Simple: образование',
    '01-3': 'Present Simple: образование', '01-4': 'Present Simple: образование',
    '01-5': 'Present Simple: слова-маркеры', '01-6': 'Present Simple: образование',
    '01-7': 'Правильные глаголы: -ed', '01-8': 'Неправильные глаголы',
    '01-9': 'Past Simple: образование', '01-10': 'Глагол to be в Past Simple',
    '01-11': 'Past Simple: образование', '01-12': 'Past Simple: образование',
    '01-13': 'Future Simple: образование', '01-14': 'Future Simple: когда',
    '01-16': 'Future Simple: образование', '01-18': 'Сводная таблица: Simple',
    '01-19': 'Сводная таблица: Simple'
  }[ex.id];
  const direct = simple ? sections.findIndex(s=>s.title.startsWith(simple)) : -1;
  if (direct>=0) return { ...sections[direct], index:direct };
  const title = tokens(ex.title), unit = tokens(part.title), task = tokens(ex.instruction);
  let best = null, max = 0;
  sections.forEach((section, index) => {
    if (/упражнен|exercise|ключи|ответы|практик|quiz|тест|самопровер/i.test(section.title)) return;
    const words = new Set(tokens(section.title));
    const hits = list => list.reduce((s,w)=>s+Number(words.has(w)),0);
    const affixes = ex.title?.toLowerCase().match(/-[a-z]+\b/g) ?? [];
    const suffix = affixes.some(a=>section.title.toLowerCase().includes(a));
    const forms = /open the brackets|negatives|questions|раскройте скобки/i.test(ex.title)
      && /образование|построение/i.test(section.title) && hits(unit)>0;
    const score = 5*hits(title)+3*hits(unit)+hits(task)+(suffix?20:0)+(forms?8:0);
    if (score > max) { best = { ...section, index }; max = score; }
  });
  return best;
}
