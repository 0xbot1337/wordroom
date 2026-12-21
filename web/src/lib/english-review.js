// Editorial.csv, EN rows marked «Конфликт» or «Проверить смысл». Keep the original
// progress key and dictionary access. Release individually after editorial sign-off.
const pending = new Set([
  'A1:of', 'A1:for', 'A1:like', 'A1:look', 'A1:open', 'A1:well', 'A1:kind',
  'c:get-to', 'c:go-on', 'c:be-about',
]);

export function needsEnglishReview(id) {
  return pending.has(id);
}
