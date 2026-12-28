import { describe, expect, it } from 'vitest';
import { habits, monthName, monthTotals, pctOf, previousMonth } from '../src/views/stats/insights.js';

const at = (y, m, d, h) => new Date(y, m - 1, d, h).getTime();
const log = [
  { k: 'words:A1:cat', r: 3, t: at(2026, 11, 20, 10), mode: 'type', ms: 4000 },
  { k: 'words:A1:cat', r: 1, t: at(2026, 12, 2, 19), mode: 'type', ms: 6000 },
  { k: 'words:A1:cat', r: 1, t: at(2026, 12, 2, 19) + 5000, mode: 'type', ms: 500000 },
  { k: 'words:A1:dog', r: 3, t: at(2026, 12, 9, 19), mode: 'card', ms: 2000 },
];
describe('habits and months', () => {
  it('counts hours, weekdays and the usual answer time', () => {
    const h = habits(log);
    expect([h.topHour.hour, h.topWeekday.name, h.topDay.key, h.perDay, h.answerMs, h.sharp]).toEqual([19, 'среда', '2026-12-02', 1, 6000, null]);
    expect(habits([])).toMatchObject({ topHour: null, topDay: null, answerMs: null, since: null });
  });
  it('sums up each month', () => {
    const [dec, nov] = monthTotals(log);
    expect([dec.key, dec.n, dec.fresh, dec.words, dec.days, pctOf(dec), dec.hard, dec.ms]).toEqual(['2026-12', 3, 1, 2, 2, 0, ['words:A1:cat'], 128000]);
    expect([nov.key, nov.fresh]).toEqual(['2026-11', 1]);
    expect([previousMonth('2027-01'), monthName('2026-12')]).toEqual(['2026-12', 'декабрь 2026']);
  });
});
