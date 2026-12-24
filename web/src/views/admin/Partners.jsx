// «Партнёры» in the admin panel: applications of tutors, percent, payouts written down by hand.
import { useEffect, useState } from 'preact/hooks';
import { api } from '../../lib/api.js';
import { formatDate, formatMoney } from '../../lib/plus.js';
import { inviteLink } from '../../lib/referral.js';

const STATES = { pending: 'Ждёт решения', active: 'Работает', blocked: 'Отключён' };
/** «12,50» → 1250 kopecks, or null. */
export const toKopecks = (text) => (/^\d{1,6}([.,]\d{1,2})?$/.test(text.trim()) ? Math.round(Number(text.trim().replace(',', '.')) * 100) : null);

export default function Partners({ fail }) {
  const [data, set] = useState(null);
  const [message, say] = useState('');
  const load = () => api.get('/api/admin/partners').then(set, fail);
  useEffect(() => { load(); }, []);
  const send = async (path, body, done) => {
    say('');
    try { await api.post(`/api/admin/partners${path}`, body); say(done); await load(); } catch (err) { if ([401, 403].includes(err.status)) fail(err); else say(err.message); }
  };
  const payout = (e, p) => {
    e.preventDefault();
    const form = e.currentTarget;
    const amount = toKopecks(form.elements.amount.value);
    if (!amount) { say('Сумма в рублях, например 12,50.'); return; }
    send('/payout', { id: p.id, amount, note: form.elements.note.value }, 'Выплата записана.').then(() => form.reset());
  };
  if (!data) return <p>Загрузка…</p>;
  const money = (n) => (n < 0 ? `−${formatMoney(-n, data.currency)}` : formatMoney(n, data.currency));
  return (
    <div class="desk">
      <p><small>Деньги репетитору ты отправляешь сам, вне сайта. Здесь выплата только записывается, чтобы остаток сходился.</small></p>
      {message && <p role="status">{message}</p>}
      {!data.partners.length && <p>Заявок пока нет. Страница для репетиторов: {location.origin}/#/partner</p>}
      {data.partners.map((p) => (
        <div key={p.id} class="panel desk">
          <strong>{p.name} · {STATES[p.state]}</strong>
          <p>{p.about}</p>
          <small>{p.account ? `Аккаунт № ${p.account}${p.email ? `, ${p.email}` : ''}` : 'Аккаунт удалён'}. Заявка от {formatDate(p.since)}. {p.state !== 'pending' && inviteLink(p.code)}</small>
          <p>Приглашено {p.invited}, купили {p.buyers}. Начислено {money(p.earned)}, выплачено {money(p.paid)}, <strong>к выплате {money(p.balance)}</strong>.</p>
          <div class="desk-row">
            {p.state !== 'active' && <button class="primary" onClick={() => send('', { id: p.id, state: 'active' }, 'Ссылка работает.')}>{p.state === 'pending' ? 'Одобрить' : 'Включить снова'}</button>}
            {p.state !== 'blocked' && <button onClick={() => send('', { id: p.id, state: 'blocked' }, 'Ссылка отключена.')}>{p.state === 'pending' ? 'Отклонить' : 'Отключить'}</button>}
            <label>Процент{' '}
              <input type="number" min={1} max={50} value={p.percent} style={{ width: '5rem' }}
                onChange={(e) => { const n = Number(e.currentTarget.value); if (Number.isInteger(n) && n >= 1 && n <= 50) send('', { id: p.id, percent: n }, 'Процент изменён для следующих покупок.'); }} />
            </label>
          </div>
          {p.balance > 0 && (
            <form class="desk-row" onSubmit={(e) => payout(e, p)}>
              <input name="amount" inputMode="decimal" placeholder="Сумма, BYN" aria-label="Сумма выплаты" required />
              <input name="note" maxLength={200} placeholder="Заметка" aria-label="Заметка к выплате" />
              <button>Записать выплату</button>
            </form>
          )}
        </div>
      ))}
    </div>
  );
}
