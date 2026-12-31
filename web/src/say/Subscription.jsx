import { useState } from 'preact/hooks';
import { ArrowLeft, Check, ChevronDown, Info } from 'lucide-preact';
// This static preview has no billing server. Use the project's public plan definitions
// at build time, without a separate price list, an account request or a checkout.
import { CURRENCY, PLANS } from '../../../server/src/plans.js';
import { formatMoney, perMonth } from '../lib/plus.js';
import { PreviewBrand, ThemeSwitch } from './Header.jsx';
import { Numeral } from './Dials.jsx';
import brand from './say-by-day-dark.svg';
import './home.css';
import './subscription.css';

const questions = [
  ['Можно ли заниматься бесплатно?', 'Да. Карточки, словарь, упражнения и подготовка к экзаменам доступны без подписки.'],
  ['Когда начнётся подписка?', 'Срок идёт с момента активации. При продлении новый срок добавляется к оставшимся дням.'],
  ['Будут ли автоматические списания?', 'Нет. Платёж разовый. Ты сам решаешь, продлевать ли подписку.'],
];

function Pass({ plan }) {
  return (
    <div class="sp-art" aria-hidden="true">
      <div class="sp-pass">
        <svg class="sp-waves" viewBox="0 0 400 244" fill="none" preserveAspectRatio="none">
          {Array.from({ length: 43 }, (_, i) => (
            <path key={i} d={`M-20 ${118+i*3} C112 ${-4+i*4.6} 186 ${315-i*3.4} 288 ${108+i*1.9} S412 ${116+i*5.2} 442 ${i*4-42}`} />
          ))}
        </svg>
        <img src={brand} width="651" height="136" alt=""/>
        <span class="sp-term">{plan.title}</span>
        <span class="sp-stamp"><i/><i/><i/><i/><i/></span>
      </div>
    </div>
  );
}

function PlanOption({ plan, selected, onSelect }) {
  const amount = formatMoney(plan.price, CURRENCY);
  const monthly = perMonth(plan);
  const hint = monthly ? `≈ ${formatMoney(monthly, CURRENCY)} в месяц`
    : plan.months ? 'За один месяц' : 'Без ограничения срока';
  return (
    <label class="sp-choice">
      <input type="radio" name="term" value={plan.id} checked={selected}
        onChange={() => onSelect(plan)} aria-label={`${plan.title}, ${amount}, ${hint}`} />
      <span class="sp-tick" aria-hidden="true">{selected && <Check size={17} strokeWidth={2.4}/>}</span>
      <span class="sp-duration">{plan.title}</span>
      <span class="sp-amount" aria-hidden="true">
        {plan.price % 100 === 0
          ? <><Numeral value={plan.price / 100}/>{CURRENCY}</>
          : amount}
      </span>
      <span class="sp-hint">{hint}</span>
    </label>
  );
}

export default function Subscription() {
  const [plan, select] = useState(PLANS[0]);
  return (
    <div class="sb-page sp-page">
      <div class="sp-wrap">
        <header class="sp-header">
          <a class="sd-home-brand" href="#/" aria-label="Say by Day — на главную"><PreviewBrand/></a>
          <ThemeSwitch/>
          <a href="#/" class="sp-back"><ArrowLeft size={18} aria-hidden="true"/>На главную</a>
        </header>

        <section class="sp-hero" aria-labelledby="sp-title">
          <div class="sp-intro">
            <h1 id="sp-title">Подписка</h1>
            <p>Твоя поддержка помогает оплачивать сервер и&nbsp;готовить новые материалы для занятий.</p>
            <div class="sp-access"><Check size={17} aria-hidden="true"/>Все занятия доступны бесплатно</div>
          </div>
          <Pass plan={plan}/>
        </section>

        <section aria-labelledby="sp-plans">
          <div class="sp-section-head">
            <h2 id="sp-plans">Выбери срок</h2>
            <p>Разовый платёж без автопродления</p>
          </div>
          <div class="sp-plans" role="radiogroup" aria-labelledby="sp-plans">
            {PLANS.map(item => <PlanOption key={item.id} plan={item} selected={item.id === plan.id} onSelect={select}/>)}
          </div>
          <div class="sp-summary">
            <p role="status" aria-atomic="true">Итого <strong>{formatMoney(plan.price, CURRENCY)}</strong></p>
            <p><Info aria-hidden="true" size={17}/>В тестовой версии оплата отключена</p>
          </div>
        </section>

        <section class="sp-faq" aria-labelledby="sp-faq">
          <h2 id="sp-faq">О подписке</h2>
          <div>
            {questions.map(([question, answer]) => (
              <details key={question} name="subscription-questions">
                <summary>{question}<ChevronDown size={19} aria-hidden="true"/></summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
