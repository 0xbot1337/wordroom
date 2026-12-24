// «Репетиторам»: application, invitation link and earnings of a partner tutor (server/src/routes/partners.js).
import { useState } from 'preact/hooks';
import { Clock, Handshake, Share2 } from 'lucide-preact';
import { Button, Card, Chip, ErrorState, Field, Skeleton, Textarea, TextInput } from '../../components/index.js';
import { api } from '../../lib/api.js';
import { useAsync } from '../../lib/hooks.js';
import { user } from '../../lib/store.js';
import { formatDate, formatMoney } from '../../lib/plus.js';
import { inviteLink } from '../../lib/referral.js';
import { CopyButton } from '../plus/CopyButton.jsx';
import './partner.css';

const PLAN_NAMES = { month: '1 месяц', months3: '3 месяца', months6: '6 месяцев', year: '12 месяцев', forever: 'Навсегда' };

function Rules({ percent }) {
  return (
    <section class="section" aria-labelledby="partner-rules">
      <h2 id="partner-rules">Как это работает</h2>
      <ol class="partner-steps">
        <li>Отправь заявку. Владелец Wordroom проверит её и включит ссылку.</li>
        <li>Дай ссылку своим ученикам. Приглашение привязывается к новому аккаунту, который создан по ней.</li>
        <li>Когда приглашённый ученик оплачивает подписку, тебе начисляется {percent}% от суммы. Так с каждой его оплаты.</li>
        <li>Выплаты вручную: владелец связывается с тобой и отмечает их здесь.</li>
      </ol>
      <p class="muted">Подписка, включённая промокодом, ничего не начисляет. Если деньги вернули ученику, начисление отменяется. Имён и почты учеников здесь не видно.</p>
    </section>
  );
}

function Apply({ partner, percent, onDone }) {
  const [name, setName] = useState(partner?.name ?? user.value?.name ?? '');
  const [about, setAbout] = useState(partner?.about ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try { onDone(await api.post('/api/partner', { name, about })); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <Card padding="l">
      <form class="stack" onSubmit={submit}>
        <h2>{partner ? 'Заявка на рассмотрении' : `Приглашай учеников и получай ${percent}% с их подписки`}</h2>
        {partner && <p class="row"><Clock aria-hidden="true" /> Отправлена {formatDate(partner.since)}. Пока она не рассмотрена, данные можно поправить.</p>}
        <Field label="Имя, которое увидят ученики"><TextInput value={name} onInput={(e) => setName(e.currentTarget.value)} maxLength={60} required autoComplete="name" /></Field>
        <Field label="Кого и чему ты учишь"><Textarea value={about} onInput={(e) => setAbout(e.currentTarget.value)} maxLength={500} rows={3} required /></Field>
        {error && <p class="partner-error" role="alert">{error}</p>}
        <div class="row"><Button type="submit" loading={busy}>{partner ? 'Сохранить' : 'Отправить заявку'}</Button></div>
      </form>
    </Card>
  );
}

function Money({ label, value }) {
  return <div class="partner-stat"><dt>{label}</dt><dd>{value}</dd></div>;
}

function Active({ partner, currency }) {
  const link = inviteLink(partner.code);
  const money = (n) => (n < 0 ? `−${formatMoney(-n, currency)}` : formatMoney(n, currency));
  const share = () => navigator.share({ title: 'Wordroom', text: 'Учим английские слова в Wordroom. Вот моё приглашение:', url: link }).catch(() => {});
  return (
    <>
      {partner.state === 'blocked' ? <p class="partner-error">Ссылка отключена, новых начислений нет. Накопленное сохранилось.</p> : (
        <Card padding="l" class="stack">
          <h2>Твоя ссылка</h2>
          <p class="partner-link">{link}</p>
          <div class="row">
            <CopyButton text={link} variant="primary">Скопировать ссылку</CopyButton>
            {typeof navigator.share === 'function' && <Button variant="secondary" icon={Share2} onClick={share}>Поделиться</Button>}
          </div>
        </Card>
      )}
      <dl class="partner-stats">
        <Money label="Приглашено" value={partner.invited} />
        <Money label="Купили подписку" value={partner.buyers} />
        <Money label="Начислено" value={money(partner.earned)} />
        <Money label="Выплачено" value={money(partner.paid)} />
        <Money label="К выплате" value={money(partner.balance)} />
      </dl>
      <section class="section" aria-labelledby="partner-rewards">
        <h2 id="partner-rewards">Начисления</h2>
        {!partner.rewards.length && <p class="muted">Пока пусто. Начисление появится, когда приглашённый ученик оплатит подписку.</p>}
        <ul role="list" class="partner-rows">
          {partner.rewards.map((r) => (
            <li key={r.at + r.plan}>
              <span>{formatDate(r.at)}. {PLAN_NAMES[r.plan] ?? r.plan}, {money(r.price)} <span class="muted">× {r.percent}%</span></span>
              {r.cancelled ? <Chip size="s">Отменено</Chip> : <strong class="tabular">{money(r.amount)}</strong>}
            </li>
          ))}
        </ul>
      </section>
      {partner.payouts.length > 0 && (
        <section class="section" aria-labelledby="partner-payouts">
          <h2 id="partner-payouts">Выплаты</h2>
          <ul role="list" class="partner-rows">
            {partner.payouts.map((p) => <li key={p.at}><span>{formatDate(p.at)}{p.note && `. ${p.note}`}</span><strong class="tabular">{money(p.amount)}</strong></li>)}
          </ul>
        </section>
      )}
    </>
  );
}

function Signed() {
  const { data: loaded, error, slow, reload } = useAsync(() => api.get('/api/partner'), []);
  const [saved, setSaved] = useState(null);
  const data = saved ?? loaded;
  if (!data) return error ? <ErrorState error={error} onRetry={reload} /> : slow && <Skeleton lines={5} />;
  const { partner, percent, currency } = data;
  return (
    <>
      {partner && partner.state !== 'pending' ? <Active partner={partner} currency={currency} /> : <Apply partner={partner} percent={percent} onDone={setSaved} />}
      <Rules percent={percent} />
    </>
  );
}

export default function Partner() {
  const account = user.value?.id;
  return (
    <div class="page partner-page">
      <header class="page-head">
        <div class="page-head__text">
          <h1>Репетиторам</h1>
          <p class="page-head__lead">Веди своих учеников в Wordroom по личной ссылке и получай часть от их подписки.</p>
        </div>
      </header>
      {account === undefined ? (
        <Card padding="l" class="stack">
          <h2><Handshake aria-hidden="true" /> Сначала войди</h2>
          <p>Ссылка и начисления привязаны к аккаунту.</p>
          <div class="row"><Button href="#/account">Войти или создать аккаунт</Button></div>
        </Card>
      ) : <Signed key={account} />}
    </div>
  );
}
