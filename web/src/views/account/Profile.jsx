import {api as reviewApi} from '../../lib/api.js';
// «Настройки аккаунта» of the cabinet (Cabinet.jsx): avatar, name, email, Telegram and its daily message, sync
// status, password, sign out, delete account.
import { useEffect, useRef, useState } from 'preact/hooks';
import { RefreshCw, LogOut, Trash2, KeyRound, Send, Check, CloudCheck, CloudOff, WifiOff, Cloud } from 'lucide-preact';
import { Avatar } from '../../components/Avatar.jsx';
import { Button, Card, Field, TextInput, Dialog, Chip } from '../../components/index.js';
import { user, logout, updateProfile, changePassword, deleteAccount, refreshUser, requestEmailVerification, providers } from '../../lib/auth.js';
import { EmailLinkForm, GoogleButton, GoogleMark, TelegramCodeFlow } from './LinkFlows.jsx';
import { syncStatus, syncNow } from '../../lib/sync.js';
import { online, syncMeta, settings, updateSettings } from '../../lib/store.js';
import { isTelegram } from '../../lib/telegram.js';
import { toast } from '../../lib/toast.js';
import { useInterval } from '../../lib/hooks.js';
import { DailyMessage, MonthlyMessage, Reminders } from './DailyMessage.jsx';
import { PasswordInput } from './PasswordInput.jsx';
import { validate, apiFieldError, nameError, PASSWORD_MIN } from './validate.js';
import { syncSummary } from './format.js';

const SYNC_ICONS = { good: CloudCheck, bad: CloudOff, warn: WifiOff, accent: RefreshCw, neutral: Cloud };

function NameCard({ u }) {
  const [name, setName] = useState(u.name || settings.value.name || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    const clean = name.trim();
    const err = nameError(clean);
    setError(err);
    if (err) return;
    setBusy(true);
    try {
      await updateProfile({ name: clean });
      updateSettings({ name: clean });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (ex) {
      setError(ex?.message || 'Не получилось сохранить имя. Попробуй ещё раз.');
    } finally {
      setBusy(false);
    }
  };
  const unchanged = name.trim() === (u.name || '');
  return (
    <form class="acc-inline-form" onSubmit={save} noValidate>
      <Field label="Имя" error={error} hint="Так тебя называют на главной и в приветствии.">
        <TextInput type="text" name="name" autoComplete="given-name" maxLength={80} value={name} onInput={(e) => { setName(e.currentTarget.value); setError(''); }} />
      </Field>
      <Button type="submit" variant="secondary" loading={busy} disabled={unchanged && !busy} icon={saved ? Check : undefined}>
        {saved ? 'Сохранено' : 'Сохранить'}
      </Button>
    </form>
  );
}

function EmailRow({ u }) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const resend = async () => {
    setBusy(true);
    try {
      await requestEmailVerification();
      setSent(true);
      toast(`Письмо отправлено на ${u.email}. Проверь и папку «Спам».`, { tone: 'success', id: 'verify-mail' });
    } catch (err) {
      toast(err?.message || 'Не получилось отправить письмо. Попробуй ещё раз.', { tone: 'error', id: 'verify-mail' });
    } finally {
      setBusy(false);
    }
  };
  const verified = u.emailVerified !== false; // older servers do not report it
  return (
    <div class="acc-row">
      <div class="acc-row__text">
        <p class="acc-row__label">Почта</p>
        <p class="muted acc-mono">{u.email}</p>
        <div class="acc-email-status">
          {verified
            ? <Chip tone="good" size="s" icon={Check}>Подтверждена</Chip>
            : <Chip tone="warn" size="s">Не подтверждена</Chip>}
        </div>
        {!verified && (
          <p class="muted acc-note">
            {sent
              ? 'Открой ссылку из письма. Если его нет, загляни в «Спам».'
              : 'Мы отправили ссылку при регистрации. Подтверждённая почта нужна, чтобы восстановить доступ к аккаунту.'}
          </p>
        )}
      </div>
      {!verified && (
        <Button variant="secondary" icon={Send} loading={busy} onClick={resend}>{sent ? 'Ещё раз' : 'Отправить письмо'}</Button>
      )}
    </div>
  );
}

