// Optional Telegram bot (Bot API over fetch). Runs only when TELEGRAM_BOT_TOKEN and an https PUBLIC_URL are set.
// Answers /start with a button that opens the Mini App and sets the chat menu button, commands and description.
// Two modes (TELEGRAM_BOT_MODE):
//  - webhook (default in production): Telegram POSTs updates to /api/telegram/webhook (routes/telegram.js) and
//    the reply goes back in the HTTP response. Works with any number of processes and with hosts that stop an
//    idle app (Passenger): the request itself starts it.
//  - polling: one long-polling loop. Run it in exactly one server instance: Telegram allows one poller.
import { createHmac } from 'node:crypto';

const API = 'https://api.telegram.org';
const START_TEXT =
  'Привет. Wordroom — тренажёр английских слов: короткие занятия каждый день, повторения по расписанию, ' +
  'карта слов и словарь. Нажми кнопку ниже, чтобы открыть приложение.';

const SHORT_DESCRIPTION = 'Английские слова каждый день: занятия, повторения по расписанию, аудирование и карта слов.';
const DESCRIPTION =
  'Wordroom — тренажёр английских слов от A1 до C2. Короткие занятия, умные повторения, аудирование, ' +
  'тест уровня и карта связей между словами. Прогресс сохраняется и синхронизируется между устройствами.';

/** Secret Telegram sends back in X-Telegram-Bot-Api-Secret-Token; derived from the token, so no extra setting. */
export const webhookSecret = (token) => createHmac('sha256', token).update('wordroom-telegram-webhook').digest('hex');

/** The reply to one update (sendMessage parameters), or null when the update needs no answer. */
export function botReply(update, publicUrl) {
  const msg = update?.message;
  if (!msg?.chat || typeof msg.text !== 'string') return null;
  const command = msg.text.trim().split(/\s+/)[0].split('@')[0].toLowerCase();
  if (!['/start', '/help', '/app'].includes(command)) return null;
  return {
    chat_id: msg.chat.id,
    text: START_TEXT,
    reply_markup: { inline_keyboard: [[{ text: 'Открыть Wordroom', web_app: { url: publicUrl } }]] },
  };
}

export function apiCaller(token, fetchImpl, signal, timeoutMs) {
  // The token is part of the URL: never log the URL, only the method name and Telegram's description.
  return async function call(method, body = {}) {
    const res = await fetchImpl(`${API}/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
    });
    const json = await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }));
    if (!json.ok) {
      const err = new Error(`Telegram ${method} failed: ${json.error_code ?? res.status} ${json.description ?? ''}`.trim());
      // For daily-bot.js: an answer with a code means the message was not delivered.
      throw Object.assign(err, { code: json.error_code ?? res.status, retryAfter: json.parameters?.retry_after });
    }
    return json.result;
  };
}

async function setupProfile(call, publicUrl) {
  await call('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Wordroom', web_app: { url: publicUrl } } });
  await call('setMyCommands', {
    commands: [
      { command: 'start', description: 'Открыть Wordroom' },
      { command: 'word', description: 'Слово дня' },
      { command: 'stop', description: 'Не присылать слово дня' },
    ],
  });
  await call('setMyShortDescription', { short_description: SHORT_DESCRIPTION });
  await call('setMyDescription', { description: DESCRIPTION });
}

export const sleep = (ms, signal) =>
  new Promise((resolve) => {
    const done = () => {
      clearTimeout(t);
      signal?.removeEventListener('abort', done); // the daily run sleeps after every message on one signal
      resolve();
    };
    const t = setTimeout(done, ms);
    signal?.addEventListener('abort', done, { once: true });
  });

/**
 * @param {{token: string, publicUrl: string, log: import('fastify').FastifyBaseLogger, fetchImpl?: typeof fetch,
 *          pollTimeoutSec?: number}} options
 * @returns {{stop: () => Promise<void>, ready: Promise<void>}}
 */
export function startBot({ token, publicUrl, log, fetchImpl = fetch, pollTimeoutSec = 30, reply: replyTo = null }) {
  const controller = new AbortController();
  let stopped = false;

  // A connection that silently hangs must not stall polling forever: long polls end after
  // pollTimeoutSec, so anything much slower than that is a dead connection.
  const call = apiCaller(token, fetchImpl, controller.signal, (pollTimeoutSec + 15) * 1000);

  async function handle(update) {
    const reply = replyTo ? await replyTo(update) : botReply(update, publicUrl);
    if (reply) await call('sendMessage', reply);
  }

  async function setup() {
    await call('deleteWebhook', { drop_pending_updates: false });
    await setupProfile(call, publicUrl);
    log.info('telegram bot: menu button set, polling for updates');
  }

  let resolveReady;
  const ready = new Promise((r) => (resolveReady = r));

  async function loop() {
    let backoff = 1000;
    while (!stopped) {
      try {
        await setup();
        break;
      } catch (err) {
        if (stopped) return;
        log.warn({ err: { message: err.message } }, 'telegram bot setup failed, retrying');
        await sleep(backoff, controller.signal);
        backoff = Math.min(backoff * 2, 60_000);
      }
    }
    resolveReady();
    let offset = 0;
    backoff = 1000;
    while (!stopped) {
      try {
        const updates = await call('getUpdates', { offset, timeout: pollTimeoutSec, allowed_updates: ['message'] });
        backoff = 1000;
        for (const update of updates) {
          offset = update.update_id + 1;
          await handle(update).catch((err) => log.warn({ err: { message: err.message } }, 'telegram bot: reply failed'));
        }
      } catch (err) {
        if (stopped) break;
        log.warn({ err: { message: err.message } }, 'telegram bot: polling failed, retrying');
        await sleep(backoff, controller.signal);
        backoff = Math.min(backoff * 2, 60_000);
      }
    }
  }

  const done = loop().finally(() => resolveReady());
  return {
    ready,
    async stop() {
      stopped = true;
      controller.abort();
      await done.catch(() => {});
    },
  };
}

/**
 * Webhook mode: points Telegram at ${publicUrl}/api/telegram/webhook and sets the bot profile. Retries with
 * backoff until it succeeds (the server keeps working meanwhile). Safe to run in every process.
 * @param {{token: string, publicUrl: string, log: import('fastify').FastifyBaseLogger, fetchImpl?: typeof fetch}} options
 * @returns {{stop: () => Promise<void>, ready: Promise<boolean>}}
 */
export function setupWebhook({ token, publicUrl, log, fetchImpl = fetch }) {
  const controller = new AbortController();
  const call = apiCaller(token, fetchImpl, controller.signal, 20_000);
  const url = `${publicUrl}/api/telegram/webhook`;
  const ready = (async () => {
    let backoff = 2000;
    while (!controller.signal.aborted) {
      try {
        const info = await call('getWebhookInfo');
        // Every process start runs this; only change the webhook when it differs (keeps pending updates).
        if (info?.url !== url) {
          await call('setWebhook', {
            url,
            secret_token: webhookSecret(token),
            allowed_updates: ['message'],
            max_connections: 10,
          });
          log.info('telegram bot: webhook set');
        }
        await setupProfile(call, publicUrl);
        return true;
      } catch (err) {
        if (controller.signal.aborted) break;
        log.warn({ err: { message: err.message } }, 'telegram webhook setup failed, retrying');
        await sleep(backoff, controller.signal);
        backoff = Math.min(backoff * 2, 10 * 60_000);
      }
    }
    return false;
  })();
  return {
    ready,
    async stop() {
      controller.abort();
      await ready.catch(() => {});
    },
  };
}
