// Subscription of the signed-in account (server/src/routes/plus.js) as signals, plus price helpers.
// Nothing on the site is closed without a subscription. A view that needs the state calls ensurePlus() and reads
// `plus` / `isPlus`; both are empty while signed out, offline or on a site without a server.
import { computed, signal } from '@preact/signals';
import { api, ApiError, detectServer, serverAvailable } from './api.js';
import { user } from './store.js';

// Kept with the account it belongs to, so after switching accounts nobody sees another person's subscription.
const held = signal(null);

/** { active, plan, until, forever, orders } or null when it is not loaded. */
export const plus = computed(() => (held.value && held.value.account === user.value?.id ? held.value.state : null));

export const subscriptionActive = (state, now = Date.now()) =>
  Boolean(state && (state.forever || (state.active && Date.parse(state.until) > now)));

export const isPlus = computed(() => subscriptionActive(plus.value));

let writes = 0;
/** Keeps the answer unless the account changed meanwhile, or a read was overtaken by a newer change. */
async function keep(call, { write = false } = {}) {
  const account = user.peek()?.id;
  const before = writes;
  const state = await call(account);
  if (write) writes += 1;
  if (account !== undefined && user.peek()?.id === account && (write || writes === before)) held.value = { account, state };
  return state;
}

export const refreshPlus = () => keep(() => api.get('/api/plus'));

let loading = null;
/** Loads the state once per account; never throws (null when it is unknown). */
export function ensurePlus() {
  const account = user.peek()?.id;
  if (account === undefined) return Promise.resolve(null);
  if (plus.peek()) return Promise.resolve(plus.peek());
  if (loading?.account !== account) {
    const run = refreshPlus().catch(() => null).finally(() => { if (loading?.run === run) loading = null; });
    loading = { account, run };
  }
  return loading.run;
}

/** { currency, payments, plans } from the server: prices live only there. */
export async function loadPlans() {
  if (!serverAvailable.peek() && !(await detectServer({ force: true }))) {
    throw new ApiError('no_server', 'Подписка работает только на сайте с сервером. Проверь соединение и попробуй ещё раз.');
  }
  return api.get('/api/plans');
}

export const activatePromo = (code) => keep(() => api.post('/api/plus/promo', { code }), { write: true });

/** Makes (or returns the open) order for a plan and puts it first in `plus.value.orders`. */
export async function createOrder(plan) {
  let order = null;
  await keep(async () => {
    order = await api.post('/api/plus/orders', { plan });
    const state = plus.peek() ?? (await api.get('/api/plus'));
    return { ...state, orders: [order, ...state.orders.filter((o) => o.number !== order.number)] };
  }, { write: true });
  return order;
}

// ------------------------------------------------------------------ prices and dates

/** 3900 → «39 BYN», 992 → «9,92 BYN». */
export function formatMoney(kopecks, currency = 'BYN') {
  const rest = kopecks % 100;
  const whole = String((kopecks - rest) / 100).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
  return `${whole}${rest ? `,${String(rest).padStart(2, '0')}` : ''}\u00a0${currency}`;
}

/** Whole percent, rounded down so the page never promises more than the real discount. */
export const discount = (plan) =>
  (plan.oldPrice > plan.price ? Math.floor(((plan.oldPrice - plan.price) * 100) / plan.oldPrice) : 0);

/** Price of one month of a longer plan in kopecks, rounded up; null for one month and for "forever". */
export const perMonth = (plan) => (plan.months > 1 ? Math.ceil(plan.price / plan.months) : null);

/** «24 марта 2027» */
export const formatDate = (iso) =>
  new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/\s*г\.$/, '');

/** «Подписка действует до 24 марта 2027.» */
export function statusText(state) {
  if (state.forever) return 'Бессрочная подписка включена.';
  if (subscriptionActive(state)) return `Подписка действует до ${formatDate(state.until)}.`;
  return state.until ? `Подписка закончилась ${formatDate(state.until)}.` : 'Подписки пока нет.';
}
