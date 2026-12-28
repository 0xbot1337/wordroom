// «Сообщение в Telegram»: the word of the day and a reminder about the lesson, once a day (server/src/daily-bot.js).
import { signal } from '@preact/signals';
import { useRef, useState } from 'preact/hooks';
import { Button, Card, Field, Select, Toggle } from '../../components/index.js';
import { useAsync } from '../../lib/hooks.js';
import { user } from '../../lib/store.js';
import { toastError } from '../../lib/toast.js';
import { loadProfile, saveDaily, saveMonthly, saveProfile } from './profile-api.js';

const HOURS = Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: `${String(h).padStart(2, '0')}:00` }));
const deviceZone = () => {
  try {
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    return timeZone && timeZone !== 'Etc/Unknown' ? timeZone : null;
  } catch { return null; }
};
/** «UTC+3»: browsers do not know every zone's Russian name. Zones with the same clock now look the same. */
const zoneName = (tz) => {
  try {
    const parts = new Intl.DateTimeFormat('ru', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts();
    return parts.find((p) => p.type === 'timeZoneName').value.replace('GMT', 'UTC');
  } catch { return tz; }
};

function Settings({ initial }) {
  const [daily, setDaily] = useState(initial);
  const last = useRef(0);
  const zone = deviceZone();
  const otherZone = Boolean(zone) && zoneName(zone) !== zoneName(daily.tz);
  // The switch answers at once; the server's word is final, and only the newest request may change the form.
  const save = async (patch) => {
    const before = daily;
    const turn = ++last.current;
    setDaily({ ...daily, ...patch });
    try {
      const saved = await saveDaily(patch);
      if (turn === last.current) setDaily(saved);
    } catch (e) {
      if (turn === last.current) setDaily(before);
      toastError(e?.message || 'Не получилось сохранить. Попробуй ещё раз.');
    }
  };
  return (
    <>
      <Toggle checked={daily.on} onChange={(on) => save({ on })} label="Присылать каждый день"
        hint="Слово дня с транскрипцией, примером и переводом, а ещё напоминание о занятии, если его сегодня не было." />
      {daily.on && daily.blocked && (
        <p class="acc-form-error" role="status">Бот не может тебе написать: чат с ним закрыт. Открой бота в Telegram и отправь ему /start.</p>
      )}
      {daily.on && (
        <Field label="Во сколько" hint={`Часовой пояс: ${zoneName(daily.tz)}${otherZone ? `, на этом устройстве: ${zoneName(zone)}` : ''}.`} class="cab-hour">
          <Select value={String(daily.hour)} options={HOURS} onChange={(h) => save({ hour: Number(h), ...(zone && { tz: zone }) })} />
        </Field>
      )}
      {daily.on && otherZone && (
        <div class="row"><Button variant="secondary" onClick={() => save({ tz: zone })}>Взять пояс устройства</Button></div>
      )}
      <p class="muted">В самом боте: /word пришлёт слово дня сразу, /stop выключит сообщения, /start включит снова.</p>
    </>
  );
}

/** `linked`: Telegram is attached; `offered`: it can be attached here; `active`: the settings are on screen. */
/** Grows when the reminders card changed the daily message, so the card above shows it. */
const changed = signal(0);

export function DailyMessage({ linked, offered, active }) {
  const loaded = useAsync(() => (linked && active ? loadProfile() : null), [linked, active, user.value?.id, changed.value]);
  const daily = loaded.data?.daily;
  let body = null;
  if (!linked) {
    if (offered) body = <p class="muted">Привяжи Telegram выше, и бот будет раз в день присылать слово дня и напоминание о занятии.</p>;
  } else if (loaded.error && loaded.error.status !== 404) {
    body = (
      <>
        <p class="muted">Настройки сообщения не загрузились. {loaded.error.message}</p>
        <div class="row"><Button variant="secondary" onClick={loaded.reload}>Попробовать ещё раз</Button></div>
      </>
    );
  } else if (daily?.available) {
    body = <Settings key={`${changed.value}:${daily.on}`} initial={daily} />;
  }
  if (!body) return null;
  return (
    <Card padding="l" class="acc-card">
      <h2 class="acc-card__title">Сообщение в Telegram</h2>
      {body}
    </Card>
  );
}

/** «Итоги месяца»: on the 1st, to Telegram or to the confirmed address (server/src/monthly.js). */
export function MonthlyMessage({ active }) {
  const loaded = useAsync(() => (active ? loadProfile().catch(() => null) : null), [active, user.value?.id]);
  const [own, setOwn] = useState(null);
  const monthly = own ?? loaded.data?.monthly;
  if (!monthly) return null;
  const save = async (on) => {
    setOwn({ ...monthly, on });
    try { setOwn(await saveMonthly(on)); } catch (e) { setOwn(monthly); toastError(e?.message || 'Не получилось сохранить. Попробуй ещё раз.'); }
  };
  const where = { telegram: 'Придут в Telegram', email: 'Придут на почту' }[monthly.by];
  return (
    <Card padding="l" class="acc-card">
      <h2 class="acc-card__title">Итоги месяца</h2>
      <Toggle checked={monthly.on} onChange={save} label="Присылать 1-го числа"
        hint={where ? `${where}: слова, время, лучшие дни и сравнение с прошлым месяцем.` : 'Привяжи Telegram или подтверди почту, чтобы получать итоги. На сайте они всегда есть в статистике.'} />
    </Card>
  );
}

const WEEK = [[1, 'Пн'], [2, 'Вт'], [3, 'Ср'], [4, 'Чт'], [5, 'Пт'], [6, 'Сб'], [7, 'Вс']];
const EVERY = [1, 2, 3, 4, 5, 6, 7];
/** How insistent the site is. `mail` follows the learner's own choice, except for silence. */
export const PACES = [
  { value: 'off', label: 'Тишина', text: 'Ничего не приходит, кроме итогов месяца, если они включены.', on: false, days: EVERY, again: false },
  { value: 'calm', label: 'Спокойно', text: 'По понедельникам, средам и пятницам.', on: true, days: [1, 3, 5], again: false },
  { value: 'work', label: 'По будням', text: 'С понедельника по пятницу, выходные без сообщений.', on: true, days: [1, 2, 3, 4, 5], again: false },
  { value: 'daily', label: 'Каждый день', text: 'Одно сообщение в день.', on: true, days: EVERY, again: false },
  { value: 'strict', label: 'Настойчиво', text: 'Каждый день, а через три часа ещё раз, если занятие не сделано.', on: true, days: EVERY, again: true },
];
export const paceOf = ({ daily, remind }) => {
  if (!daily.on && !remind.mail) return PACES[0];
  return PACES.slice(1).find((p) => p.again === remind.again && p.days.join() === [...remind.days].sort().join()) ?? null;
};

/** «Режим погружения»: how often Wordroom reminds of itself, in Telegram and by mail. */
export function Reminders({ active }) {
  const loaded = useAsync(() => (active ? loadProfile().catch(() => null) : null), [active, user.value?.id]);
  const [own, setOwn] = useState(null);
  const p = own ?? loaded.data;
  if (!p?.remind || !(p.remind.canMail || (p.daily?.available && p.daily.linked))) return null;
  const chat = p.daily.available && p.daily.linked;
  const save = async (patch) => {
    const before = p;
    setOwn({ ...p, daily: { ...p.daily, ...patch.daily }, remind: { ...p.remind, ...patch.remind } });
    try { setOwn(await saveProfile(patch)); changed.value += 1; } catch (e) { setOwn(before); toastError(e?.message || 'Не получилось сохранить. Попробуй ещё раз.'); }
  };
  const pace = paceOf(p);
  const choose = (value) => {
    const next = PACES.find((x) => x.value === value);
    const zone = deviceZone();
    save({ daily: { on: next.on && chat, ...(zone && { tz: zone }) }, remind: { days: next.days, again: next.again, mail: next.on ? p.remind.mail || !chat : false } });
  };
  const quiet = pace?.value === 'off';
  return (
    <Card padding="l" class="acc-card" data-feature="reminders">
      <h2 class="acc-card__title">Режим погружения</h2>
      <Field label="Как часто напоминать" hint={pace?.text ?? 'Свой набор дней.'}>
        <Select value={pace?.value ?? 'own'} options={[...PACES.map(({ value, label }) => ({ value, label })), ...(pace ? [] : [{ value: 'own', label: 'Свои дни' }])]} onChange={(v) => v !== 'own' && choose(v)} />
      </Field>
      {!quiet && (
        <>
          <div class="row" role="group" aria-label="Дни недели">
            {WEEK.map(([d, name]) => {
              const on = p.remind.days.includes(d);
              return <button key={d} type="button" class="chip" aria-pressed={on} onClick={() => save({ remind: { days: on ? p.remind.days.filter((x) => x !== d) : [...p.remind.days, d].sort() } })}>{name}</button>;
            })}
          </div>
          {chat && p.daily.on && <Toggle checked={p.remind.again} onChange={(again) => save({ remind: { again } })} label="Напомнить второй раз" hint="Через три часа, только если занятие ещё не сделано, и не позже 22:00." />}
          {p.remind.canMail && <Toggle checked={p.remind.mail} onChange={(mail) => save({ remind: { mail } })} label="Присылать на почту" hint="Слово дня и сколько слов ждёт повторения. Время то же, что у сообщений." />}
          {!chat && <Field label="Во сколько" class="cab-hour"><Select value={String(p.daily.hour)} options={HOURS} onChange={(h) => save({ daily: { hour: Number(h), ...(deviceZone() && { tz: deviceZone() }) } })} /></Field>}
        </>
      )}
    </Card>
  );
}
