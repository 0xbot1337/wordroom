// Sign in / register / forgot password / set a new password from a reset link.
// Visible labels, inline errors, real autocomplete names so password managers fill and save.
import { InviteNote } from '../partner/InviteNote.jsx';
import { useEffect, useRef, useState } from 'preact/hooks';
import { LogIn, UserPlus, Mail, KeyRound, Send } from 'lucide-preact';
import { Button, Field, TextInput, Segmented, Card, LegalLinks } from '../../components/index.js';
import { login, register, startRegistration, requestPasswordReset, confirmPasswordReset, providers } from '../../lib/auth.js';
import { isTelegram } from '../../lib/telegram.js';
import { CodeField, GoogleButton, TelegramCodeFlow } from './LinkFlows.jsx';
import { navigate } from '../../lib/router.js';
import { toast } from '../../lib/toast.js';
import { PasswordInput } from './PasswordInput.jsx';
import { validate, apiFieldError, PASSWORD_MIN } from './validate.js';

const MODES = [
  { value: 'login', label: 'Вход' },
  { value: 'register', label: 'Регистрация' },
];

function useForm(initial) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const bind = (name) => ({
    name,
    value: values[name],
    onInput: (e) => {
      const v = e.currentTarget.value;
      setValues((s) => ({ ...s, [name]: v }));
      if (errors[name]) setErrors((s) => ({ ...s, [name]: '' }));
    },
  });
  return { values, setValues, errors, setErrors, formError, setFormError, busy, setBusy, bind };
}

/** Focuses the first invalid input after a failed submit. */
function focusFirstError(form, errors) {
  const first = Object.keys(errors).find((k) => errors[k]);
  if (first) form?.querySelector(`[name="${first}"]`)?.focus();
}

