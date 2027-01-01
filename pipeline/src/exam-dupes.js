// Repeated tasks of an exam:  node pipeline/src/exam-dupes.js [exam] [kind] [n]
// Without a kind prints the numbers, with one (leak, exact, near, paraphrase, inTest, passages, templates, options) the first n cases.
import { readFileSync } from 'node:fs';
import { KINDS, findDupes, rowsOf, textOf } from '../../web/src/views/admin/exam-dupes.js';

const data = new URL('../../web/public/data/', import.meta.url), read = (f) => JSON.parse(readFileSync(new URL(f, data), 'utf8'));
const [id = 'ct', kind, n = 30] = process.argv.slice(2), exam = read(read('manifest.json').files.exams).exams.find((e) => e.id === id);
const rows = rowsOf([...exam.topics, ...exam.tests].map((t) => read(t.file))), found = findDupes(rows);
const show = (i) => `${rows[i].group}/${rows[i].id}: ${textOf(rows[i].item).slice(0, 140)}`;
if (!kind) { console.log(`Заданий: ${rows.length}`); console.table(Object.fromEntries(Object.entries(KINDS).map(([k, name]) => [name, found[k].length]))); }
else for (const x of found[kind].slice(0, Number(n))) console.log(x.rows ? `\n${x.key} (${x.rows.length})\n  ${x.rows.slice(0, 6).map(show).join('\n  ')}` : `\n${x.score}\n  ${show(x.a)}\n  ${show(x.b)}`);
