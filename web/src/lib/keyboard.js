// Typing help: an answer typed with the Russian layout on, and what exactly is wrong in a near miss.

const RU = 'йцукенгшщзхъфывапролджэячсмитьбю.ё';
const EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,./`";
const TO_EN = new Map([...RU].map((ch, i) => [ch, EN[i]]));
// Letters that look the same in both alphabets: «cat» with a Russian «с».
const TWINS = new Map(Object.entries({ а: 'a', в: 'b', с: 'c', е: 'e', н: 'h', к: 'k', м: 'm', о: 'o', р: 'p', т: 't', х: 'x', у: 'y', і: 'i' }));
const CYRILLIC = /\p{Script=Cyrillic}/u;
const LATIN = /\p{Script=Latin}/u;
export const hasCyrillic = (s) => CYRILLIC.test(String(s ?? ''));

/**
 * What the keys mean on the English layout: «руддщ» → «hello». A mixed word keeps its Latin letters and changes only
 * the look-alikes. Null when there is nothing Russian in it. `german`: QWERTZ has y and z the other way round.
 */
export function fromRussianKeys(value, { german = false } = {}) {
  const s = String(value ?? '');
  if (!hasCyrillic(s)) return null;
  if (LATIN.test(s)) return [...s].map((ch) => TWINS.get(ch.toLowerCase()) ?? ch).join('');
  const out = [...s].map((ch) => TO_EN.get(ch.toLowerCase()) ?? ch).join('');
  return german ? out.replace(/[yz]/g, (ch) => (ch === 'y' ? 'z' : 'y')) : out;
}

/** All readings of the keys, for an answer that is accepted when any of them is right. */
export const keyReadings = (value) => (hasCyrillic(value) ? [...new Set([fromRussianKeys(value), fromRussianKeys(value, { german: true })])] : []);

const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const place = (ch) => { const y = ROWS.findIndex((r) => r.includes(ch)); return y < 0 ? null : [ROWS[y].indexOf(ch) + y * 0.5, y]; };
const neighbours = (a, b) => { const p = place(a), q = place(b); return Boolean(p && q) && a !== b && Math.abs(p[0] - q[0]) <= 1 && Math.abs(p[1] - q[1]) <= 1; };

const ARTICLE = /^(a|an|the|to) (?=\S)/;
/** «a cat», «to go» where the card has just the word: the small word in front is not a mistake. */
export function withoutFront(value, expected) {
  const v = String(value ?? '').trim().toLowerCase();
  return ARTICLE.test(v) && !ARTICLE.test(String(expected ?? '').trim().toLowerCase()) ? v.replace(ARTICLE, '') : null;
}

/**
 * One line about a near miss that does not tell the answer: { kind, text } or null.
 * `forms`: other forms of the same word (went for go).
 */
export function typoHint(value, expected, forms = []) {
  const v = String(value ?? '').trim().toLowerCase();
  const e = String(expected ?? '').trim().toLowerCase();
  if (!v || !e || v === e) return null;
  if (v.replace(/[\s-]/g, '') === e.replace(/[\s-]/g, '')) return { kind: 'space', text: 'Буквы верные. Проверь, где слитно, где раздельно, а где дефис.' };
  if (v.replace(/'/g, '') === e.replace(/'/g, '')) return { kind: 'apostrophe', text: 'Буквы верные. Проверь апостроф.' };
  if (forms.some((f) => String(f).toLowerCase() === v)) return { kind: 'form', text: 'Слово верное, но здесь нужна другая форма.' };
  if (v.length === e.length) {
    const off = [...v].map((ch, i) => (ch === e[i] ? -1 : i)).filter((i) => i >= 0);
    if (off.length === 2 && off[1] === off[0] + 1 && v[off[0]] === e[off[1]] && v[off[1]] === e[off[0]]) return { kind: 'swap', text: 'Две соседние буквы стоят не в том порядке.' };
    if (off.length === 1) return neighbours(v[off[0]], e[off[0]])
      ? { kind: 'key', text: 'Одна буква не та, похоже, нажалась соседняя клавиша.' }
      : { kind: 'letter', text: /[aeiouy]/.test(e[off[0]]) ? 'Одна гласная не та.' : 'Одна согласная не та.' };
  }
  const [long, short] = v.length > e.length ? [v, e] : [e, v];
  if (long.length === short.length + 1) {
    let i = 0;
    while (i < short.length && long[i] === short[i]) i += 1;
    if (long.slice(i + 1) === short.slice(i)) {
      const double = long[i] === long[i - 1] || long[i] === long[i + 1];
      if (v.length > e.length) return double ? { kind: 'double', text: 'Удвоенная буква здесь лишняя.' } : { kind: 'extra', text: 'Одна буква лишняя.' };
      if (double) return { kind: 'double', text: 'Одна буква здесь удваивается.' };
      return i === short.length ? { kind: 'end', text: 'Не хватает последней буквы.' } : { kind: 'missing', text: 'Не хватает одной буквы.' };
    }
  }
  return null;
}
