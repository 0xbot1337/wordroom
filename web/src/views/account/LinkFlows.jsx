// Shared pieces of the account forms: the 6-digit code field, sign-in / linking through the Telegram bot,
// adding an email to an account, and the Google button.
import { useEffect, useRef, useState } from 'preact/hooks';
import { Send, ExternalLink, Check, Mail } from 'lucide-preact';
import { Button, Field, TextInput, Spinner } from '../../components/index.js';
import {
  startTelegramLogin, confirmTelegramLogin, startTelegramLink, confirmTelegramLink,
  startEmailLink, confirmEmailLink, googleUrl,
} from '../../lib/auth.js';
import { toast } from '../../lib/toast.js';
import { PasswordInput } from './PasswordInput.jsx';
import { apiFieldError, codeError, emailError, passwordError, PASSWORD_MIN } from './validate.js';

/** 6-digit one-time code: numeric keyboard, SMS/mail autofill, spaces ignored. */
export function CodeField({ value, onInput, error, hint, autoFocus = false }) {
  const ref = useRef(null);
  useEffect(() => { if (autoFocus) ref.current?.querySelector('input')?.focus(); }, [autoFocus]);
  return (
    <div ref={ref}>
      <Field label="Код из 6 цифр" error={error} hint={hint}>
        <TextInput
          type="text"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]*"
          maxLength={7}
          class="acc-code"
          value={value}
          onInput={(e) => onInput(e.currentTarget.value.replace(/[^\d]/g, '').slice(0, 6))}
        />
      </Field>
    </div>
  );
}

