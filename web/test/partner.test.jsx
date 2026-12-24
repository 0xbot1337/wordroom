// Invitations of partner tutors: the ?ref= link, joining after sign-in, the tutor's page, amounts in the admin panel.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';

const calls = [];
let answer = async () => ({});
vi.mock('../src/lib/api.js', async (original) => {
  const real = await original();
  return { ...real, api: { ...real.api, get: (path) => { calls.push(path); return answer(path); }, post: (path, body) => { calls.push([path, body]); return answer(path, body); } } };
});
const { ApiError } = await import('../src/lib/api.js');
const { captureInvite, inviteCode, inviteLink, joinInvite, forgetInvite } = await import('../src/lib/referral.js');
const { toKopecks } = await import('../src/views/admin/Partners.jsx');
const { default: Partner } = await import('../src/views/partner/Partner.jsx');
const store = await import('../src/lib/store.js');

const at = (search) => ({ search, pathname: '/', hash: '#/', origin: 'https://wordroom.by' });

beforeEach(() => { calls.length = 0; localStorage.clear(); forgetInvite(); });

describe('invitation link', () => {
  it('is remembered and taken out of the address', () => {
    const replace = vi.spyOn(history, 'replaceState').mockImplementation(() => {});
    captureInvite(at('?ref=abcd2345&x=1'));
    expect(replace).toHaveBeenCalledWith(history.state, '', '/?x=1#/');
    expect(inviteCode.value).toBe('abcd2345');
    captureInvite(at(''));
    expect(inviteCode.value).toBe('abcd2345');
    captureInvite(at('?ref=<script>'));
    expect(inviteCode.value).toBe('abcd2345');
    replace.mockRestore();
    expect(inviteLink('abcd2345', 'https://wordroom.by')).toBe('https://wordroom.by/?ref=abcd2345');
  });

  it('joins once; a refusal ends it, a broken connection does not', async () => {
    inviteCode.value = 'abcd2345';
    answer = async () => { throw new ApiError('network', 'нет сети', 0); };
    expect(await joinInvite()).toBeNull();
    expect(inviteCode.value).toBe('abcd2345');
    answer = async () => { throw new ApiError('not_new', 'старый аккаунт', 409); };
    expect(await joinInvite()).toBeNull();
    expect(inviteCode.value).toBeNull();
    inviteCode.value = 'abcd2345';
    answer = async () => ({ name: 'Анна' });
    expect(await joinInvite()).toBe('Анна');
    expect(calls.at(-1)).toEqual(['/api/partner/join', { code: 'abcd2345' }]);
    expect(inviteCode.value).toBeNull();
  });
});

it('reads sums typed by the owner', () => {
  expect(['12,50', '7', '0.05', 'abc', '1,234', ''].map(toKopecks)).toEqual([1250, 700, 5, null, null, null]);
});

describe('the tutor page', () => {
  let root;
  beforeEach(() => { root = document.createElement('div'); document.body.append(root); });
  afterEach(() => { render(null, root); root.remove(); store.setAuth?.(null); });
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });

  it('asks a guest to sign in', () => {
    act(() => render(<Partner />, root));
    expect(root.textContent).toContain('Сначала войди');
    expect(calls).toEqual([]);
  });

  it('shows the link and the sums', async () => {
    answer = async () => ({ percent: 10, currency: 'BYN', invitedBy: null, partner: {
      state: 'active', name: 'Анна', about: '', since: '2026-12-01', code: 'abcd2345', invited: 3, buyers: 1, earned: 150, paid: 0, balance: 150,
      rewards: [{ at: '2026-12-20T10:00:00Z', plan: 'month', price: 1500, percent: 10, amount: 150, cancelled: false }], payouts: [] } });
    store.setAuth({ token: 't', user: { id: 7, name: 'Анна' } });
    act(() => render(<Partner />, root));
    await settle();
    expect(root.textContent).toContain('/?ref=abcd2345');
    expect(root.textContent.replace(/\u00a0/g, ' ')).toContain('1,50 BYN');
  });
});
