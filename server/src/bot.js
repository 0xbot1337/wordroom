// Optional Telegram bot (long polling, Bot API over fetch). Runs only when TELEGRAM_BOT_TOKEN and
// PUBLIC_URL are set. Answers /start with a button that opens the Mini App and sets the chat menu button.
// Run it in exactly one server instance (TELEGRAM_BOT=false on the others): Telegram allows one poller.

const API = 'https://api.telegram.org';
const START_TEXT =
  'Привет. Wordroom — тренажёр английских слов: короткие занятия каждый день, повторения по расписанию, ' +
  'карта слов и словарь. Нажми кнопку ниже, чтобы открыть приложение.';

const sleep = (ms, signal) =>
  new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => (clearTimeout(t), resolve()), { once: true });
  });

/**
 * @param {{token: string, publicUrl: string, log: import('fastify').FastifyBaseLogger, fetchImpl?: typeof fetch,
 *          pollTimeoutSec?: number}} options
 * @returns {{stop: () => Promise<void>, ready: Promise<void>}}
 */
export function startBot({ token, publicUrl, log, fetchImpl = fetch, pollTimeoutSec = 30 }) {
  const controller = new AbortController();
  let stopped = false;

  // The token is part of the URL: never log the URL, only the method name and Telegram's description.
  async function call(method, body = {}) {
    const res = await fetchImpl(`${API}/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      // A connection that silently hangs must not stall polling forever: long polls end after
      // pollTimeoutSec, so anything much slower than that is a dead connection.
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout((pollTimeoutSec + 15) * 1000)]),
    });
    const json = await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }));
    if (!json.ok) throw new Error(`Telegram ${method} failed: ${json.error_code ?? res.status} ${json.description ?? ''}`.trim());
    return json.result;
  }

  const openButton = { text: 'Открыть Wordroom', web_app: { url: publicUrl } };

  async function handle(update) {
    const msg = update.message;
    if (!msg?.chat || typeof msg.text !== 'string') return;
    const command = msg.text.trim().split(/\s+/)[0].split('@')[0].toLowerCase();
    if (!['/start', '/help', '/app'].includes(command)) return;
    await call('sendMessage', {
      chat_id: msg.chat.id,
      text: START_TEXT,
      reply_markup: { inline_keyboard: [[openButton]] },
    });
  }

  async function setup() {
    await call('deleteWebhook', { drop_pending_updates: false });
    await call('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Wordroom', web_app: { url: publicUrl } } });
    await call('setMyCommands', { commands: [{ command: 'start', description: 'Открыть Wordroom' }] });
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
