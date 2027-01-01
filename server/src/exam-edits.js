// Checks of an editor's change to an exam task. Pure. The same shapes are applied by web/src/lib/exam-edits.js.
const TEXT = { q: 1200, why: 2400, fix: 120, level: 10, hint: 400 };
export const FIELDS = ['q', 'options', 'answer', 'answers', 'parts', 'fix', 'why', 'whyNot', 'level', 'sk', 'hint'];
const LEVELS = new Set(['easy', 'medium', 'hard', 'top']);
const str = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max && !v.includes('\0');
const list = (v, min, max, len) => Array.isArray(v) && v.length >= min && v.length <= max && v.every((x) => str(x, len)) && new Set(v.map((x) => x.trim().toLowerCase())).size === v.length;

/** Error text in Russian or null. `item`: the whole task after the change, as the editor saw it. */
export function checkPatch(patch, item) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch) || !Object.keys(patch).length) return 'Нет ни одного изменения.';
  const extra = Object.keys(patch).find((k) => !FIELDS.includes(k));
  if (extra) return `Поле «${extra}» менять нельзя.`;
  for (const [k, max] of Object.entries(TEXT)) if (k in patch && !str(patch[k], max)) return `Проверь поле «${k}»: оно пустое или слишком длинное.`;
  if ('level' in patch && !LEVELS.has(patch.level)) return 'Неизвестная трудность.';
  if ('sk' in patch && !(Array.isArray(patch.sk) && patch.sk.length >= 1 && patch.sk.length <= 3 && patch.sk.every((s) => /^[gvrsx]\.[a-z.]{2,30}$/.test(s)))) return 'Навыков должно быть от одного до трёх.';
  const it = { ...item, ...patch };
  if (it.type === 'choice') {
    if (!list(it.options, 2, 6, 400)) return 'Вариантов нужно от двух до шести, все разные.';
    if (!Number.isInteger(it.answer) || it.answer < 0 || it.answer >= it.options.length) return 'Верный вариант не выбран.';
    if (it.whyNot != null && !(Array.isArray(it.whyNot) && it.whyNot.length === it.options.length && it.whyNot.every((x) => x == null || (typeof x === 'string' && x.length <= 600)))) return 'Пояснений к вариантам должно быть столько же, сколько вариантов.';
  } else if (it.type === 'write') {
    if (!list(it.answers, 1, 30, 200)) return 'Нужен хотя бы один верный ответ, без повторов.';
  } else if (it.type === 'error') {
    if (!Array.isArray(it.parts) || it.parts.length < 2 || it.parts.length > 8 || !it.parts.every((x) => str(x, 200))) return 'Проверь части предложения.';
    if (!Number.isInteger(it.answer) || it.answer < 0 || it.answer >= it.parts.length) return 'Часть с ошибкой не выбрана.';
    if (!str(it.fix, 120)) return 'Напиши исправление.';
  } else return 'Такой вид задания здесь не правится.';
  return null;
}
