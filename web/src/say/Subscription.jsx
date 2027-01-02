// «Подписка» in the style «Wordroom 2.0». The state, the prices, the promo code, the orders and the button are those
// of views/plus/Plus.jsx; only the hero, the choice of the term and the questions are drawn here.
import { useState } from 'preact/hooks';
import { Check, ChevronDown } from 'lucide-preact';
import { Button, Chip, ErrorState, Skeleton } from '../components/index.js';
import { useAsync } from '../lib/hooks.js';
import { discount, formatMoney, loadPlans, perMonth, plus, statusText, subscriptionActive } from '../lib/plus.js';
import { user } from '../lib/store.js';
import { Content, PaymentNote } from '../views/plus/Plus.jsx';
import { Numeral } from './Dials.jsx';
import { Brand } from './Header.jsx';
import './home.css';
import './subscription.css';

const questions = [
  ['Можно ли заниматься бесплатно?', 'Да. Карточки, словарь, упражнения и подготовка к экзаменам доступны без подписки.'],
  ['Когда начнётся подписка?', 'Срок идёт с момента активации. При продлении новый срок добавляется к оставшимся дням.'],
  ['Будут ли автоматические списания?', 'Нет. Платёж разовый. Ты сам решаешь, продлевать ли подписку.'],
];

function Pass({ title }) {
  return (
    <div class="sp-art" aria-hidden="true">
      <div class="sp-pass">
        <svg class="sp-waves" viewBox="0 0 400 244" fill="none" preserveAspectRatio="none">
          {Array.from({ length: 43 }, (_, i) => (
            <path key={i} d={`M-20 ${118+i*3} C112 ${-4+i*4.6} 186 ${315-i*3.4} 288 ${108+i*1.9} S412 ${116+i*5.2} 442 ${i*4-42}`} />
          ))}
        </svg>
        <Brand />
        <span class="sp-term">{title}</span>
        <span class="sp-stamp"><i/><i/><i/><i/><i/></span>
      </div>
    </div>
  );
}

function PlanOption({ plan, currency, selected, onSelect }) {
  const amount = formatMoney(plan.price, currency);
  const monthly = perMonth(plan), off = discount(plan);
  const hint = monthly ? `${monthly * plan.months === plan.price ? '' : '≈ '}${formatMoney(monthly, currency)} в месяц`
    : plan.months ? 'За один месяц' : 'Без ограничения срока';
  const old = off > 0 ? formatMoney(plan.oldPrice, currency) : '';
  return (
    <label class="sp-choice">
      <input type="radio" name="term" value={plan.id} checked={selected} onChange={() => onSelect(plan.id)}
        aria-label={`${plan.title}, ${amount}, ${hint}${old ? `, вместо ${old}, скидка ${off} %` : ''}`} />
      <span class="sp-tick" aria-hidden="true">{selected && <Check size={17} strokeWidth={2.4}/>}</span>
      <span class="sp-duration">{plan.title}</span>
      <span class="sp-amount" aria-hidden="true">
        {plan.price % 100 === 0 && currency === 'BYN'
          ? <><Numeral value={plan.price / 100}/>{currency}</>
          : <b>{amount}</b>}
      </span>
      <span class="sp-hint" aria-hidden="true">{old && <><s>{old}</s> <Chip tone="good" size="s">−{off}&nbsp;%</Chip><br/></>}{hint}</span>
    </label>
  );
}

function Terms({ plan, onSelect, plans, currency, payments, forever, canOrder, choosing, orderError, order, verbFor }) {
  if (!plan) return null;
  return (
    <section aria-labelledby="sp-plans">
      <div class="sp-section-head">
        <h2 id="sp-plans">Выбери срок</h2>
        <p>Разовый платёж без автопродления</p>
      </div>
      <PaymentNote payments={payments} forever={forever} />
      {orderError && <p class="plus-error" role="alert">{orderError}</p>}
      <div class="sp-plans" role="radiogroup" aria-labelledby="sp-plans">
        {plans.map(item => <PlanOption key={item.id} plan={item} currency={currency} selected={item.id === plan.id} onSelect={onSelect}/>)}
      </div>
      <div class="sp-summary">
        <p role="status" aria-atomic="true">Итого <strong>{formatMoney(plan.price, currency)}</strong></p>
        {canOrder && <Button size="l" loading={Boolean(choosing)} onClick={() => order(plan)} aria-label={`${verbFor(plan)}: ${plan.title}`}>{verbFor(plan)}</Button>}
      </div>
    </section>
  );
}

export default function Subscription() {
  const { data, error, slow, reload } = useAsync(loadPlans, []);
  const [chosen, select] = useState(null);
  const account = user.value?.id;
  const plan = data && (data.plans.find(p => p.id === chosen) ?? data.plans[0]);
  const active = account !== undefined && subscriptionActive(plus.value);
  return (
    <div class="sb-page sp-page">
      <div class="sp-wrap">
        <section class="sp-hero" aria-labelledby="sp-title">
          <div class="sp-intro">
            <h1 id="sp-title">Подписка</h1>
            <p>Твоя поддержка помогает оплачивать сервер и&nbsp;готовить новые материалы для занятий.</p>
            <div class="sp-access"><Check size={17} aria-hidden="true"/>{active ? statusText(plus.value) : 'Все занятия доступны бесплатно'}</div>
          </div>
          <Pass title={plan?.title}/>
        </section>

        <div class="sp-content plus-page">
          {data ? <Content key={account ?? 'guest'} data={data} signedIn={account !== undefined}
            terms={props => <Terms {...props} plan={plan} onSelect={select}/>}/>
            : error ? <ErrorState error={error} onRetry={reload}/> : slow && <Skeleton lines={5}/>}
        </div>

        <section class="sp-faq" aria-labelledby="sp-faq">
          <h2 id="sp-faq">О подписке</h2>
          <div>
            {questions.map(([question, answer]) => (
              <details key={question} name="subscription-questions">
                <summary>{question}<ChevronDown size={19} aria-hidden="true"/></summary>
                <p>{answer}</p>
              </details>
            ))}
            <p class="sp-partner"><a href="#/partner">Ты репетитор? Приглашай учеников и получай часть от их подписки</a></p>
          </div>
        </section>
      </div>
    </div>
  );
}
