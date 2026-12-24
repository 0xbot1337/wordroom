// Subscription: price helpers, the shared signal, the /plus page and the admin tab.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'preact';
import { createStorage } from '../src/lib/storage.js';
import * as store from '../src/lib/store.js';
import { serverAvailable } from '../src/lib/api.js';
import {
  createOrder, discount, ensurePlus, formatDate, formatMoney, isPlus, perMonth, plus, refreshPlus, statusText, subscriptionActive,
} from '../src/lib/plus.js';
import Plus from '../src/views/plus/Plus.jsx';
import Plans from '../src/views/admin/Plans.jsx';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeout = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (fn()) return;
    await tick(10);
  }
  throw new Error(`condition not met: ${fn}\n${document.body.textContent.slice(0, 900)}`);
}

// The price list of server/src/plans.js as GET /api/plans sends it.
const PLANS = [
  { id: 'month', title: '1 месяц', months: 1, price: 1500, oldPrice: 4500 },
  { id: 'months3', title: '3 месяца', months: 3, price: 3900, oldPrice: 13500 },
  { id: 'months6', title: '6 месяцев', months: 6, price: 6900, oldPrice: 27000 },
  { id: 'year', title: '12 месяцев', months: 12, price: 11900, oldPrice: 54000 },
  { id: 'forever', title: 'Навсегда', months: null, price: 24900, oldPrice: null },
];
const NONE = { active: false, plan: null, until: null, forever: false, orders: [] };
const FOREVER = { active: true, plan: 'forever', until: null, forever: true, orders: [] };
const later = new Date(Date.now() + 40 * 86_400_000).toISOString();
const ACTIVE = { active: true, plan: 'month', until: later, forever: false, orders: [] };
const PATH = 'Система «Расчёт» (ЕРИП) > Образование > Wordroom';
const ORDER = {
  number: '1234567890', plan: 'months3', amount: 3900, currency: 'BYN', state: 'pending', createdAt: new Date().toISOString(), paidAt: null,
  pay: { path: PATH, url: null, manual: true },
};
const text = (el) => el.textContent.replace(/\u00a0/g, ' ');
const signIn = (id = 7) => store.setAuth({ token: `t${id}`, user: { id, email: `u${id}@example.com`, name: '' } });

let root;
let calls;
let answers;
/** answers['GET /api/plus'] = body | () => body | [status, body] */
const serve = (map) => Object.assign(answers, map);
const sent = (key) => calls.filter((c) => c.key === key);

beforeEach(async () => {
  store.__resetStore({ storage: createStorage({ memory: true }) });
  await store.load();
  serverAvailable.value = true;
  calls = [];
  answers = { 'GET /api/plans': { currency: 'BYN', payments: false, plans: PLANS }, 'GET /api/plus': NONE };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts = {}) => {
    const key = `${opts.method} ${String(url)}`;
    calls.push({ key, body: opts.body && JSON.parse(opts.body), auth: opts.headers?.Authorization });
    let answer = answers[key];
    if (typeof answer === 'function') answer = await answer();
    const [status, body] = Array.isArray(answer) ? answer : [answer ? 200 : 404, answer ?? { error: { code: 'not_found', message: `нет ${key}` } }];
    return { ok: status < 400, status, headers: { get: () => 'application/json' }, json: async () => body };
  });
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  document.body.innerHTML = '';
  serverAvailable.value = null;
  vi.restoreAllMocks();
});

const button = (label, where = root) => [...where.querySelectorAll('button, a.btn')].find((b) => text(b).includes(label));
const type = (input, value) => {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
};
const submit = (form) => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

describe('price helpers', () => {
  it('formats money, discounts and the price per month without flattering numbers', () => {
    expect([1500, 992, 2405, 123456700].map((k) => formatMoney(k).replace(/\u00a0/g, ' '))).toEqual(['15 BYN', '9,92 BYN', '24,05 BYN', '1 234 567 BYN']);
    expect(PLANS.map(discount)).toEqual([66, 71, 74, 77, 0]);
    expect(discount({ price: 700, oldPrice: 10000 })).toBe(93);
    expect(PLANS.map(perMonth)).toEqual([null, 1300, 1150, 992, null]);
    expect(formatDate('2027-03-24T12:00:00Z')).toBe('24 марта 2027');
  });

  it('describes the state', () => {
    expect(statusText(NONE)).toBe('Подписки пока нет.');
    expect(statusText(FOREVER)).toMatch('Бессрочная');
    expect(statusText(ACTIVE)).toMatch('действует до');
    expect(statusText({ ...NONE, until: '2026-01-05T12:00:00Z' })).toBe('Подписка закончилась 5 января 2026.');
    expect(subscriptionActive({ ...ACTIVE, until: '2020-01-01T00:00:00Z' })).toBe(false);
    expect(subscriptionActive(null)).toBe(false);
  });
});

