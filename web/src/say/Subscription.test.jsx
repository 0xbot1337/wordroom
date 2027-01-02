import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { formatMoney } from '../lib/plus.js';
import { PRESETS, withPreset } from '../lib/looks.js';
import { serverAvailable } from '../lib/api.js';
import { createStorage } from '../lib/storage.js';
import * as store from '../lib/store.js';
import { loaderOf, routes } from '../routes.js';
import StockPlus from '../views/plus/Plus.jsx';
import Subscription from './Subscription.jsx';

// The price list as GET /api/plans sends it: the page never has prices of its own.
const PLANS = [
  { id: 'month', title: '1 месяц', months: 1, price: 1500, oldPrice: 4500 },
  { id: 'year', title: '12 месяцев', months: 12, price: 11900, oldPrice: 54000 },
  { id: 'forever', title: 'Навсегда', months: null, price: 24950, oldPrice: null },
];
const NONE = { active: false, plan: null, until: null, forever: false, orders: [] };
const ORDER = { number: '1234567890', plan: 'year', amount: 11900, currency: 'BYN', state: 'pending', createdAt: new Date().toISOString(), paidAt: null, pay: { path: 'ЕРИП > Wordroom', url: null, manual: true } };
const plain = el => el.textContent.replace(/\u00a0/g, ' ');

let root, answers, calls;
beforeEach(async () => {
  store.__resetStore({ storage: createStorage({ memory: true }) });
  await store.load();
  serverAvailable.value = true;
  calls = [];
  answers = { 'GET /api/plans': { currency: 'BYN', payments: false, plans: PLANS }, 'GET /api/plus': NONE };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts = {}) => {
    const key = `${opts.method} ${url}`, body = answers[key];
    calls.push([key, opts.body && JSON.parse(opts.body)]);
    return { ok: Boolean(body), status: body ? 200 : 404, headers: { get: () => 'application/json' }, json: async () => body ?? { error: { code: 'not_found', message: 'нет' } } };
  });
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
  serverAvailable.value = null;
});
const show = async () => {
  await act(() => { render(<Subscription/>, root); });
  await vi.waitFor(() => expect(root.querySelectorAll('input[type=radio]')).toHaveLength(PLANS.length));
};
const signIn = () => store.setAuth({ token: 't', user: { id: 7, email: 'u7@example.com', name: '' } });
const button = label => [...root.querySelectorAll('button')].find(b => plain(b).includes(label));

it('opens on /plus only with its style, inside the common shell', async () => {
  const plus = routes.find(r => r.path === '/plus');
  expect((await loaderOf(plus)()).default).toBe(StockPlus);
  store.updateSettings(withPreset(store.settings.peek(), PRESETS.find(p => p.id === 'v2')));
  expect((await loaderOf(plus)()).default).toBe(Subscription);
  await show();
  expect(root.querySelector('h1').textContent).toBe('Подписка');
  expect(root.querySelector('header,nav,.sections,.rail,.tabbar,.sd-theme')).toBeNull();
  expect(root.textContent).not.toMatch(/Say by Day|тестов/i);
});

it('updates the pass and the total for every term of the server; closed payments have no order button', async () => {
  await show();
  const options = root.querySelectorAll('input[type=radio]');
  expect(options[0].checked).toBe(true);
  for (const [index, plan] of PLANS.entries()) {
    await act(() => options[index].click());
    expect(root.querySelectorAll('input:checked')).toHaveLength(1);
    expect(root.querySelector('.sp-term').textContent).toBe(plan.title);
    expect(root.querySelector('.sp-summary strong').textContent).toBe(formatMoney(plan.price, 'BYN'));
  }
  expect(plain(root)).toContain('Оплата откроется позже');
  expect(plain(root)).toContain('Сначала войди');
  expect(button('Оформить')).toBeUndefined();
  expect(options[0].getAttribute('aria-label')).toContain('скидка 66 %');
  expect(root.querySelector('details summary')).toBeTruthy();
  expect(root.querySelector('a[href="#/partner"]')).toBeTruthy();
});

it('orders the chosen term and shows how to pay, with the promo code still there', async () => {
  signIn();
  answers['GET /api/plans'] = { currency: 'BYN', payments: true, plans: PLANS };
  await show();
  await vi.waitFor(() => expect(button('Оформить')).toBeTruthy());
  await act(() => root.querySelectorAll('input[type=radio]')[1].click());
  answers['POST /api/plus/orders'] = ORDER;
  answers['GET /api/plus'] = { ...NONE, orders: [ORDER] };
  await act(() => button('Оформить').click());
  await vi.waitFor(() => expect(root.querySelector('.plus-order')).toBeTruthy());
  expect(calls.find(([key]) => key === 'POST /api/plus/orders')[1]).toEqual({ plan: 'year' });
  expect(plain(root)).toContain('Как оплатить через ЕРИП');
  expect(root.querySelector('input[name=promo]')).toBeTruthy();
});

it('offers nothing to buy to a learner with an endless subscription and shows a failure of the server', async () => {
  signIn();
  answers['GET /api/plans'] = { currency: 'BYN', payments: true, plans: PLANS };
  answers['GET /api/plus'] = { ...NONE, active: true, plan: 'forever', forever: true };
  await show();
  await vi.waitFor(() => expect(plain(root)).toContain('бессрочная'));
  expect(button('Оформить') ?? button('Продлить')).toBeUndefined();
  await act(() => { render(null, root); });
  delete answers['GET /api/plans'];
  await act(() => { render(<Subscription/>, root); });
  await vi.waitFor(() => expect(button('Попробовать') ?? button('Повторить')).toBeTruthy());
  expect(root.querySelector('input[type=radio]')).toBeNull();
});
