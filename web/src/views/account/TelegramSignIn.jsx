// Inside the Telegram Mini App sign-in is automatic (lib/telegram.js posts initData on start).
// This card shows that state and lets the learner retry when it failed.
import { useEffect, useState } from 'preact/hooks';
import { Send, RefreshCw } from 'lucide-preact';
import { Button, Card, Spinner } from '../../components/index.js';
import { loginTelegram } from '../../lib/auth.js';
import { webApp } from '../../lib/telegram.js';

export function TelegramSignIn() {
  const [state, setState] = useState({ busy: true, error: '' });
  const attempt = async () => {
    const initData = webApp()?.initData;
    if (!initData) { setState({ busy: false, error: 'Telegram не передал данные для входа. Закрой приложение и открой его из бота снова.' }); return; }
    setState({ busy: true, error: '' });
    try {
      await loginTelegram(initData);
      setState({ busy: false, error: '' });
    } catch (err) {
      setState({ busy: false, error: err?.message || 'Не получилось войти через Telegram. Попробуй ещё раз.' });
    }
  };
  // The shell already signs in on start (initTelegram); give that request a moment before retrying here.
  useEffect(() => {
    const t = setTimeout(attempt, 1500);
    return () => clearTimeout(t);
  }, []);
  return (
    <Card padding="l" class="acc-card acc-tg">
      <div class="acc-local__head">
        <Send class="acc-local__icon" aria-hidden="true" />
        <div class="stack stack--s">
          <h2 class="acc-card__title">Вход через Telegram</h2>
          <p class="muted">В Telegram вход выполняется автоматически, пароль не нужен. Прогресс синхронизируется с аккаунтом Telegram.</p>
        </div>
      </div>
      {state.busy ? (
        <p class="row muted" role="status"><Spinner size={18} /> Входим через Telegram…</p>
      ) : state.error ? (
        <div class="stack stack--s">
          <p class="acc-form-error" role="alert">{state.error}</p>
          <div class="row"><Button variant="secondary" icon={RefreshCw} onClick={attempt}>Попробовать ещё раз</Button></div>
        </div>
      ) : null}
    </Card>
  );
}