/** Google's "G" mark (brand asset, not an emoji). */
export function GoogleMark() {
  return (
    <svg class="acc-google-mark" viewBox="0 0 48 48" aria-hidden="true" width="18" height="18">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

/** Full-page redirect to Google; the server sends the learner back to #/account. */
export function GoogleButton({ mode = 'login', children, variant = 'secondary', block = true }) {
  return (
    <Button variant={variant} block={block} href={googleUrl(mode)} class="acc-google">
      <GoogleMark /> {children ?? (mode === 'link' ? 'Привязать Google' : 'Войти через Google')}
    </Button>
  );
}

/**
 * Telegram through the bot: get a request, open the bot (it answers with a code), type the code here.
 * mode 'login' signs in (creates the account on first use); 'link' attaches Telegram to the signed-in account.
 */
export function TelegramCodeFlow({ mode = 'login', onDone, onCancel }) {
  const [req, setReq] = useState(null); // { id, url }
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState(false);

  const begin = async () => {
    setBusy(true);
    setError('');
    try {
      setReq(await (mode === 'link' ? startTelegramLink() : startTelegramLogin()));
      setCode('');
      setOpened(false);
    } catch (err) {
      setError(err?.message || 'Не получилось начать вход через Telegram. Попробуй ещё раз.');
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => { begin(); }, []);

  const submit = async (e) => {
    e.preventDefault();
    const problem = codeError(code);
    if (problem) { setError(problem); return; }
    setBusy(true);
    setError('');
    try {
      if (mode === 'link') {
        await confirmTelegramLink(req.id, code);
        toast('Telegram привязан. Теперь в боте и на сайте один аккаунт.', { tone: 'success' });
      } else {
        await confirmTelegramLogin(req.id, code);
        toast('Вход через Telegram выполнен. Прогресс синхронизируется.', { tone: 'success' });
      }
      onDone?.();
    } catch (err) {
      setError(apiFieldError(err).message);
      if (err?.code === 'code_invalid') setOpened(false);
    } finally {
      setBusy(false);
    }
  };

  if (!req) {
    return (
      <div class="stack stack--s">
        {busy ? <p class="row muted" role="status"><Spinner size={18} /> Готовим ссылку на бота…</p> : null}
        {error && <p class="acc-form-error" role="alert">{error}</p>}
        <div class="row">
          {!busy && <Button variant="secondary" onClick={begin}>Попробовать снова</Button>}
          {onCancel && <Button variant="ghost" onClick={onCancel}>Отмена</Button>}
        </div>
      </div>
    );
  }
  return (
    <form class="stack acc-tgflow" method="post" action="#" noValidate onSubmit={submit}>
      <ol class="acc-tgsteps">
        <li>
          <span>Открой бота и нажми «Старт» — он пришлёт код.</span>
          <Button variant={opened ? 'secondary' : 'primary'} icon={Send} iconRight={ExternalLink} href={req.url} target="_blank" rel="noopener" onClick={() => setOpened(true)}>
            Открыть Telegram
          </Button>
        </li>
        <li>
          <span>Введи код из сообщения бота.</span>
          <CodeField value={code} onInput={(v) => { setCode(v); setError(''); }} error={error} />
        </li>
      </ol>
      <div class="row">
        <Button type="submit" icon={Check} loading={busy}>{mode === 'link' ? 'Привязать' : 'Войти'}</Button>
        <Button variant="ghost" onClick={begin} disabled={busy}>Новая ссылка</Button>
        {onCancel && <Button variant="ghost" onClick={onCancel}>Отмена</Button>}
      </div>
      <p class="muted acc-note">Код действует 15 минут. Никому его не сообщай.</p>
    </form>
  );
}

/** Adds an email to a Telegram or Google account: address → code from the mail (+ optional password). */
export function EmailLinkForm({ onDone, onCancel, askPassword = true }) {
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const send = async (e) => {
    e?.preventDefault();
    const problem = emailError(email);
    if (problem) { setErrors({ email: problem }); return; }
    setBusy(true);
    setErrors({});
    try {
      await startEmailLink(email.trim());
      setSentTo(email.trim());
      setCode('');
    } catch (err) {
      setErrors({ [sentTo ? 'code' : 'email']: apiFieldError(err).message });
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (e) => {
    e.preventDefault();
    const errs = {};
    const c = codeError(code);
    if (c) errs.code = c;
    if (password) { const p = passwordError(password, 'new'); if (p) errs.password = p; }
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      await confirmEmailLink({ email: sentTo, code, password: password || undefined });
      toast('Почта привязана. Теперь можно входить и по почте.', { tone: 'success' });
      onDone?.();
    } catch (err) {
      const { field, message } = apiFieldError(err);
      setErrors({ [field === 'password' ? 'password' : 'code']: message });
    } finally {
      setBusy(false);
    }
  };

  if (!sentTo) {
    return (
      <form class="stack" method="post" action="#" noValidate onSubmit={send}>
        <Field label="Почта" error={errors.email} hint="Пришлём на неё код. Если у этой почты уже есть аккаунт Wordroom, аккаунты объединятся.">
          <TextInput type="email" name="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellcheck={false} value={email} onInput={(e) => { setEmail(e.currentTarget.value); setErrors({}); }} />
        </Field>
        <div class="row">
          <Button type="submit" icon={Mail} loading={busy}>Получить код</Button>
          {onCancel && <Button variant="ghost" onClick={onCancel}>Отмена</Button>}
        </div>
      </form>
    );
  }
  return (
    <form class="stack" method="post" action="#" noValidate onSubmit={confirm}>
      <p class="muted">Код отправлен на <strong>{sentTo}</strong>. Письма нет — проверь «Спам».</p>
      <CodeField value={code} onInput={(v) => { setCode(v); setErrors((s) => ({ ...s, code: '' })); }} error={errors.code} autoFocus />
      {askPassword && (
        <Field label="Пароль для входа по почте" optional error={errors.password} hint={`Не обязательно. Не короче ${PASSWORD_MIN} символов.`}>
          {(p) => <PasswordInput {...p} name="password" autoComplete="new-password" value={password} onInput={(e) => { setPassword(e.currentTarget.value); setErrors((s) => ({ ...s, password: '' })); }} />}
        </Field>
      )}
      <div class="row">
        <Button type="submit" icon={Check} loading={busy}>Привязать почту</Button>
        <Button variant="ghost" onClick={() => send()} disabled={busy}>Отправить код ещё раз</Button>
        <Button variant="ghost" onClick={() => { setSentTo(''); setErrors({}); }}>Другая почта</Button>
      </div>
    </form>
  );
}
