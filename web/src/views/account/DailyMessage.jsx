// «Сообщение в Telegram»: the word of the day and a reminder about the lesson, once a day (server/src/daily-bot.js).
import { useRef, useState } from 'preact/hooks';
import { Button, Card, Field, Select, Toggle } from '../../components/index.js';
import { useAsync } from '../../lib/hooks.js';
import { user } from '../../lib/store.js';
import { toastError } from '../../lib/toast.js';
import { loadProfile, saveDaily } from './profile-api.js';

const HOURS = Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: `${String(h).padStart(2, '0')}:00` }));
const deviceZone = () => {
  try {
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    return timeZone && timeZone !== 'Etc/Unknown' ? timeZone : null;
  } catch { return null; }
};
/** «Польша» for Europe/Warsaw; the zone's own name where the browser has no other. */
const zoneName = (tz) => {
  try {
    return new Intl.DateTimeFormat('ru', { timeZone: tz, timeZoneName: 'shortGeneric' }).formatToParts().find((p) => p.type === 'timeZoneName').value;
  } catch { return tz; }
};
/** Clocks of the two zones show the same now (Minsk and Moscow): then there is nothing to choose between. */
const sameClock = (a, b) => {
  const now = new Date();
  try { return a === b || now.toLocaleString('en', { timeZone: a }) === now.toLocaleString('en', { timeZone: b }); } catch { return false; }
};

function Settings({ initial }) {
  const [daily, setDaily] = useState(initial);
  const last = useRef(0);
  const zone = deviceZone();
  const otherZone = Boolean(zone) && !sameClock(zone, daily.tz);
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
        <Field label="Во сколько" hint={`Часовой пояс: ${otherZone ? `${zoneName(daily.tz)}, на этом устройстве: ${zoneName(zone)}` : zoneName(zone ?? daily.tz)}.`} class="cab-hour">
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
export function DailyMessage({ linked, offered, active }) {
  const loaded = useAsync(() => (linked && active ? loadProfile() : null), [linked, active, user.value?.id]);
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
    body = <Settings initial={daily} />;
  }
  if (!body) return null;
  return (
    <Card padding="l" class="acc-card">
      <h2 class="acc-card__title">Сообщение в Telegram</h2>
      {body}
    </Card>
  );
}
