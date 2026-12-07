/** Joins class names, skipping falsy values: cx('btn', active && 'is-active'). */
export function cx(...parts) {
  let out = '';
  for (const p of parts) {
    if (!p) continue;
    out = out ? `${out} ${p}` : String(p);
  }
  return out || undefined;
}