describe('the shared signal', () => {
  it('belongs to one account and is loaded once', async () => {
    expect(await ensurePlus()).toBe(null);
    expect(calls).toHaveLength(0);
    signIn(1);
    serve({ 'GET /api/plus': FOREVER });
    await Promise.all([ensurePlus(), ensurePlus()]);
    await ensurePlus();
    expect(sent('GET /api/plus')).toHaveLength(1);
    expect(isPlus.value).toBe(true);
    signIn(2);
    expect(plus.value).toBe(null);
    expect(isPlus.value).toBe(false);
  });

  it('drops an answer that comes after the account has changed or after a newer change', async () => {
    let release;
    signIn(1);
    serve({ 'GET /api/plus': () => new Promise((r) => { release = () => r(FOREVER); }) });
    const slow = refreshPlus();
    await until(() => release);
    signIn(2);
    release();
    await slow;
    expect(plus.value).toBe(null);

    release = null;
    const stale = refreshPlus();
    await until(() => release);
    const finish = release;
    serve({ 'GET /api/plus': NONE, 'POST /api/plus/orders': ORDER });
    await createOrder('months3');
    finish();
    await stale;
    expect(plus.value.orders.map((o) => o.number)).toEqual([ORDER.number]);
    expect(plus.value.forever).toBe(false);
  });

  it('stays empty without a server', async () => {
    signIn(1);
    serve({ 'GET /api/plus': [500, { error: { code: 'internal', message: 'Ошибка' } }] });
    expect(await ensurePlus()).toBe(null);
    expect(isPlus.value).toBe(false);
  });
});