function SyncCard() {
  const [, setNow] = useState(0);
  useInterval(() => setNow((n) => n + 1), 30_000); // keeps «только что» / «сегодня в …» fresh
  const status = syncStatus.value;
  const lastSync = status.lastSync || syncMeta.value.lastSync || 0;
  const pending = syncMeta.value.pending?.length || 0;
  const s = syncSummary({ ...status, lastSync }, { online: online.value, pending });
  const Icon = SYNC_ICONS[s.tone] || Cloud;
  const busy = status.state === 'syncing';
  const run = async () => {
    const ok = await syncNow({ manual: true });
    if (ok) toast('Прогресс синхронизирован.', { tone: 'success', id: 'sync-now' });
  };
  return (
    <Card padding="l" class="acc-card">
      <h2 class="acc-card__title">Синхронизация</h2>
      <div class={`acc-sync acc-sync--${s.tone}`} role="status" aria-live="polite">
        <Icon class="acc-sync__icon" aria-hidden="true" />
        <div class="acc-sync__text">
          <p class="acc-sync__title">{s.title}</p>
          <p class="muted">{s.text}</p>
        </div>
      </div>
      <p class="muted acc-note">Синхронизируются слова и их повторения, свои слова, настройки, цель дня и заметки. Без интернета всё сохраняется на устройстве.</p>
      <div class="row">
        <Button variant="secondary" icon={RefreshCw} loading={busy} disabled={!online.value} onClick={run}>Синхронизировать сейчас</Button>
      </div>
    </Card>
  );
}

