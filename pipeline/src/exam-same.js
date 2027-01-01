// Decisions on tasks of one topic that differ in a word or two: node pipeline/src/exam-same.js
// Every pair was read by the checker; the second task is hidden, the first stays. Written as an ordinary package of the review,
// so an editor can bring a task back. Pairs in different kinds of tasks stay and are only kept apart (`tw`, exams.js).
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { EXAMS_DIR } from './exams.js';
import { allItems } from './exam-review.js';
import { fingerprint } from './exam-overlay.js';

const PAIRS = [
  ['a1-a4', 's1-9', 'd5-3'], ['a6', 'set-1-9', 'exam-1-1-5'], ['a6', 'set-5-1', 'exam-8-3-3'], ['a6', 'set-8-7', 'exam-5-2-5'],
  ['a6', 'exam-more-13-6', 'exam-more-14-10'], ['a6', 'exam-more-15-3', 'exam-more-30-5'], ['a6', 'exam-more-30-9', 'exam-more-34-5'],
  ['a7-a8', 'exam-more-38-7', 'exam-more-88-4'], ['a13-a14', 'd3-11', 'exam-2-1-1'], ['b9-b18', 'exam-more-8-2', 'exam-more-56-1'],
  ['b9-b18', 'exam-more-12-8', 'exam-more-42-1'], ['b9-b18', 'exam-more-22-6', 'exam-more-128-3'], ['b9-b18', 'exam-more-87-5', 'exam-more-157-9'],
  ['b9-b18', 'exam-more-101-7', 'exam-more-166-2'], ['b9-b18', 'exam-more-133-6', 'exam-more-136-5'], ['b9-b18', 'exam-more-133-6', 'exam-more-162-1'],
];
const at = new Map(allItems('ct').map((x) => [`${x.group}|${x.item.id}`, x])), groups = {};
for (const [topic, keep, out] of PAIRS) {
  const x = at.get(`${topic}|${out}`);
  if (!x || !at.has(`${topic}|${keep}`)) { console.log(`no such task: ${topic}/${out}`); continue; }
  (groups[topic] ??= {})[out] = { v: fingerprint(x.item, x.passage), st: 'out', flags: ['duplicate'], note: `Почти то же предложение, что в ${topic}/${keep}` };
}
writeFileSync(join(EXAMS_DIR, 'ct', 'review', 'same-sentences.json'), `${JSON.stringify({ id: 'same-sentences', by: 'model', at: new Date().toISOString(), groups }, null, 1)}\n`);
console.log(Object.values(groups).reduce((n, g) => n + Object.keys(g).length, 0), 'tasks hidden');