describe('/plus', () => {
  const open = async () => {
    render(<Plus />, root);
    await until(() => root.querySelectorAll('.plus-plan').length === 5);
  };

  it('a guest sees honest copy, prices and the way to sign in', async () => {
    await open();
    expect(root.querySelector('h1').textContent).toBe('Подписка');
    const page = text(root);
    expect(page).toContain('весь сайт открыт и без подписки');
    expect(page).toContain('Оплата откроется позже. Сейчас подписку можно включить промокодом.');
    expect(button('Войти').getAttribute('href')).toBe('#/account');
    expect(root.querySelector('form')).toBeNull();
    expect(sent('GET /api/plus')).toHaveLength(0);
    const [month, months3, , year, forever] = [...root.querySelectorAll('.plus-plan')];
    expect(text(months3)).toContain('39 BYN');
    expect(months3.querySelector('s').textContent.replace(/\u00a0/g, ' ')).toBe('135 BYN');
    expect(text(months3)).toContain('скидка −71 %');
    expect(text(months3)).toContain('13 BYN в месяц');
    expect(text(year)).toContain('≈ 9,92 BYN в месяц');
    expect(text(month)).not.toContain('в месяц');
    expect(forever.querySelector('s')).toBeNull();
    expect(button('Оформить')).toBeUndefined();
  });

  it('explains a site without a server', async () => {
    serverAvailable.value = false;
    render(<Plus />, root);
    await until(() => text(root).includes('Подписка работает только на сайте с сервером'));
    expect(button('Попробовать ещё раз')).toBeTruthy();
  });

  it('activates a promo code and reports errors at the field', async () => {
    signIn();
    await open();
    await until(() => root.querySelector('form') && text(root).includes('Подписки пока нет.'));
    const form = root.querySelector('form');
    const input = form.elements.promo;
    expect(root.querySelector(`label[for="${input.id}"]`).textContent).toBe('Промокод');
    submit(form);
    await until(() => text(form).includes('Введи промокод.'));
    expect(sent('POST /api/plus/promo')).toHaveLength(0);

    serve({ 'POST /api/plus/promo': [400, { error: { code: 'promo_invalid', message: 'Этот код не подходит.' } }] });
    type(input, 'aaaa-bbbb-cccc');
    await tick(20);
    submit(form);
    await until(() => text(form).includes('Этот код не подходит.'));
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.value).toBe('aaaa-bbbb-cccc');

    serve({ 'POST /api/plus/promo': ACTIVE });
    type(input, 'ABCD-EFGH-2345');
    await tick(20);
    submit(form);
    await until(() => text(form).includes('Код принят. Подписка действует до'));
    expect(sent('POST /api/plus/promo').at(-1)).toMatchObject({ body: { code: 'ABCD-EFGH-2345' }, auth: 'Bearer t7' });
    expect(input.value).toBe('');
    expect(isPlus.value).toBe(true);
    expect(text(root.querySelector('.plus-status'))).toContain('действует до');
  });

  it('makes an order, shows how to pay it and follows its state', async () => {
    signIn();
    serve({ 'GET /api/plans': { currency: 'BYN', payments: true, plans: PLANS }, 'POST /api/plus/orders': ORDER });
    await open();
    await until(() => button('Оформить'));
    expect(text(root)).not.toContain('Оплата откроется позже');
    expect(text(root)).toContain('После оформления здесь появятся номер заказа и шаги оплаты.');
    root.querySelector('[aria-label="Оформить: 3 месяца"]').click();
    await until(() => root.querySelector('.plus-order'));
    expect(sent('POST /api/plus/orders')[0].body).toEqual({ plan: 'months3' });
    const card = root.querySelector('.plus-order');
    for (const part of ['3 месяца, 39 BYN', 'Ждёт оплаты', PATH, '1234567890', 'сверяет владелец сайта']) expect(text(card)).toContain(part);
    await until(() => document.activeElement === card.querySelector('h3'));

    const write = vi.fn(async () => {});
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText: write } }));
    button('Скопировать номер', card).click();
    await until(() => text(card).includes('Скопировано'));
    expect(write).toHaveBeenCalledWith('1234567890');
    vi.unstubAllGlobals();

    serve({ 'GET /api/plus': { ...ACTIVE, orders: [{ ...ORDER, pay: undefined, state: 'paid', paidAt: '2026-12-24T10:00:00Z' }] } });
    button('Проверить оплату', card).click();
    await until(() => text(root).includes('Оплачен 24 декабря 2026'));
    expect(root.querySelector('.plus-order')).toBeNull();
    expect(button('Продлить')).toBeTruthy();
  });

  it('says why an order was not made', async () => {
    signIn();
    serve({
      'GET /api/plans': { currency: 'BYN', payments: true, plans: PLANS },
      'POST /api/plus/orders': [503, { error: { code: 'payments_off', message: 'Оплата пока не открыта.' } }],
    });
    await open();
    await until(() => button('Оформить'));
    button('Оформить').click();
    await until(() => root.querySelector('[role="alert"]'));
    expect(text(root.querySelector('[role="alert"]'))).toBe('Оплата пока не открыта.');
  });

  it('offers nothing to buy to a forever subscriber, and no payment steps while payments are closed', async () => {
    signIn();
    serve({ 'GET /api/plans': { currency: 'BYN', payments: true, plans: PLANS }, 'GET /api/plus': FOREVER });
    await open();
    await until(() => text(root).includes('Бессрочная подписка включена.'));
    expect(button('Продлить')).toBeUndefined();
    expect(root.querySelector('form')).toBeNull();
    render(null, root);
    const { pay, ...closed } = ORDER;
    serve({ 'GET /api/plus': { ...NONE, orders: [closed] } });
    await open();
    await until(() => text(root).includes('Сейчас его нельзя оплатить.'));
    expect(text(root)).not.toContain('Как оплатить');
    expect(pay.manual && button('Скопировать номер')).toBeUndefined();
    render(null, root);
    serve({ 'GET /api/plus': { ...FOREVER, orders: [closed] } });
    await open();
    await until(() => text(root).includes('платить по нему не нужно'));
    expect(text(root)).not.toContain('Ждёт оплаты');
  });

  it('answers a "forever" code although the form goes away', async () => {
    signIn();
    await open();
    await until(() => root.querySelector('form'));
    serve({ 'POST /api/plus/promo': FOREVER });
    type(root.querySelector('form').elements.promo, 'ABCD-EFGH-2345');
    await tick(20);
    submit(root.querySelector('form'));
    await until(() => text(root).includes('Код принят. Бессрочная подписка включена.'));
    expect(root.querySelector('form')).toBeNull();
    await until(() => document.activeElement?.textContent.includes('Код принят.'));
  });
});

