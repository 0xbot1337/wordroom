// «Подписка» (/plus): state of the subscription, plans, promo code, orders and how to pay through ERIP.
// Prices come from the server (GET /api/plans). Nothing on the site is closed without a subscription: keep the
// copy here honest when that changes.
import { useEffect, useRef, useState } from 'preact/hooks';
import { BadgeCheck, ExternalLink, Infinity as Forever, LogIn, RefreshCw, Ticket } from 'lucide-preact';
import { Button, Card, Chip, ErrorState, Field, Skeleton, TextInput } from '../../components/index.js';
import { user } from '../../lib/store.js';
import { useAsync } from '../../lib/hooks.js';
import { toast } from '../../lib/toast.js';
import {
  activatePromo, createOrder, discount, formatDate, formatMoney, loadPlans, perMonth, plus, refreshPlus, statusText,
  subscriptionActive,
} from '../../lib/plus.js';
import { CopyButton } from './CopyButton.jsx';
import './plus.css';

const failed = (err) => err?.message || 'Не получилось. Попробуй ещё раз.';

function Status({ state }) {
  const active = subscriptionActive(state);
  const Icon = state.forever ? Forever : active ? BadgeCheck : Ticket;
  return (
    <Card padding="l" class={`plus-status${active ? ' plus-status--on' : ''}`}>
      <Icon class="plus-status__icon" aria-hidden="true" />
      <div class="stack stack--s">
        <h2 class="plus-title">Твоя подписка</h2>
        <p role="status">{statusText(state)}</p>
        {!state.forever && active && <p class="muted">Новый срок прибавится к концу текущего, дни не пропадут.</p>}
      </div>
    </Card>
  );
}

function Plan({ plan, currency, action }) {
  const month = perMonth(plan);
  const off = discount(plan);
  const id = `plan-${plan.id}`;
  return (
    <li class="card plus-plan" aria-labelledby={id}>
      <h3 id={id} class="plus-plan__title">{plan.title}</h3>
      <div class="plus-plan__price">
        <strong class="tabular">{formatMoney(plan.price, currency)}</strong>
        {off > 0 && (
          <span class="plus-plan__old tabular">
            <span class="visually-hidden">вместо </span><s>{formatMoney(plan.oldPrice, currency)}</s>
            <Chip tone="good" size="s"><span class="visually-hidden">скидка </span>−{off}&nbsp;%</Chip>
          </span>
        )}
      </div>
      {plan.months === null && <p class="muted plus-plan__note">Без срока окончания</p>}
      {month && (
        <p class="muted plus-plan__note tabular">
          {month * plan.months === plan.price ? '' : '≈\u00a0'}{formatMoney(month, currency)} в месяц
        </p>
      )}
      {action}
    </li>
  );
}

function PromoForm({ forever }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  const last = useRef(null);
  // A "forever" code removes the form with the focused button: the answer takes the focus.
  useEffect(() => { if (forever && done) last.current?.focus(); }, [forever, done]);
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const input = e.currentTarget.elements.promo;
    setDone('');
    if (!code.trim()) {
      setError('Введи промокод.');
      input.focus();
      return;
    }
    setBusy(true);
    setError('');
    try {
      const state = await activatePromo(code);
      setCode('');
      setDone(`Код принят. ${statusText(state)}`);
    } catch (err) {
      setError(failed(err));
      input.focus();
    } finally {
      setBusy(false);
    }
  };
  if (forever) return <p ref={last} tabIndex={-1} class={done ? 'plus-promo__done' : 'muted'}>{done || 'У тебя бессрочная подписка, промокод не нужен.'}</p>;
  return (
    <form class="plus-promo" onSubmit={submit} noValidate>
      <Field label="Промокод" error={error} hint="12 букв и цифр. Регистр и дефисы не важны. На одном аккаунте код срабатывает один раз.">
        {(p) => (
          <TextInput
            {...p}
            name="promo"
            autoComplete="off"
            autoCapitalize="characters"
            spellcheck={false}
            maxLength={60}
            placeholder="XXXX-XXXX-XXXX"
            value={code}
            onInput={(e) => { setCode(e.currentTarget.value); setError(''); }}
          />
        )}
      </Field>
      <Button type="submit" loading={busy}>Активировать</Button>
      <p class="plus-promo__done" role="status">{done}</p>
    </form>
  );
}

