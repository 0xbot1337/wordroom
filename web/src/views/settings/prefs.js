// Pure option lists and texts for Settings.
export const RETENTION_MIN = 0.8;
export const RETENTION_MAX = 0.95;
export const RETENTION_STEP = 0.01;
export const RESET_WORD = 'сбросить';

export const clampRetention = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0.9;
  return Math.round(Math.min(RETENTION_MAX, Math.max(RETENTION_MIN, n)) * 100) / 100;
};

export const percent = (v) => `${Math.round(Number(v) * 100)}%`;

/** Plain-language explanation of desired retention. */
export function retentionText(v) {
  const r = clampRetention(v);
  const remember = Math.round(r * 10);
  const base = `Когда слово приходит на повторение, ты вспомнишь его примерно в ${percent(r)} случаев — ${remember} раз из 10.`;
  if (r >= 0.93) return `${base} Повторений будет заметно больше, зато слова держатся крепче. Подходит перед экзаменом.`;
  if (r <= 0.84) return `${base} Повторений меньше, но слова чаще забываются. Подходит, если времени совсем мало.`;
  return `${base} Это золотая середина между временем на повторения и прочностью памяти.`;
}

/** Typed confirmation check: case- and space-insensitive, ё = е. */
export const confirmMatches = (typed, word = RESET_WORD) =>
  String(typed ?? '').trim().toLowerCase().replace(/ё/g, 'е') === word.replace(/ё/g, 'е');
