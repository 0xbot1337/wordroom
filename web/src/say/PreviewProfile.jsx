import { signal } from '@preact/signals';
import { navigate } from '../lib/router.js';

// Only previews the header in the static build. Never create an auth session or switch progress.
const key = 'say-preview-avatar';
export const previewProfile = signal(false);
if (import.meta.env.MODE === 'redesign') {
  try { previewProfile.value = sessionStorage.getItem(key) === '1'; } catch { /* memory only */ }
}

export function PreviewProfile() {
  const active = previewProfile.value;
  function toggle() {
    previewProfile.value = !active;
    try {
      if (active) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, '1');
    } catch { /* memory only */ }
    navigate('/', { replace: true });
  }
  return (
    <section class="sd-demo" aria-labelledby="sd-demo-heading">
      <div>
        <h2 id="sd-demo-heading">{active ? 'Демопрофиль' : 'Вход в тестовой версии'}</h2>
        <p>{active
          ? 'Аватарка видна только в этой вкладке. Прогресс хранится в браузере.'
          : 'Посмотри, как выглядит главная после входа. Пароль не нужен, аккаунт не создаётся.'}</p>
      </div>
      <button type="button" class="sd-login" onClick={toggle}>
        {active ? 'Выйти из демопрофиля' : 'Войти в демопрофиль'}
      </button>
    </section>
  );
}