describe('admin tab', () => {
  const BATCH = {
    id: 3, plan: 'month', uses: 2, expires: null, expired: false, note: 'Группа B1', created: '2026-12-24T10:00:00Z',
    codes: [
      { id: 11, code: 'AAAA-BBBB-CCCC', used: 1, disabled: false, accounts: [42] },
      { id: 12, code: 'DDDD-EEEE-FFFF', used: 0, disabled: true, accounts: [] },
    ],
  };
  const open = async (fail = vi.fn()) => {
    render(<Plans fail={fail} />, root);
    await until(() => root.querySelector('h2'));
    return fail;
  };
  const dialog = () => document.querySelector('[role="alertdialog"]');

  it('creates codes, lists them with usage and disables one after a confirmation', async () => {
    serve({
      'GET /api/admin/plus/promo?page=0': { batches: [BATCH], more: false },
      'POST /api/admin/plus/promo': { batch: 4, codes: ['GGGG-HHHH-JJJJ'] },
      'POST /api/admin/plus/promo/disable': { ok: true },
    });
    await open();
    await until(() => text(root).includes('AAAA-BBBB-CCCC'));
    for (const part of ['Активаций 1 из 4', 'Группа B1', 'аккаунты: № 42', 'Отключён.']) expect(text(root)).toContain(part);
    expect(root.querySelector('[aria-label="Скопировать DDDD-EEEE-FFFF"]')).toBeNull();

    const form = root.querySelector('form');
    form.elements.plan.value = 'year';
    form.elements.count.value = '5';
    form.elements.expires.value = '2027-01-31';
    submit(form);
    await until(() => text(root).includes('Новых кодов: 1'));
    const { body } = sent('POST /api/admin/plus/promo')[0];
    expect(body).toMatchObject({ plan: 'year', count: 5, uses: 1, note: '' });
    expect(new Date(body.expires)).toEqual(new Date(2027, 0, 31, 23, 59, 59));

    root.querySelector('[aria-label="Отключить AAAA-BBBB-CCCC"]').click();
    await until(dialog);
    expect(sent('POST /api/admin/plus/promo/disable')).toHaveLength(0);
    button('Отключить код', dialog()).click();
    await until(() => sent('POST /api/admin/plus/promo/disable').length);
    expect(sent('POST /api/admin/plus/promo/disable')[0].body).toEqual({ code: '11' });
  });

  it('confirms an order by hand and shows payments that need attention', async () => {
    serve({
      'GET /api/admin/plus/promo?page=0': { batches: [], more: false },
      'GET /api/admin/plus/orders?state=pending&page=0': {
        orders: [{ id: 5, number: '1234567890', plan: 'months3', amount: 3900, currency: 'BYN', state: 'pending', created: '2026-12-24T10:00:00Z', paid: null, account: 42, name: 'Аня', email: 'a@example.com' }],
        more: false,
        problems: [{ payment: 'p-9', number: '1', amount: 100, currency: 'BYN', result: 'unknown_order', created: '2026-12-24T10:00:00Z' }],
      },
      'POST /api/admin/plus/orders': { state: 'paid' },
    });
    await open();
    button('Заказы').click();
    await until(() => text(root).includes('Заказ 1234567890'));
    expect(text(root)).toContain('заказа с таким номером нет');
    button('Подтвердить оплату').click();
    await until(dialog);
    expect(text(dialog())).toContain('пришло ровно 39 BYN');
    button('Подтвердить оплату', dialog()).click();
    await until(() => sent('POST /api/admin/plus/orders').length);
    expect(sent('POST /api/admin/plus/orders')[0].body).toEqual({ id: '5', action: 'confirm' });
  });

  it('grants a subscription by account number and passes errors to the panel', async () => {
    const view = { id: 42, name: 'Аня', email: null, ...NONE, periods: [] };
    serve({
      'GET /api/admin/plus/promo?page=0': { batches: [], more: false },
      'GET /api/admin/plus/account?id=42': view,
      'POST /api/admin/plus/grant': { ...view, ...FOREVER, periods: [{ plan: 'forever', source: 'grant', granted: '2026-12-24T10:00:00Z', revoked: null, code: null, number: null }] },
    });
    const fail = await open();
    button('Аккаунт').click();
    await until(() => root.querySelector('[name="id"]'));
    root.querySelector('[name="id"]').value = '42';
    submit(root.querySelector('form'));
    await until(() => text(root).includes('№ 42 Аня'));
    root.querySelector('[name="plan"]').value = 'forever';
    submit(root.querySelector('[name="plan"]').closest('form'));
    await until(() => text(root).includes('Бессрочная подписка включена.'));
    expect(sent('POST /api/admin/plus/grant')[0].body).toEqual({ account: '42', plan: 'forever' });
    expect(text(root)).toContain('Навсегда, выдана вручную');
    expect(fail).not.toHaveBeenCalled();

    root.querySelector('[name="id"]').value = '43';
    submit(root.querySelector('form'));
    await until(() => fail.mock.calls.length);
    expect(fail.mock.calls[0][0].status).toBe(404);
  });
});
