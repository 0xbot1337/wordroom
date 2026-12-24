// «Подписки» in the admin panel: promo codes, orders and the subscription of one account
// (server/src/routes/plus.js). `fail` shows an error and closes the panel when the access has expired.
import { useEffect, useState } from 'preact/hooks';
import { ConfirmDialog } from '../../components/index.js';
import { api } from '../../lib/api.js';
import { formatDate, formatMoney, statusText } from '../../lib/plus.js';
import { CopyButton } from '../plus/CopyButton.jsx';

const URL = '/api/admin/plus/';
const TABS = { promo: 'Промокоды', orders: 'Заказы', account: 'Аккаунт' };
const STATES = { pending: 'Ждут оплаты', paid: 'Оплаченные', cancelled: 'Отменённые' };
const PROBLEMS = {
  already_paid: 'заказ уже был оплачен или подтверждён вручную',
  unknown_order: 'заказа с таким номером нет',
  mismatch: 'сумма или валюта не совпала с заказом',
  no_account: 'аккаунт заказа удалён',
};
const SOURCES = { promo: 'промокод', order: 'заказ', grant: 'выдана вручную' };

/** GET `path`, again when it or `version` changes (the old rows stay on screen for a new version). */
function useList(path, version, fail) {
  const [got, set] = useState({});
  useEffect(() => {
    let live = true;
    api.get(URL + path).then((data) => { if (live) set({ path, data }); }, (e) => { if (live) fail(e); });
    return () => { live = false; };
  }, [path, version]);
  return got.path === path ? got.data : null;
}

function Pages({ page, more, go }) {
  if (!page && !more) return null;
  return (
    <div class="desk-row">
      <button disabled={!page} onClick={() => go(page - 1)}>Назад</button>
      {page + 1}
      <button disabled={!more} onClick={() => go(page + 1)}>Дальше</button>
    </div>
  );
}

