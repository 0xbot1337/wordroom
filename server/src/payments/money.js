/**
 * '39', '39.5', '39,00' → 3900: exact, without floating point. null for anything else (negative, three decimals…).
 * @param {string|number} value
 */
export function kopecks(value) {
  const match = /^(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(String(value).trim());
  return match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : null;
}
