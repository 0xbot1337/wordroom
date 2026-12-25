// The line that tells a guest where the progress lives.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { serverAvailable } from '../src/lib/api.js';
import { createStorage } from '../src/lib/storage.js';
import * as store from '../src/lib/store.js';
import { GuestNote } from '../src/components/GuestNote.jsx';

let root;
beforeEach(async () => {
  store.__resetStore({ storage: createStorage({ memory: true }) });
  await store.load();
  root = document.body.appendChild(document.createElement('div'));
});
afterEach(() => { render(null, root); root.remove(); serverAvailable.value = null; });
const show = () => act(() => { render(<GuestNote />, root); });

describe('GuestNote', () => {
  it('is shown to a guest until closed', async () => {
    serverAvailable.value = true;
    await show();
    expect(root.querySelector('a').getAttribute('href')).toBe('#/account');
    await act(() => root.querySelector('button').click());
    expect(root.textContent).toBe('');
    expect(store.settings.value.guestNote).toBe(true);
  });
  it('is not shown without a server or to a learner with an account', async () => {
    serverAvailable.value = false;
    await show();
    expect(root.textContent).toBe('');
    serverAvailable.value = true;
    await act(() => store.setAuth({ token: 't', user: { id: 7, email: 'a@example.com', name: 'А' } }));
    expect(root.textContent).toBe('');
  });
});
