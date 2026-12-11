// Test helpers for the custom <Select> (button combobox + listbox popover in document.body).
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

async function until(fn, timeout = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (fn()) return;
    await tick(5);
  }
  throw new Error(`select helper: condition not met: ${fn}`);
}

/** Current value of a Select button (the old `select.value`). */
export const selectValue = (button) => button.dataset.value;

/** Option values offered by a Select button (opens and closes the popover). */
export async function selectOptions(button) {
  button.click();
  await until(() => document.querySelector('[role="listbox"]'));
  const values = [...document.querySelectorAll('[role="listbox"] [role="option"]')].map((o) => o.dataset.value);
  button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await until(() => !document.querySelector('[role="listbox"]'));
  return values;
}

/** Opens a Select button and clicks the option with this value (the old `select.value = v; change`). */
export async function pickOption(button, value) {
  button.click();
  await until(() => document.querySelector('[role="listbox"]'));
  const opt = [...document.querySelectorAll('[role="listbox"] [role="option"]')].find((o) => o.dataset.value === String(value));
  if (!opt) throw new Error(`select helper: no option "${value}"`);
  opt.click();
  await until(() => !document.querySelector('[role="listbox"]'));
  await tick(0);
}
