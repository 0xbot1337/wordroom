// Kind of a hint of lib/writing-hints.js, for the profile of mistakes (lib/slips.js). Read from its explanation.
const RULES = [
  ['agreement', /he и she|единственном числе|согласу|согласова/],
  ['comparison', /сравнительн|В сравнении/],
  ['modal', /модальн/i],
  ['noun', /неисчисляем|Множественное число|множественное число|множественного числа/],
  ['collocation', /^Говорят (?:do|make)|feel слово|Возраст|взять|Достаточно|but не нужно|heavy rain|teach/],
  ['form', /-ing|Agree/],
  ['tense', /После did|прошл|Past|Perfect/],
  ['order', /вопрос|порядок/i],
  ['article', /артикл|гласным|согласного звука|обычно нужен the|обычно ставят the/i],
];
export const hintKind = (why) => RULES.find(([, re]) => re.test(why))?.[0] ?? 'prep';
