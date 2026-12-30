// «Профиль» (/account). Signed in → the cabinet (Cabinet.jsx, ?tab=words|settings); inside Telegram → automatic Telegram sign-in;
// server available → sign in / register; no server (static hosting) → progress is local only.
// Reset links from the server (#/reset?token=…, or #/account?reset=…) show the new-password form.
import { useEffect, useState } from 'preact/hooks';
import { Skeleton, cx } from '../../components/index.js';
import { isSignedIn, adoptCookieSession, refreshUser } from '../../lib/auth.js';
import { navigate } from '../../lib/router.js';
import { toast } from '../../lib/toast.js';
import { serverAvailable, detectServer } from '../../lib/api.js';
import { online } from '../../lib/store.js';
import { isTelegram } from '../../lib/telegram.js';
import { useDocumentTitle } from '../../lib/hooks.js';
import { AuthForm, ResetPasswordForm } from './AuthForm.jsx';
import { Cabinet, ProfileSections } from './Cabinet.jsx';
import { LocalOnly } from './LocalOnly.jsx';
import { TelegramSignIn } from './TelegramSignIn.jsx';
import { VerifyEmail } from './VerifyEmail.jsx';
import { PreviewProfile } from '../../say/PreviewProfile.jsx';
import './account.css';

export function resetTokenOf(route, query = {}) {
  if (query.reset) return String(query.reset);
  if (route?.path === '/reset' && query.token) return String(query.token);
  return null;
}

const GOOGLE_ERRORS = {
  google_disabled: 'Вход через Google на этом сайте пока не настроен.',
  google_cancelled: 'Вход через Google отменён.',
  google_state: 'Ссылка входа через Google устарела. Нажми кнопку ещё раз.',
  google_failed: 'Не получилось войти через Google. Попробуй ещё раз.',
  google_taken: 'Этот Google-аккаунт уже привязан к другому аккаунту Wordroom. Войди через Google, чтобы открыть тот аккаунт.',
  google_conflict: 'К аккаунту уже привязан другой Google-аккаунт.',
  unauthorized: 'Сначала войди в аккаунт, потом привязывай Google.',
};

/** Back from Google (#/account?google=signed-in|linked or ?error=…): finish and clean the address. */
function useGoogleReturn(query) {
  const result = query.google;
  const error = query.error;
  useEffect(() => {
    if (!result && !error) return;
    navigate(isSignedIn.peek() ? '/account?tab=settings' : '/account', { replace: true });
    if (error) {
      toast(GOOGLE_ERRORS[error] || GOOGLE_ERRORS.google_failed, { tone: 'error', duration: 8000 });
    } else if (result === 'signed-in') {
      adoptCookieSession()
        .then(() => toast('Вход через Google выполнен. Прогресс синхронизируется.', { tone: 'success' }))
        .catch(() => toast(GOOGLE_ERRORS.google_failed, { tone: 'error' }));
    } else if (result === 'linked') {
      refreshUser().then(() => toast('Google привязан к аккаунту.', { tone: 'success' }));
    }
  }, [result, error]);
}

export default function Account({ route, query = {} }) {
  useGoogleReturn(query);
  const token = resetTokenOf(route, query);
  const verifyToken = route?.path === '/verify' && query.token ? String(query.token) : null;
  const signedIn = isSignedIn.value;
  const server = serverAvailable.value;
  const showPreview = import.meta.env.MODE === 'redesign' && server === false && !signedIn && !verifyToken && !token;
  const [retrying, setRetrying] = useState(false);
  useDocumentTitle(verifyToken ? 'Подтверждение почты' : 'Профиль');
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
    lead = null;
    body = <Cabinet query={query} />;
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
    <div class={cx('page', 'acc-page', signedIn && !verifyToken && 'acc-page--cabinet')}>
      <header class="page-head">
        <div class="page-head__text">
          <h1>{verifyToken ? 'Почта' : token && !signedIn ? 'Новый пароль' : 'Профиль'}</h1>
          {lead && !showPreview && <p class="page-head__lead">{lead}</p>}
        </div>
      </header>
      {showPreview && <PreviewProfile />}
      {!signedIn && !verifyToken && !token && <ProfileSections />}
      {body}
    </div>
  );
}
