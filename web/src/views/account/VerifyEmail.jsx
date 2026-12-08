// #/verify?token=… — the link from the confirmation mail. Confirms on open; works signed in or not
// (the link may be opened on another device or in the mail app's browser).
import { useEffect, useState } from 'preact/hooks';
import { MailCheck, MailX } from 'lucide-preact';
import { Button, Card, Spinner } from '../../components/index.js';
import { confirmEmail, isSignedIn } from '../../lib/auth.js';
import { navigate } from '../../lib/router.js';

export function VerifyEmail({ token }) {
  const [state, setState] = useState({ status: 'busy', message: '' });
  useEffect(() => {
    let live = true;
    confirmEmail(token)
      .then(() => live && setState({ status: 'done', message: '' }))
      .catch((err) => live && setState({
        status: 'error',
        message: err?.message || 'Не получилось подтвердить почту. Проверь интернет и открой ссылку ещё раз.',
      }));
    return () => { live = false; };
  }, [token]);

  const toAccount = () => navigate('/account', { replace: true });
  return (
    <Card padding="l" class="acc-auth">
      <h2 class="acc-auth__title">Подтверждение почты</h2>
      {state.status === 'busy' && (
        <div class="row" role="status"><Spinner /> <span class="muted">Проверяем ссылку…</span></div>
      )}
      {state.status === 'done' && (
        <div class="stack" role="status">
          <p class="acc-verify__result"><MailCheck class="acc-verify__icon acc-verify__icon--good" aria-hidden="true" /> Почта подтверждена. Спасибо!</p>
          <div class="row">
            <Button onClick={() => navigate('/', { replace: true })}>К занятиям</Button>
            <Button variant="secondary" onClick={toAccount}>{isSignedIn.value ? 'Открыть профиль' : 'Войти'}</Button>
          </div>
        </div>
      )}
      {state.status === 'error' && (
        <div class="stack" role="alert">
          <p class="acc-verify__result"><MailX class="acc-verify__icon acc-verify__icon--bad" aria-hidden="true" /> {state.message}</p>
          <div class="row">
            <Button variant="secondary" onClick={toAccount}>{isSignedIn.value ? 'Открыть профиль' : 'Войти'}</Button>
          </div>
        </div>
      )}
    </Card>
  );
}