function TelegramRow({ u, offered }) {
  const tg = u.telegram;
  const [open, setOpen] = useState(false);
  return (
    <div class="acc-row acc-row--wrap">
      <Send class="acc-row__icon" aria-hidden="true" />
      <div class="acc-row__text">
        <p class="acc-row__label">Telegram</p>
        {tg ? (
          <p class="muted">Связан{tg.username ? <> с <span class="acc-mono">@{tg.username}</span></> : null}. Открывай Wordroom из бота — это тот же аккаунт, вход выполнится сам.</p>
        ) : (
          <p class="muted">Привяжи Telegram, чтобы открывать Wordroom из бота с тем же прогрессом. Если ты уже занимался в боте, прогресс объединится.</p>
        )}
      </div>
      {tg
        ? <Chip tone="good" size="s" icon={Check}>Связан</Chip>
        : offered && !open && <Button variant="secondary" icon={Send} onClick={() => setOpen(true)}>Привязать</Button>}
      {open && !tg && (
        <div class="acc-row__panel">
          <TelegramCodeFlow mode="link" onDone={() => setOpen(false)} onCancel={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

function GoogleRow({ u }) {
  return (
    <div class="acc-row">
      <span class="acc-row__icon acc-row__icon--brand"><GoogleMark /></span>
      <div class="acc-row__text">
        <p class="acc-row__label">Google</p>
        <p class="muted">{u.google ? 'Связан: можно входить кнопкой «Войти через Google».' : 'Привяжи Google, чтобы входить в один клик без пароля.'}</p>
      </div>
      {u.google
        ? <Chip tone="good" size="s" icon={Check}>Связан</Chip>
        : <GoogleButton mode="link" block={false}>Привязать</GoogleButton>}
    </div>
  );
}

function AddEmailRow() {
  const [open, setOpen] = useState(false);
  return (
    <div class="acc-row acc-row--wrap">
      <div class="acc-row__text">
        <p class="acc-row__label">Почта</p>
        <p class="muted">Добавь почту, чтобы входить на сайте в браузере и восстанавливать доступ. Если у почты уже есть аккаунт Wordroom, аккаунты объединятся.</p>
      </div>
      {!open && <Button variant="secondary" onClick={() => setOpen(true)}>Добавить почту</Button>}
      {open && (
        <div class="acc-row__panel">
          <EmailLinkForm onDone={() => setOpen(false)} onCancel={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

function PasswordDialog({ open, onClose, needCurrent }) {
  const [values, setValues] = useState({ currentPassword: '', newPassword: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const formRef = useRef(null);
  useEffect(() => {
    if (open) { setValues({ currentPassword: '', newPassword: '' }); setErrors({}); setFormError(''); }
  }, [open]);
  const bind = (name) => ({
    name,
    value: values[name],
    onInput: (e) => { const v = e.currentTarget.value; setValues((s) => ({ ...s, [name]: v })); setErrors((s) => ({ ...s, [name]: '' })); },
  });
  const submit = async (e) => {
    e.preventDefault();
    const errs = validate('change', { ...values, needCurrent });
    setErrors(errs);
    setFormError('');
    const first = Object.keys(errs)[0];
    if (first) { formRef.current?.querySelector(`[name="${first}"]`)?.focus(); return; }
    setBusy(true);
    try {
      await changePassword({ currentPassword: needCurrent ? values.currentPassword : undefined, newPassword: values.newPassword });
      toast('Пароль изменён. На других устройствах войди с новым паролем.', { tone: 'success' });
      onClose();
    } catch (err) {
      const { field, message } = apiFieldError(err);
      if (field === 'currentPassword' && needCurrent) setErrors({ currentPassword: message });
      else if (field === 'password') setErrors({ newPassword: message });
      else setFormError(message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onClose={onClose} title={needCurrent ? 'Сменить пароль' : 'Задать пароль'} size="s">
      <form ref={formRef} class="stack" onSubmit={submit} noValidate>
        {/* Hidden username helps password managers save the new password for the right account. */}
        <input type="email" name="username" autoComplete="username" value={user.value?.email || ''} readOnly hidden />
        {needCurrent && (
          <Field label="Текущий пароль" error={errors.currentPassword}>
            {(p) => <PasswordInput {...p} autoComplete="current-password" {...bind('currentPassword')} />}
          </Field>
        )}
        <Field label="Новый пароль" error={errors.newPassword} hint={`Не короче ${PASSWORD_MIN} символов.`}>
          {(p) => <PasswordInput {...p} autoComplete="new-password" {...bind('newPassword')} />}
        </Field>
        {formError && <p class="acc-form-error" role="alert">{formError}</p>}
        <div class="row acc-dialog-actions">
          <Button variant="secondary" onClick={onClose}>Отмена</Button>
          <Button type="submit" loading={busy}>Сохранить пароль</Button>
        </div>
      </form>
    </Dialog>
  );
}

function DeleteDialog({ open, onClose, needPassword }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setPassword(''); setError(''); setFormError(''); } }, [open]);
  const submit = async (e) => {
    e.preventDefault();
    if (needPassword && !password) { setError('Введи пароль, чтобы подтвердить удаление.'); return; }
    setBusy(true);
    try {
      await deleteAccount({ password: needPassword ? password : undefined });
      toast('Аккаунт удалён. Прогресс остался на этом устройстве.', { tone: 'success', duration: 6000 });
      onClose();
    } catch (err) {
      if (err?.code === 'wrong_password') setError(err.message);
      else setFormError(err?.message || 'Не получилось удалить аккаунт. Попробуй ещё раз.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onClose={onClose} title="Удалить аккаунт?" role="alertdialog" size="s" initialFocus="[data-cancel]">
      <form class="stack" onSubmit={submit} noValidate>
        <div class="acc-warning">
          <p><strong>Это нельзя отменить.</strong> С сервера удалятся аккаунт, весь синхронизированный прогресс, история повторений, настройки и заметки.</p>
          <p>На этом устройстве прогресс останется. На других устройствах после выхода он тоже останется только локально.</p>
        </div>
        {needPassword && (
          <Field label="Пароль для подтверждения" error={error}>
            {(p) => <PasswordInput {...p} name="password" autoComplete="current-password" value={password} onInput={(ev) => { setPassword(ev.currentTarget.value); setError(''); }} />}
          </Field>
        )}
        {formError && <p class="acc-form-error" role="alert">{formError}</p>}
        <div class="row acc-dialog-actions">
          <Button variant="secondary" data-cancel onClick={onClose}>Отмена</Button>
          <Button type="submit" variant="danger" icon={Trash2} loading={busy}>Удалить навсегда</Button>
        </div>
      </form>
    </Dialog>
  );
}

/** `active`: the panel is on screen (it stays mounted while hidden, so half-filled forms survive a tab change). */
export function Profile({ active = true, onAvatar }) {
  const u = user.value;
  const [pwOpen, setPwOpen] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [offer, setOffer] = useState({ google: false, telegram: false });
  useEffect(() => { refreshUser(); providers().then(setOffer); }, []);
  if (!u) return null;
  const hasPassword = u.hasPassword ?? Boolean(u.email);
  const signOut = async () => {
    setLeaving(true);
    try {
      await logout();
      toast('Выход выполнен. Прогресс остался на этом устройстве.');
    } catch (err) { // the storage could not be read: the account stays open
      toast(err.message, { tone: 'error' });
    } finally {
      setLeaving(false);
    }
  };
  return (
    <div class="stack acc-profile">
      <Card padding="l" class="acc-card">
        <h2 class="acc-card__title">Данные аккаунта</h2>
        <NameCard u={u} />
        <div class="acc-row">
          <Avatar user={u} />
          <div class="acc-row__text">
            <p class="acc-row__label">Аватар</p>
            <p class="muted">Рисунок из набора, первая буква имени или своя картинка.</p>
          </div>
          <Button variant="secondary" aria-label="Сменить аватар" onClick={onAvatar}>Сменить</Button>
        </div>
        {u.email ? <EmailRow u={u} /> : <AddEmailRow />}
        <TelegramRow u={u} offered={offer.telegram && !isTelegram.value} />
        {(u.google || (offer.google && !isTelegram.value)) && <GoogleRow u={u} />}
      </Card>

      <DailyMessage linked={Boolean(u.telegram)} offered={offer.telegram} active={active} />
      <Reminders active={active} />
      <MonthlyMessage active={active} />
      <SyncCard />

      <Card padding="l" class="acc-card">
        <h2 class="acc-card__title">Безопасность</h2>
        {u.email && (
          <div class="acc-row">
            <KeyRound class="acc-row__icon" aria-hidden="true" />
            <div class="acc-row__text">
              <p class="acc-row__label">Пароль</p>
              <p class="muted">{hasPassword ? 'После смены пароля другие устройства продолжат работать до выхода.' : 'Пароль ещё не задан.'}</p>
            </div>
            <Button variant="secondary" onClick={() => setPwOpen(true)}>{hasPassword ? 'Сменить' : 'Задать'}</Button>
          </div>
        )}
        <div class="acc-row">
          <LogOut class="acc-row__icon" aria-hidden="true" />
          <div class="acc-row__text">
            <p class="acc-row__label">Выйти</p>
            <p class="muted">Прогресс останется в твоём профиле на этом устройстве. После выхода откроется отдельный гостевой профиль.{isTelegram.value ? ' В Telegram вход выполнится снова при следующем открытии.' : ''}</p>
          </div>
          <Button variant="secondary" icon={LogOut} loading={leaving} onClick={signOut}>Выйти</Button>
        </div>
      </Card>

      <Card padding="l" class="acc-card acc-danger">
        <h2 class="acc-card__title">Удаление аккаунта</h2>
        <p class="muted">Удалит аккаунт и всё, что хранится на сервере. Прогресс на этом устройстве останется.</p>
        <div class="row">
          <Button variant="danger" icon={Trash2} onClick={() => setDelOpen(true)}>Удалить аккаунт</Button>
        </div>
      </Card>

      <PasswordDialog open={pwOpen} onClose={() => setPwOpen(false)} needCurrent={hasPassword} />
      <DeleteDialog open={delOpen} onClose={() => setDelOpen(false)} needPassword={hasPassword} />
    </div>
  );
}

function Proposal({row}){
 if(!row.scope.startsWith('addition:'))return <><h3>{row.scope}</h3><p>Оригинал · {row.original}</p><p>Правка · {row.replacement}</p></>;
 const w=JSON.parse(row.replacement);
 return <><h3>Новое слово · {w.en}</h3><p>{w.level} · {w.pos} · {w.ru}</p><p lang="en">{w.def}</p><p lang="en">{w.ex}</p><p>{w.exRu}</p></>;
}
export function ReviewQueue(){
 const [rows,set]=useState([]),[error,fail]=useState('');
 useEffect(()=>{reviewApi.get('/api/review').then(v=>{if(Array.isArray(v))set(v)}).catch(()=>{})},[]);
 async function decide(id,decision){
  try{await reviewApi.post('/api/review',{id,decision});set(rows=>rows.filter(r=>r.id!==id))}
  catch{fail('Не удалось передать решение. Обнови страницу.')}
 }
 if(!rows.length)return null;
 return <section><h2>Проверка материалов</h2>{error&&<p role="alert">{error}</p>}
 {rows.map(r=><article key={r.id} class="panel"><Proposal row={r}/>
 <button onClick={()=>decide(r.id,'approved')}>Одобрить и опубликовать</button> <button onClick={()=>decide(r.id,'rejected')}>Отклонить</button></article>)}</section>
}