/** An unpaid order with the steps to pay it, or why it cannot or need not be paid. */
function OpenOrder({ order, title, focused, forever }) {
  const [busy, setBusy] = useState(false);
  const heading = useRef(null);
  useEffect(() => {
    if (focused) heading.current?.focus();
  }, [focused]);
  const check = async () => {
    setBusy(true);
    try {
      const state = await refreshPlus();
      if (state.orders.find((o) => o.number === order.number)?.state === 'pending') toast('Оплата пока не подтверждена.', { id: 'plus-order' });
    } catch (err) {
      toast(failed(err), { tone: 'error', id: 'plus-order' });
    } finally {
      setBusy(false);
    }
  };
  const { pay } = order;
  return (
    <li class="card plus-order">
      <div class="row row--between">
        <h3 ref={heading} tabIndex={-1} class="plus-order__title">{title}, {formatMoney(order.amount, order.currency)}</h3>
        {pay ? <Chip tone="warn">Ждёт оплаты</Chip> : <Chip>Не оплачен</Chip>}
      </div>
      {pay ? (
        <>
          <ol class="plus-steps">
            <li>Открой раздел ЕРИП в приложении или на сайте своего банка.</li>
            {pay.path && <li>Найди услугу: <strong>{pay.path}</strong></li>}
            <li>
              Введи номер заказа: <strong class="plus-order__number tabular">{order.number}</strong>
              <div class="plus-steps__action"><CopyButton text={order.number}>Скопировать номер</CopyButton></div>
            </li>
            <li>Проверь сумму, {formatMoney(order.amount, order.currency)}, и подтверди платёж.</li>
          </ol>
          <p class="muted">
            {pay.manual
              ? 'Платежи сверяет владелец сайта, поэтому подписка включится не сразу. Состояние заказа видно здесь.'
              : 'Подписка включится сама, когда придёт подтверждение платежа.'}
          </p>
          <div class="row">
            {pay.url && <Button href={pay.url} target="_blank" rel="noopener noreferrer" iconRight={ExternalLink}>Перейти к оплате</Button>}
            <Button variant="secondary" icon={RefreshCw} loading={busy} onClick={check}>Проверить оплату</Button>
          </div>
        </>
      ) : (
        <p class="muted">
          Заказ {order.number}. {forever ? 'У тебя бессрочная подписка, платить по нему не нужно.' : 'Сейчас его нельзя оплатить.'}
          {' '}Если платёж уже прошёл, заказ останется здесь до проверки.
        </p>
      )}
    </li>
  );
}

