// CEFR-J 1.5 (A1–B2) and Octanove C1/C2 word lists.
import { readFileSync } from 'node:fs';
import { sourcePath } from './util.js';

export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; } else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const LIST_POS = {
  noun: 'noun', verb: 'verb', adjective: 'adj', adverb: 'adv', pronoun: 'pron', preposition: 'prep',
  conjunction: 'conj', determiner: 'det', number: 'num', interjection: 'interj', 'modal auxiliary': 'modal',
  'be-verb': 'verb', 'do-verb': 'verb', 'have-verb': 'verb', 'infinitive-to': 'particle', vern: 'verb',
};
const LV = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

// -> [{head, variants[], pos, level, src}]
function load(id, src) {
  const rows = parseCsv(readFileSync(sourcePath(id), 'utf8').replace(/^﻿/, ''));
  const out = [];
  for (const r of rows.slice(1)) {
    const [hw, pos, cefr] = r;
    if (!hw || !LV.includes(cefr?.trim())) continue;
    const forms = hw.split('/').map((s) => s.trim()).filter(Boolean);
    out.push({ head: forms[0], variants: forms.slice(1), pos: LIST_POS[pos?.trim()] || 'noun', level: cefr.trim(), src });
  }
  return out;
}

export function loadCefrLists() {
  const cefrj = load('cefrj', 'cefrj');
  const octanove = load('octanove', 'octanove');
  return { cefrj, octanove, all: [...cefrj, ...octanove] };
}
