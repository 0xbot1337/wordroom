// Subscription plans (the only place with prices) and the arithmetic of subscription periods.

export const CURRENCY = 'BYN';

/** Prices in kopecks. `months: null` = forever. Ids are stored with orders and codes: never reuse one. */
export const PLANS = Object.freeze([
  { id: 'month', title: '1 месяц', months: 1, price: 1500, oldPrice: 4500 },
  { id: 'months3', title: '3 месяца', months: 3, price: 3900, oldPrice: 13500 },
  { id: 'months6', title: '6 месяцев', months: 6, price: 6900, oldPrice: 27000 },
  { id: 'year', title: '12 месяцев', months: 12, price: 11900, oldPrice: 54000 },
  { id: 'forever', title: 'Навсегда', months: null, price: 24900, oldPrice: null },
].map(Object.freeze));

export const PLAN_IDS = PLANS.map((plan) => plan.id);
export const planById = (id) => PLANS.find((plan) => plan.id === id) ?? null;

/** Calendar months in UTC; the 31st becomes the last day of a shorter month. */
export function addMonths(date, months) {
  const result = new Date(date);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const last = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, last));
  return result;
}

/**
 * State of a subscription from its periods in the order they were granted. A period granted before the current
 * end starts at that end; one granted later starts when it was granted. "Forever" wins over everything.
 * `until` of a finished subscription is the day it ended.
 * @param {{plan: string, months: number|null, granted_at: Date}[]} periods without the revoked ones
 * @returns {{active: boolean, plan: string|null, until: Date|null, forever: boolean}}
 */
export function subscription(periods, now = new Date()) {
  const forever = periods.find((period) => period.months === null);
  if (forever) return { active: true, plan: forever.plan, until: null, forever: true };
  let anchor = null; // start of the current unbroken run; its months are added at once, so Jan 31 + 1 + 1 = Mar 31
  let months = 0;
  let end = null;
  let plan = null;
  for (const period of periods) {
    if (end === null || period.granted_at > end) {
      anchor = period.granted_at;
      months = 0;
    }
    months += period.months;
    end = addMonths(anchor, months);
    // The first period that has not ended. Its start is not compared: the database clock may be a little ahead.
    if (plan === null && now < end) plan = period.plan;
  }
  return { active: end !== null && now < end, plan, until: end, forever: false };
}