function Content({ data, signedIn }) {
  const { plans, currency, payments } = data;
  const state = plus.value;
  const [error, setError] = useState(null);
  const [choosing, setChoosing] = useState('');
  const [orderError, setOrderError] = useState('');
  const [fresh, setFresh] = useState('');
  const load = () => {
    setError(null);
    refreshPlus().catch(setError);
  };
  useEffect(() => { if (signedIn) load(); }, [signedIn]);

  const orders = state?.orders ?? [];
  const open = orders.filter((o) => o.state === 'pending');
  const closed = orders.filter((o) => o.state !== 'pending');
  // The payment is made in another app: look again when the learner comes back.
  useEffect(() => {
    if (!open.length) return undefined;
    const look = () => { if (document.visibilityState === 'visible') refreshPlus().catch(() => {}); };
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [open.length > 0]);

  const titleOf = (id) => plans.find((p) => p.id === id)?.title ?? 'Подписка';
  const order = async (plan) => {
    if (choosing) return;
    setChoosing(plan.id);
    setOrderError('');
    setFresh('');
    try {
      setFresh((await createOrder(plan.id)).number);
    } catch (err) {
      setOrderError(failed(err));
    } finally {
      setChoosing('');
    }
  };
  const verbFor = (plan) => (subscriptionActive(state) && plan.months !== null ? 'Продлить' : 'Оформить');
  const canOrder = payments && state && !state.forever;
  // While payments are closed the code is the only thing to do here, so it comes before the prices.
  const promo = signedIn && state && (
    <section class="section" aria-labelledby="plus-code">
      <h2 id="plus-code" class="plus-title">Есть промокод?</h2>
      <Card padding="l"><PromoForm forever={state.forever} /></Card>
    </section>
  );

  return (
    <>
      {!signedIn && (
        <Card padding="l" class="plus-status">
          <LogIn class="plus-status__icon" aria-hidden="true" />
          <div class="stack stack--s">
            <h2 class="plus-title">Сначала войди</h2>
            <p>Подписка привязана к аккаунту. После входа здесь можно активировать промокод{payments ? ' или оформить заказ' : ''}.</p>
            <div class="row"><Button href="#/account">Войти</Button></div>
          </div>
        </Card>
      )}
      {signedIn && (state ? <Status state={state} /> : error ? <ErrorState error={error} onRetry={load} /> : <Skeleton lines={2} />)}

      {open.length > 0 && (
        <section class="section" aria-labelledby="plus-pay">
          <h2 id="plus-pay" class="plus-title">{open.some((o) => o.pay) ? 'Как оплатить через ЕРИП' : 'Неоплаченные заказы'}</h2>
          <ul role="list" class="stack">
            {open.map((o) => <OpenOrder key={o.number} order={o} title={titleOf(o.plan)} focused={o.number === fresh} forever={state.forever} />)}
          </ul>
        </section>
      )}

      {!payments && promo}

      <section class="section" aria-labelledby="plus-plans">
        <h2 id="plus-plans" class="plus-title">Сроки и цены</h2>
        {!payments && <p class="plus-note">Оплата откроется позже. Сейчас подписку можно включить промокодом.</p>}
        {payments && !state?.forever && <p>Оплата через ЕРИП. После оформления здесь появятся номер заказа и шаги оплаты.</p>}
        {orderError && <p class="plus-error" role="alert">{orderError}</p>}
        <ul role="list" class="plus-plans">
          {plans.map((plan) => (
            <Plan
              key={plan.id}
              plan={plan}
              currency={currency}
              action={canOrder && (
                <Button
                  variant="secondary"
                  block
                  loading={choosing === plan.id}
                  disabled={Boolean(choosing) && choosing !== plan.id}
                  aria-label={`${verbFor(plan)}: ${plan.title}`}
                  onClick={() => order(plan)}
                >
                  {verbFor(plan)}
                </Button>
              )}
            />
          ))}
        </ul>
        <p class="muted">Платёж разовый, автоматических списаний нет.</p>
      </section>

      {payments && promo}

      {closed.length > 0 && (
        <section class="section" aria-labelledby="plus-history">
          <h2 id="plus-history" class="plus-title">Прошлые заказы</h2>
          <ul role="list" class="plus-history">
            {closed.map((o) => (
              <li key={o.number}>
                <span>{titleOf(o.plan)}, {formatMoney(o.amount, o.currency)} <span class="muted tabular">№ {o.number}</span></span>
                {o.state === 'paid' ? <Chip tone="good" size="s">Оплачен {formatDate(o.paidAt)}</Chip> : <Chip size="s">Отменён</Chip>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export default function Plus() {
  const { data, error, slow, reload } = useAsync(loadPlans, []);
  const account = user.value?.id;
  if (import.meta.env.MODE === 'redesign' && error?.code === 'no_server') {
    return (
      <div class="page plus-page">
        <header class="page-head"><h1>Подписка</h1></header>
        <section class="sd-demo" aria-labelledby="sd-plus-heading">
          <div>
            <h2 id="sd-plus-heading">Все занятия доступны без подписки</h2>
            <p>В тестовой версии оформление и оплата подписки отключены.</p>
          </div>
          <a class="sd-login" href="#/">К занятиям</a>
        </section>
      </div>
    );
  }
  return (
    <div class="page plus-page">
      <header class="page-head">
        <div class="page-head__text">
          <h1>Подписка</h1>
          <p class="page-head__lead">Это способ поддержать Wordroom: подписка помогает оплачивать сервер и готовить новые материалы.</p>
        </div>
      </header>
      <p class="plus-note">Сейчас весь сайт открыт и без подписки: за ней не спрятан ни один раздел. Срок подписки идёт с момента активации.</p>
      {data ? <Content key={account ?? 'guest'} data={data} signedIn={account !== undefined} />
        : error ? <ErrorState error={error} onRetry={reload} />
          : slow && <Skeleton lines={5} />}
      <p class="section"><a href="#/partner">Ты репетитор? Приглашай учеников и получай часть от их подписки</a></p>
    </div>
  );
}