function PlanSelect({ plans }) {
  return (
    <label>Срок{' '}
      <select name="plan" required>{plans.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select>
    </label>
  );
}

function Batch({ batch, title, open, ask }) {
  const used = batch.codes.reduce((n, c) => n + c.used, 0);
  const live = batch.expired ? [] : batch.codes.filter((c) => !c.disabled && c.used < batch.uses);
  return (
    <details class="panel" open={open}>
      <summary>
        {title}. Активаций {used} из {batch.codes.length * batch.uses}{batch.note && `. ${batch.note}`}
      </summary>
      <div class="desk">
        <small>
          Партия № {batch.id} от {formatDate(batch.created)}. Кодов {batch.codes.length}, на каждый активаций {batch.uses}.
          {' '}{batch.expires ? `${batch.expired ? 'Срок вышел' : 'Действует до'} ${formatDate(batch.expires)}.` : 'Без срока действия.'}
        </small>
        {live.length > 0 && (
          <div class="desk-row">
            <CopyButton text={live.map((c) => c.code).join('\n')}>Скопировать коды ({live.length})</CopyButton>
            <button onClick={() => ask({
              title: 'Отключить всю партию?',
              text: 'Неиспользованные коды перестанут работать, включить их снова нельзя. Уже активированные подписки останутся.',
              label: 'Отключить партию',
              path: 'promo/disable',
              body: { batch: String(batch.id) },
            })}>Отключить партию</button>
          </div>
        )}
        <ul role="list" class="desk">
          {batch.codes.map((c) => (
            <li key={c.id} class="desk-row">
              <code>{c.code}</code>
              <small>
                {c.disabled ? 'Отключён. ' : ''}Активаций {c.used} из {batch.uses}
                {c.accounts.length > 0 && `, аккаунты: ${c.accounts.map((id) => `№ ${id}`).join(', ')}`}
              </small>
              {live.includes(c) && (
                <>
                  <CopyButton text={c.code} aria-label={`Скопировать ${c.code}`} />
                  <button aria-label={`Отключить ${c.code}`} onClick={() => ask({
                    title: `Отключить код ${c.code}?`,
                    text: 'Включить его снова нельзя. Уже активированные подписки останутся.',
                    label: 'Отключить код',
                    path: 'promo/disable',
                    body: { code: String(c.id) },
                  })}>Отключить</button>
                </>
              )}
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}

function Promo({ plans, titleOf, version, refresh, ask, fail }) {
  const [page, go] = useState(0);
  const [busy, wait] = useState(false);
  const [made, setMade] = useState(null);
  const data = useList(`promo?page=${page}`, version, fail);
  async function create(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const { plan, count, uses, expires, note } = Object.fromEntries(new FormData(form));
    wait(true);
    setMade(null);
    try {
      const res = await api.post(`${URL}promo`, {
        plan,
        count: Number(count),
        uses: Number(uses),
        expires: expires ? new Date(`${expires}T23:59:59`).toISOString() : null, // through the chosen day
        note,
      });
      setMade(res);
      form.reset();
      go(0);
      refresh();
    } catch (err) {
      fail(err);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <form class="panel desk" onSubmit={create}>
        <h3>Новые промокоды</h3>
        <PlanSelect plans={plans} />
        <label>Сколько кодов<input name="count" type="number" min={1} max={200} defaultValue={1} required /></label>
        <label>Сколько аккаунтов может активировать каждый код<input name="uses" type="number" min={1} max={1000} defaultValue={1} required /></label>
        <label>Действуют до конца дня (можно не указывать)<input name="expires" type="date" /></label>
        <label>Заметка, видна только здесь<input name="note" maxLength={200} /></label>
        <button class="primary" disabled={busy}>Создать</button>
      </form>
      {made && (
        <div class="panel desk" role="status">
          <strong>Готово. Новых кодов: {made.codes.length}</strong>
          <div class="desk-row"><CopyButton text={made.codes.join('\n')}>Скопировать новые коды</CopyButton></div>
        </div>
      )}
      {!data ? <p role="status">Загружаем…</p> : !data.batches.length ? <p>Промокодов пока нет.</p>
        : data.batches.map((b) => <Batch key={b.id} batch={b} title={titleOf(b.plan)} open={b.id === made?.batch} ask={ask} />)}
      <Pages page={page} more={data?.more} go={go} />
    </>
  );
}

function Orders({ titleOf, version, ask, fail }) {
  const [state, choose] = useState('pending');
  const [page, go] = useState(0);
  const data = useList(`orders?state=${state}&page=${page}`, version, fail);
  const act = (order, action) => {
    const sum = formatMoney(order.amount, order.currency);
    const paid = order.state === 'paid';
    ask({
      path: 'orders',
      body: { id: String(order.id), action },
      ...(action === 'confirm'
        ? { title: `Подтвердить оплату ${sum}?`, text: `Проверь по выписке ЕРИП, что по заказу ${order.number} пришло ровно ${sum}. Подписка включится сразу.`, label: 'Подтвердить оплату', tone: 'primary' }
        : { title: `Отменить заказ ${order.number}?`, text: paid ? 'Срок этого заказа вычтется из подписки. Деньги сайт не возвращает, это нужно сделать отдельно.' : 'Ученик увидит, что заказ отменён.', label: 'Отменить заказ' }),
    });
  };
  return (
    <>
      <div class="desk-row">
        {Object.entries(STATES).map(([key, label]) => (
          <button key={key} aria-pressed={state === key} onClick={() => { choose(key); go(0); }}>{label}</button>
        ))}
      </div>
      {data?.problems.length > 0 && (
        <section class="panel desk">
          <h3>Платежи, которые нужно проверить</h3>
          {data.problems.map((p) => (
            <p key={p.payment}>
              {formatDate(p.created)}: {formatMoney(p.amount, p.currency)}, заказ {p.number}, {PROBLEMS[p.result]}. <small>Платёж {p.payment}</small>
            </p>
          ))}
        </section>
      )}
      {!data ? <p role="status">Загружаем…</p> : !data.orders.length ? <p>Таких заказов нет.</p>
        : data.orders.map((o) => (
          <article key={o.id} class="panel desk">
            <strong>{titleOf(o.plan)}, {formatMoney(o.amount, o.currency)}</strong>
            <p>Заказ {o.number} от {formatDate(o.created)}{o.paid && `, оплата подтверждена ${formatDate(o.paid)}`}</p>
            <small>{o.account ? `№ ${o.account} ${o.name || 'Без имени'} ${o.email ?? ''}` : 'Аккаунт удалён'}</small>
            <div class="desk-row">
              <CopyButton text={o.number}>Скопировать номер</CopyButton>
              {!o.paid && o.account && <button class="primary" onClick={() => act(o, 'confirm')}>Подтвердить оплату</button>}
              {o.state !== 'cancelled' && <button onClick={() => act(o, 'cancel')}>Отменить</button>}
            </div>
          </article>
        ))}
      <Pages page={page} more={data?.more} go={go} />
    </>
  );
}

function Account({ plans, titleOf, version, ask, fail }) {
  const [view, set] = useState(null);
  const [busy, wait] = useState(false);
  async function run(call) {
    wait(true);
    try {
      set(await call());
    } catch (err) {
      fail(err);
    } finally {
      wait(false);
    }
  }
  const load = (id) => run(() => api.get(`${URL}account?id=${encodeURIComponent(id)}`));
  useEffect(() => { if (view) load(view.id); }, [version]);
  return (
    <>
      <form class="panel desk" onSubmit={(e) => { e.preventDefault(); set(null); load(e.currentTarget.elements.id.value.trim()); }}>
        <label>Номер аккаунта (есть в разделе «Аккаунты»)<input name="id" inputMode="numeric" pattern="[0-9]{1,18}" required /></label>
        <button class="primary" disabled={busy}>Показать</button>
      </form>
      {view && (
        <section class="panel desk">
          <h3>№ {view.id} {view.name || 'Без имени'}</h3>
          {view.email && <p>{view.email}</p>}
          <p role="status"><strong>{statusText(view)}</strong></p>
          {!view.forever && (
            <form class="desk" onSubmit={(e) => {
              e.preventDefault();
              const plan = e.currentTarget.elements.plan.value;
              run(() => api.post(`${URL}grant`, { account: String(view.id), plan }));
            }}>
              <PlanSelect plans={plans} />
              <button disabled={busy}>Выдать подписку</button>
            </form>
          )}
          {view.active && (
            <div class="desk-row">
              <button disabled={busy} onClick={() => ask({
                title: `Отозвать подписку у аккаунта № ${view.id}?`,
                text: 'Подписка закончится сразу, вместе со всеми оплаченными и подаренными сроками.',
                label: 'Отозвать',
                path: 'revoke',
                body: { account: String(view.id) },
              })}>Отозвать подписку</button>
            </div>
          )}
          {view.periods.length > 0 && <h4>История</h4>}
          {view.periods.map((p, i) => (
            <p key={i}>
              {formatDate(p.granted)}: {titleOf(p.plan)}, {SOURCES[p.source]} {p.code ?? p.number ?? ''}{p.revoked && `, отозвана ${formatDate(p.revoked)}`}
            </p>
          ))}
        </section>
      )}
    </>
  );
}

export default function Plans({ fail }) {
  const [tab, show] = useState('promo');
  const [list, setList] = useState(null);
  const [version, bump] = useState(0);
  const [question, setQuestion] = useState({ open: false }); // the text stays while the dialog closes
  useEffect(() => { api.get('/api/plans').then(setList, fail); }, []);
  const refresh = () => bump((n) => n + 1);
  const ask = (next) => setQuestion({ ...next, open: true });
  const close = () => setQuestion((q) => ({ ...q, open: false }));
  const titleOf = (id) => list.plans.find((p) => p.id === id)?.title ?? id;
  async function confirm() {
    const { path, body } = question;
    close();
    try {
      await api.post(URL + path, body);
    } catch (err) {
      fail(err);
    }
    refresh();
  }
  if (!list) return <p role="status">Загружаем…</p>;
  const props = { plans: list.plans, titleOf, version, refresh, ask, fail };
  return (
    <section class="desk">
      <h2>Подписки</h2>
      <p>{list.payments ? 'Оплата включена: ученики могут оформлять заказы.' : 'Оплата выключена: на странице подписки работают только промокоды. Настройки оплаты описаны в .env.example (ERIP_…).'}</p>
      <div class="desk-row">
        {Object.entries(TABS).map(([key, label]) => <button key={key} aria-pressed={tab === key} onClick={() => show(key)}>{label}</button>)}
        <button onClick={refresh}>Обновить</button>
      </div>
      {tab === 'promo' && <Promo {...props} />}
      {tab === 'orders' && <Orders {...props} />}
      {tab === 'account' && <Account {...props} />}
      <ConfirmDialog
        open={question.open}
        title={question.title}
        text={question.text}
        confirmLabel={question.label}
        tone={question.tone ?? 'danger'}
        onClose={close}
        onConfirm={confirm}
      />
    </section>
  );
}
