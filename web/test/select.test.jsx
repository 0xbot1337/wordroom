// Custom Select: listbox popover, keyboard, typeahead, <option>/<optgroup> children.
import { describe, it, expect, afterEach } from 'vitest';
import { render } from 'preact';
import { useState } from 'preact/hooks';
import { Select, Field } from '../src/components/index.js';
import { buildRows, stepIndex, edgeIndex, typeaheadIndex } from '../src/components/Select.jsx';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
const listbox = () => document.querySelector('[role="listbox"]');

const OPTS = [
  { value: 'a', label: 'Apple' },
  { value: 'b', label: 'Banana', disabled: true },
  { value: 'c', label: 'Cherry' },
  { value: 'd', label: 'Citrus' },
];

describe('Select helpers', () => {
  const rows = buildRows(OPTS);
  it('skips disabled options when stepping', () => {
    expect(stepIndex(rows, 0, 1)).toBe(2);
    expect(stepIndex(rows, 2, -1)).toBe(0);
    expect(stepIndex(rows, 3, 1)).toBe(3);
    expect(edgeIndex(rows, 1)).toBe(0);
    expect(edgeIndex(rows, -1)).toBe(3);
  });
  it('typeahead cycles through matches', () => {
    expect(typeaheadIndex(rows, 'c', 0)).toBe(2);
    expect(typeaheadIndex(rows, 'c', 2)).toBe(3);
    expect(typeaheadIndex(rows, 'ci', 2)).toBe(3);
    expect(typeaheadIndex(rows, 'b', 0)).toBe(-1); // disabled
  });
});

describe('Select', () => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  afterEach(() => { render(null, root); });

  function Demo({ onValue, children, options = OPTS }) {
    const [v, setV] = useState('a');
    return (
      <Field label="Фрукт">
        <Select value={v} onChange={(x) => { setV(x); onValue?.(x); }} options={children ? undefined : options}>{children}</Select>
      </Field>
    );
  }

  it('is labelled by the field and shows the current label', async () => {
    render(<Demo />, root);
    await tick();
    const btn = root.querySelector('.select__control');
    expect(btn.getAttribute('role')).toBe('combobox');
    expect(root.querySelector(`label[for="${btn.id}"]`).textContent).toContain('Фрукт');
    expect(btn.textContent).toBe('Apple');
    expect(btn.getAttribute('aria-expanded')).toBe('false');
  });

  it('opens with the mouse and picks an option', async () => {
    const seen = [];
    render(<Demo onValue={(x) => seen.push(x)} />, root);
    await tick();
    const btn = root.querySelector('.select__control');
    btn.click();
    await tick();
    expect(listbox()).not.toBeNull();
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    const opts = [...listbox().querySelectorAll('[role="option"]')];
    expect(opts.map((o) => o.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false', 'false']);
    expect(opts[1].getAttribute('aria-disabled')).toBe('true');
    opts[1].click(); // disabled: ignored
    await tick();
    expect(listbox()).not.toBeNull();
    opts[2].click();
    await tick();
    expect(seen).toEqual(['c']);
    expect(listbox()).toBeNull();
    expect(btn.textContent).toBe('Cherry');
    expect(document.activeElement).toBe(btn);
  });

  it('works from the keyboard: arrows, Home/End, typeahead, Enter, Esc', async () => {
    const seen = [];
    render(<Demo onValue={(x) => seen.push(x)} />, root);
    await tick();
    const btn = root.querySelector('.select__control');
    btn.focus();
    key(btn, 'ArrowDown');
    await tick();
    expect(listbox()).not.toBeNull();
    key(btn, 'ArrowDown'); // skips disabled Banana
    await tick();
    expect(btn.getAttribute('aria-activedescendant')).toBe(listbox().querySelectorAll('[role="option"]')[2].id);
    key(btn, 'End');
    await tick();
    expect(btn.getAttribute('aria-activedescendant')).toBe(listbox().querySelectorAll('[role="option"]')[3].id);
    key(btn, 'Home');
    key(btn, 'c'); // typeahead from Apple → Cherry
    await tick();
    key(btn, 'Enter');
    await tick();
    expect(seen).toEqual(['c']);
    expect(listbox()).toBeNull();

    key(btn, ' ');
    await tick();
    expect(listbox()).not.toBeNull();
    key(btn, 'Escape');
    await tick();
    expect(listbox()).toBeNull();
    expect(seen).toEqual(['c']);
  });

  it('accepts <option> and <optgroup> children', async () => {
    render(
      <Demo>
        <optgroup label="Красные"><option value="a">Яблоко</option></optgroup>
        <optgroup label="Жёлтые"><option value="b">Банан</option>{false}</optgroup>
      </Demo>,
      root,
    );
    await tick();
    const btn = root.querySelector('.select__control');
    expect(btn.textContent).toBe('Яблоко');
    btn.click();
    await tick();
    expect([...listbox().querySelectorAll('.select-pop__group')].map((g) => g.textContent)).toEqual(['Красные', 'Жёлтые']);
    expect(listbox().querySelectorAll('[role="option"]').length).toBe(2);
  });

  it('closes on an outside press', async () => {
    render(<Demo />, root);
    await tick();
    root.querySelector('.select__control').click();
    await tick();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await tick();
    expect(listbox()).toBeNull();
  });
});
