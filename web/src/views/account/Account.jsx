// «Профиль» (/account). Signed in → profile; inside Telegram → automatic Telegram sign-in;
// server available → sign in / register; no server (static hosting) → progress is local only.
// Reset links from the server (#/reset?token=…, or #/account?reset=…) show the new-password form.
import { useEffect, useState } from 'preact/hooks';
import { Skeleton } from '../../components/index.js';
import { isSignedIn } from '../../lib/auth.js';
import { serverAvailable, detectServer } from '../../lib/api.js';
import { online } from '../../lib/store.js';
import { isTelegram } from '../../lib/telegram.js';
import { useDocumentTitle } from '../../lib/hooks.js';
import { AuthForm, ResetPasswordForm } from './AuthForm.jsx';
import { Profile } from './Profile.jsx';
import { LocalOnly } from './LocalOnly.jsx';
import { TelegramSignIn } from './TelegramSignIn.jsx';
import { VerifyEmail } from './VerifyEmail.jsx';
import './account.css';

export function resetTokenOf(route, query = {}) {
  if (query.reset) return String(query.reset);
  if (route?.path === '/reset' && query.token) return String(query.token);
  return null;
}

export default function Account({ route, query = {} }) {
  const token = resetTokenOf(route, query);
  const verifyToken = route?.path === '/verify' && query.token ? String(query.token) : null;
  const signedIn = isSignedIn.value;
  const server = serverAvailable.value;
  const [retrying, setRetrying] = useState(false);
  useDocumentTitle(verifyToken ? 'Подтверждение почты' : signedIn ? 'Профиль' : 'Вход');
  useEffect(() => { if (!signedIn) detectServer(); }, [signedIn]);

  const retry = async () => {
    setRetrying(true);
    try { await detectServer({ force: true }); } finally { setRetrying(false); }
  };

  let body;
  let lead;
  if (verifyToken) {
    lead = 'Последний шаг регистрации.';
    body = <VerifyEmail token={verifyToken} />;
  } else if (signedIn) {
    lead = 'Аккаунт и синхронизация прогресса между устройствами.';
    body = <Profile />;
  } else if (token) {
    lead = 'Придумай новый пароль для своего аккаунта.';
    body = <ResetPasswordForm token={token} />;
  } else if (server === null) {
    lead = 'Проверяем, доступна ли синхронизация.';
    body = <Skeleton lines={5} />;
  } else if (server === false) {
    lead = 'Вход нужен только для синхронизации. Учиться можно и без него.';
    body = <LocalOnly reason={online.value ? 'no_server' : 'offline'} onRetry={retry} retrying={retrying} />;
  } else if (isTelegram.value) {
    lead = 'Синхронизация прогресса через Telegram.';
    body = <TelegramSignIn />;
  } else {
    lead = 'Войди, чтобы прогресс сохранялся в облаке и был на всех твоих устройствах. Учиться можно и без входа.';
    body = <AuthForm />;
  }

  return (
    <div class="page acc-page">
      <header class="page-head">
        <div class="page-head__text">
          <h1>{verifyToken ? 'Почта' : signedIn ? 'Профиль' : 'Вход'}</h1>
          <p class="page-head__lead">{lead}</p>
        </div>
      </header>
      {body}
    </div>
  );
}
