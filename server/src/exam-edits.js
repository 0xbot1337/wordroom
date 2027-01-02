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

/**
 * What undoing one decision changes. `rows`: all decisions about the task, the oldest first: { id, action, version, created_at, undone_at }.
 * The last decision that is not undone is in force, and under it the last edit (LATEST in routes/exam-bank.js). So:
 * 1. Undoing exclude, approve, restore or recheck: the decision before it is in force again.
 * 2. Undoing an edit takes back what was decided about its text: approvals and returns of the same version, before the next edit.
 *    The task goes back to where it was before the edit. If it was excluded then, it is excluded again. If it was on the
 *    site, it stays there: an approval that had cancelled a later exclusion remains as a plain return.
 * 3. Remarks closed by an undone decision open again, unless a later decision in force answers them: an edit, an approval,
 *    the exclusion in force, or a return of the text that is still there.
 * `undo`: ids to undo, `toReturn`: approvals that become returns, `reopen`: ids of the decisions whose remarks open again.
 */
export function undoPlan(rows, id) {
  const live = rows.filter((r) => !r.undone_at && r.action !== 'recheck'), at = live.findIndex((r) => r.id === id), e = live[at];
  const undo = [id], toReturn = [];
  if (e?.action === 'edit') {
    const wasOut = live[at - 1]?.action === 'exclude', next = live.findIndex((r, i) => i > at && r.action === 'edit');
    for (let i = at + 1; i < (next < 0 ? live.length : next); i++) {
      const r = live[i];
      if (r.version !== e.version || !(r.action === 'approve' || (r.action === 'restore' && wasOut))) continue;
      if (!wasOut && live[i - 1].action === 'exclude') toReturn.push(r.id); else undo.push(r.id);
    }
  }
  const after = rows.map((r) => ({ ...r, gone: undo.includes(r.id) ? Infinity : r.undone_at ? +r.undone_at : 0, action: toReturn.includes(r.id) ? 'restore' : r.action }));
  const force = after.filter((r) => !r.gone && r.action !== 'recheck'), status = force.at(-1);
  // A return speaks about the text of its day: it answers nothing once an edit that stood then is undone.
  const sameText = (r) => !after.slice(0, after.indexOf(r)).some((x) => x.action === 'edit' && x.gone > +r.created_at);
  const answers = (r) => (r.action === 'exclude' ? r === status : r.action !== 'restore' || sameText(r));
  const closed = after.filter((r) => r.gone || toReturn.includes(r.id));
  return { undo, toReturn, reopen: closed.filter((c) => !force.some((r) => after.indexOf(r) > after.indexOf(c) && answers(r))).map((c) => c.id) };
}
