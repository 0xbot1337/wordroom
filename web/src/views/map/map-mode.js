const KEY = 'wordroom.map.light';

export function preferLight(device = {}) {
  return Boolean(device.connection?.saveData ||
    (device.deviceMemory > 0 && device.deviceMemory <= 4) ||
    (device.hardwareConcurrency > 0 && device.hardwareConcurrency <= 4));
}

export function initialLight() {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'on' || saved === 'off') return saved === 'on';
  } catch { /* storage disabled */ }
  return typeof navigator !== 'undefined' && preferLight(navigator);
}

export function saveLight(enabled) {
  try { localStorage.setItem(KEY, enabled ? 'on' : 'off'); } catch { /* session only */ }
}