export function AuthForm({ initialMode = 'login', onDone }) {
  const [mode, setMode] = useState(initialMode);
  const f = useForm({ name: '', email: '', password: '', code: '' });
  const formRef = useRef(null);
  const [sentTo, setSentTo] = useState('');
  // Sign-up: the address the 6-digit code was mailed to (the account is created only with that code).
  const [codeTo, setCodeTo] = useState('');
  const [viaTelegram, setViaTelegram] = useState(false);
  const [offer, setOffer] = useState({ google: false, telegram: false });
  useEffect(() => { providers().then(setOffer); }, []);

  const switchMode = (m) => {
    setMode(m);
    f.setErrors({});
    f.setFormError('');
    setSentTo('');
    setCodeTo('');
  };

  const sendCode = async (email) => {
    await startRegistration(email);
    setCodeTo(email);
    f.setValues((s) => ({ ...s, code: '' }));
    toast(`Код отправлен на ${email}.`, { tone: 'success', id: 'signup-code' });
  };

  const resend = async () => {
    f.setFormError('');
    try { await sendCode(codeTo); } catch (err) { f.setErrors({ code: apiFieldError(err).message }); }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (f.busy) return;
    const kind = mode === 'register' && codeTo ? 'code' : mode;
    const errs = validate(kind, f.values);
    f.setErrors(errs);
    f.setFormError('');
    if (Object.keys(errs).length) { focusFirstError(formRef.current, errs); return; }
    f.setBusy(true);
    try {
      const email = f.values.email.trim();
      if (kind === 'login') {
        await login({ email, password: f.values.password });
        toast('Вход выполнен. Прогресс синхронизируется.', { tone: 'success' });
        onDone?.();
      } else if (kind === 'register') {
        await sendCode(email);
      } else if (kind === 'code') {
        await register({ email: codeTo, code: f.values.code, password: f.values.password, name: f.values.name.trim() });
        toast('Аккаунт создан. Прогресс с этого устройства уже сохраняется в облаке.', { tone: 'success' });
        onDone?.();
      } else if (kind === 'forgot') {
        await requestPasswordReset(email);
        setSentTo(email);
      }
    } catch (err) {
      const { field, message } = apiFieldError(err);
      // On the code step only the code field is on screen: other problems (taken email, weak password) go above.
      if (field && field in f.values && (kind !== 'code' || field === 'code')) {
        f.setErrors({ [field]: message });
        focusFirstError(formRef.current, { [field]: message });
      } else {
        f.setFormError(message);
      }
    } finally {
      f.setBusy(false);
    }
  };

  if (mode === 'forgot') {
    return (
      <Card padding="l" class="acc-auth">
        <h2 class="acc-auth__title">Восстановить пароль</h2>
        {sentTo ? (
          <div class="stack" role="status">
            <p>Если адрес <strong>{sentTo}</strong> зарегистрирован, мы отправили на него ссылку для нового пароля. Ссылка действует один час.</p>
            <p class="muted">Письма нет несколько минут — проверь папку «Спам».</p>
            <Button variant="secondary" onClick={() => switchMode('login')}>Вернуться ко входу</Button>
          </div>
        ) : (
          <form ref={formRef} class="stack" method="post" action="#" noValidate onSubmit={submit}>
            <p class="muted">Введи почту, на которую создан аккаунт, — пришлём ссылку для нового пароля.</p>
            <Field label="Почта" error={f.errors.email}>
              <TextInput type="email" inputMode="email" autoComplete="username" autoCapitalize="none" spellcheck={false} {...f.bind('email')} />
            </Field>
            {f.formError && <p class="acc-form-error" role="alert">{f.formError}</p>}
            <div class="row">
              <Button type="submit" icon={Mail} loading={f.busy}>Отправить ссылку</Button>
              <Button variant="ghost" onClick={() => switchMode('login')}>Назад ко входу</Button>
            </div>
          </form>
        )}
      </Card>
    );
  }

  const isLogin = mode === 'login';
  const others = (offer.google && !isTelegram.value) || offer.telegram;
  if (viaTelegram) {
    return (
      <Card padding="l" class="acc-auth">
        <h2 class="acc-auth__title">Вход через Telegram</h2>
        <p class="muted">Пароль не нужен. Если аккаунта ещё нет, он создастся — уже подтверждённым через Telegram.</p>
        <TelegramCodeFlow mode="login" onDone={onDone} onCancel={() => setViaTelegram(false)} />
      </Card>
    );
  }
  return (
    <Card padding="l" class="acc-auth">
      <InviteNote />
      <Segmented label="Вход или регистрация" options={MODES} value={mode} onChange={switchMode} block />
      {codeTo && !isLogin ? (
        <form ref={formRef} class="stack" method="post" action="#" noValidate onSubmit={submit} aria-label="Код подтверждения">
          <p>Мы отправили код на <strong>{codeTo}</strong>. Введи его, чтобы создать аккаунт.</p>
          <CodeField
            value={f.values.code}
            onInput={(v) => { f.setValues((s) => ({ ...s, code: v })); if (f.errors.code) f.setErrors((s) => ({ ...s, code: '' })); }}
            error={f.errors.code}
            hint="Код действует 15 минут. Письма нет — проверь «Спам»."
            autoFocus
          />
          {f.formError && <p class="acc-form-error" role="alert">{f.formError}</p>}
          <Button type="submit" size="l" block icon={UserPlus} loading={f.busy}>Создать аккаунт</Button>
          <div class="row">
            <button type="button" class="acc-link" onClick={resend}>Отправить код ещё раз</button>
            <button type="button" class="acc-link" onClick={() => setCodeTo('')}>Изменить почту</button>
          </div>
        </form>
      ) : (
        <form ref={formRef} class="stack" method="post" action="#" noValidate onSubmit={submit} aria-label={isLogin ? 'Вход' : 'Регистрация'}>
          {!isLogin && (
            <Field label="Как к тебе обращаться" optional error={f.errors.name}>
              <TextInput type="text" autoComplete="given-name" maxLength={80} {...f.bind('name')} />
            </Field>
          )}
          <Field label="Почта" error={f.errors.email} hint={isLogin ? undefined : 'Пришлём на неё код: аккаунт создаётся только с подтверждённой почтой.'}>
            <TextInput type="email" inputMode="email" autoComplete="username" autoCapitalize="none" spellcheck={false} {...f.bind('email')} />
          </Field>
          <Field
            label="Пароль"
            error={f.errors.password}
            hint={isLogin ? undefined : `Не короче ${PASSWORD_MIN} символов. Можно вставить пароль из менеджера паролей.`}
          >
            {(p) => <PasswordInput {...p} autoComplete={isLogin ? 'current-password' : 'new-password'} {...f.bind('password')} />}
          </Field>
          {f.formError && <p class="acc-form-error" role="alert">{f.formError}</p>}
          <Button type="submit" size="l" block icon={isLogin ? LogIn : Mail} loading={f.busy}>
            {isLogin ? 'Войти' : 'Получить код'}
          </Button>
          {isLogin && (
            <button type="button" class="acc-link" onClick={() => switchMode('forgot')}>Забыл пароль?</button>
          )}
        </form>
      )}
      <LegalLinks consent class="acc-legal" />
      {others && (
        <div class="stack stack--s acc-alt">
          <p class="acc-or"><span>или</span></p>
          {offer.google && !isTelegram.value && <GoogleButton />}
          {offer.telegram && (
            <Button variant="secondary" block icon={Send} onClick={() => setViaTelegram(true)}>Войти через Telegram</Button>
          )}
        </div>
      )}
    </Card>
  );
}

/** New password from the reset link (#/account?reset=<token> or #/reset?token=<token>). */
export function ResetPasswordForm({ token }) {
  const f = useForm({ password: '' });
  const formRef = useRef(null);
  const [done, setDone] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (f.busy) return;
    const errs = validate('reset', f.values);
    f.setErrors(errs);
    f.setFormError('');
    if (Object.keys(errs).length) { focusFirstError(formRef.current, errs); return; }
    f.setBusy(true);
    try {
      await confirmPasswordReset({ token, newPassword: f.values.password });
      setDone(true);
    } catch (err) {
      const { field, message } = apiFieldError(err);
      if (field === 'password') f.setErrors({ password: message });
      else f.setFormError(message);
    } finally {
      f.setBusy(false);
    }
  };
  return (
    <Card padding="l" class="acc-auth">
      <h2 class="acc-auth__title">Новый пароль</h2>
      {done ? (
        <div class="stack" role="status">
          <p>Пароль изменён. Войди с новым паролем.</p>
          <Button onClick={() => navigate('/account', { replace: true })}>Перейти ко входу</Button>
        </div>
      ) : (
        <form ref={formRef} class="stack" method="post" action="#" noValidate onSubmit={submit}>
          <Field label="Новый пароль" error={f.errors.password} hint={`Не короче ${PASSWORD_MIN} символов.`}>
            {(p) => <PasswordInput {...p} autoComplete="new-password" {...f.bind('password')} />}
          </Field>
          {f.formError && <p class="acc-form-error" role="alert">{f.formError}</p>}
          <Button type="submit" icon={KeyRound} loading={f.busy}>Сохранить пароль</Button>
        </form>
      )}
    </Card>
  );
}
