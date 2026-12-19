// Offline pilot scorer. Run from the repository root with Node, no app or network.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { forms, tasks } from './calibration-en-material.mjs';

const levels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const devices = ['phone', 'tablet', 'desktop'];
const orders = ['AB', 'BA'];
const version = 'EN-1';

export function template() {
  return {
    version, date: '', bank: '', variant: 'quick',
    participants: [{
      id: 'P001', device: 'phone', order: 'AB', placement: null, teacher: null, second: null,
      A: forms.A.map(() => null), B: forms.B.map(() => null),
      reading: tasks.map(() => null), use: tasks.map(() => null),
    }],
  };
}

export function sheet(name) {
  if (name === 'key') {
    return ['Только для проверяющего',
      ...Object.entries(forms).map(([id, rows]) => id + '   ' + rows.map(([, , key]) => key).join(' ')),
      ...tasks.map(([, , , read, use], i) => `${i + 1}. Понимание — ${read}\nУпотребление — ${use}`),
    ].join('\n\n');
  }
  if (name === 'tasks') {
    return ['Прочитай каждый текст. Ответь на первый вопрос по-русски, на второй по-английски. Работай без подсказок.',
      ...tasks.map(([text, read, use], i) => `${i + 1}. ${text}\nа) ${read}\nб) ${use}`),
    ].join('\n\n');
  }
  if (name !== 'A' && name !== 'B') throw new Error('Ожидается A, B, tasks или key');
  return [`Форма ${name}. Выбери значение слова в скобках. Варианты даны в начальной форме.\nЗапиши номер ответа от 1 до 4 или 0, если не знаешь. Не пользуйся подсказками.`,
    ...forms[name].map(([prompt, choices], i) =>
      `${i + 1}. ${prompt}\n` + choices.map((choice, j) => `${j + 1}) ${choice}`).join('   ')),
  ].join('\n\n');
}

// One Bernoulli outcome per independent participant, never one per question.
export function proportion(k, n) {
  if (!n) return { k, n, rate: null, wilson95: null };
  const z = 1.959963984540054;
  const p = k / n;
  const denominator = 1 + z * z / n;
  const centre = (p + z * z / (2 * n)) / denominator;
  const margin = z * Math.sqrt((p * (1 - p) + z * z / (4 * n)) / n) / denominator;
  return { k, n, rate: p, wilson95: [k === 0 ? 0 : centre - margin, k === n ? 1 : centre + margin] };
}

function check(condition, field) {
  if (!condition) throw new Error(`Проверь поле ${field}`);
}

function scoreAnswers(row, field, length, max) {
  const values = row[field];
  const path = row.id + '.' + field;
  check(Array.isArray(values) && values.length === length, path);
  let answered = 0;
  let points = 0;
  for (const [i, value] of values.entries()) {
    if (value === null) continue;
    check(Number.isInteger(value) && value >= 0 && value <= max, path + '[' + i + ']');
    answered++;
    points += max === 1 ? value : Number(value === forms[field][i][2]);
  }
  return { answered, points, total: answered === length ? points : null };
}

export function scorePerson(row) {
  check(typeof row?.id === 'string' && /^P[0-9]+$/.test(row.id), 'id');
  check(devices.includes(row.device), row.id + '.device');
  check(orders.includes(row.order), row.id + '.order');
  check([...levels, 'insufficient', null].includes(row.placement), row.id + '.placement');
  for (const field of ['teacher', 'second']) check([...levels, null].includes(row[field]), row.id + '.' + field);
  return {
    id: row.id, device: row.device, order: row.order,
    placement: row.placement, teacher: row.teacher, second: row.second,
    A: scoreAnswers(row, 'A', forms.A.length, 4),
    B: scoreAnswers(row, 'B', forms.B.length, 4),
    reading: scoreAnswers(row, 'reading', tasks.length, 1),
    use: scoreAnswers(row, 'use', tasks.length, 1),
  };
}

const mean = (values) => values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null;
const share = (rows, passes) => proportion(rows.filter(passes).length, rows.length);
const distance = (a, b) => Math.abs(levels.indexOf(a) - levels.indexOf(b));

function summarize(rows) {
  const tested = rows.filter((r) => r.placement !== null);
  const rated = tested.filter((r) => r.teacher !== null);
  const compared = rated.filter((r) => r.placement !== 'insufficient');
  const dual = rows.filter((r) => r.teacher && r.second);
  const paired = rows.filter((r) => r.A.total !== null && r.B.total !== null);
  const differences = paired.map((r) => r.B.total - r.A.total);
  const marks = {};
  for (const field of ['A', 'B', 'reading', 'use']) {
    const scores = rows.map((r) => r[field].total).filter((n) => n !== null);
    marks[field] = { n: scores.length, mean: mean(scores) };
  }
  return {
    n: rows.length, missingPlacement: rows.length - tested.length,
    insufficient: share(tested, (r) => r.placement === 'insufficient'),
    exact: share(compared, (r) => r.placement === r.teacher),
    withinOne: share(compared, (r) => distance(r.placement, r.teacher) <= 1),
    withinOneIncludingInsufficient: share(rated, (r) => r.placement !== 'insufficient' && distance(r.placement, r.teacher) <= 1),
    teacherAgreement: share(dual, (r) => r.teacher === r.second),
    marks,
    parallel: {
      meanBminusA: mean(differences), meanAbsGap: mean(differences.map(Math.abs)),
      withinTwoPoints: share(differences, (d) => Math.abs(d) <= 2),
    },
  };
}

export function report(data) {
  check(data?.version === version, 'version');
  check(typeof data.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.date) &&
    Number.isFinite(Date.parse(data.date)) && new Date(data.date).toISOString().startsWith(data.date), 'date');
  check(typeof data.bank === 'string' && data.bank.trim(), 'bank');
  check(['quick', 'full'].includes(data.variant), 'variant');
  check(Array.isArray(data.participants) && data.participants.length > 0, 'participants');
  const rows = data.participants.map(scorePerson);
  check(new Set(rows.map((r) => r.id)).size === rows.length, 'id (повтор участника)');
  const confusion = Object.fromEntries(levels.map((teacher) => [teacher, Object.fromEntries(
    [...levels, 'insufficient'].map((placement) => [placement, rows.filter((r) => r.teacher === teacher && r.placement === placement).length]),
  )]));
  const groups = (key, labels) => Object.fromEntries(labels.map((label) => [label, rows.filter((r) => r[key] === label)])
    .filter(([, group]) => group.length).map(([label, group]) => [label, summarize(group)]));
  return {
    version, date: data.date, bank: data.bank, variant: data.variant,
    overall: summarize(rows), confusion,
    byDevice: groups('device', devices), byOrder: groups('order', orders),
    byPlacement: groups('placement', [...levels, 'insufficient']),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , command, arg] = process.argv;
  try {
    let output;
    if (command === 'sheet') output = sheet(arg);
    else if (command === 'template') output = template();
    else if (command === 'score' && arg) output = report(JSON.parse(readFileSync(arg === '-' ? 0 : arg, 'utf8').replace(/^\uFEFF/, '')));
    else throw new Error('node spec/calibration-en.mjs sheet A|B|tasks|key   /   template   /   score FILE.json');
    console.log(typeof output === 'string' ? output : JSON.stringify(output, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
