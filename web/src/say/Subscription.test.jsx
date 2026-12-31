import { afterEach, beforeEach, expect, it } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { PLANS, CURRENCY } from '../../../server/src/plans.js';
import { formatMoney } from '../lib/plus.js';
import { createStorage } from '../lib/storage.js';
import * as store from '../lib/store.js';
import { installPreview } from './preview.js';
import Subscription from './Subscription.jsx';

let root;
beforeEach(async () => {
  store.__resetStore({ storage: createStorage({ memory: true }) });
  await store.load();
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});

it('opens the standalone subscription page without the profile menus, including on direct visits', async () => {
  const routes = [{path:'/'}, {path:'/plus'}, {path:'/account'}];
  installPreview(routes);
  const subscription = routes.find(r => r.path === '/plus');
  expect(subscription.meta.bare).toBe(true);
  expect((await subscription.load()).default).toBe(Subscription);
  expect(routes.find(r => r.path === '/account').meta).toBeUndefined();
  await act(() => { render(<Subscription/>,root); });
  expect(root.querySelector('h1').textContent).toBe('Подписка');
  expect(root.querySelector('.sp-back').getAttribute('href')).toBe('#/');
  expect(root.querySelector('nav,.sections,.rail,.tabbar')).toBeNull();
  expect(root.querySelector('.sd-theme')).toBeTruthy();
});

it('updates the pass and total for every published term without starting checkout', async () => {
  await act(() => { render(<Subscription/>,root); });
  const options = root.querySelectorAll('input[type=radio]');
  expect(options).toHaveLength(PLANS.length);
  expect(options[0].checked).toBe(true);
  for (const [index, plan] of PLANS.entries()) {
    await act(() => options[index].click());
    expect(root.querySelectorAll('input:checked')).toHaveLength(1);
    expect(root.querySelector('.sp-term').textContent).toBe(plan.title);
    expect(root.querySelector('[role=status] strong').textContent).toBe(formatMoney(plan.price,CURRENCY));
  }
  expect(root.querySelector('form')).toBeNull();
  expect(root.textContent).toContain('оплата отключена');
  expect(root.querySelector('details summary')).toBeTruthy();
});
