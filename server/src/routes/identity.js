// Proven identities: an account is created only after its email or Telegram is proven, and one learner's
// email, Telegram and Google sign-ins end up in one account.
//
//  POST /api/auth/register/start       {email}                    → mails a 6-digit code
//  POST /api/auth/register             {email, code, password, name?} → creates the (verified) account
//  POST /api/auth/email/link/start     {email}            (auth)  → mails a code to add an email
//  POST /api/auth/email/link/confirm   {email, code, password?} (auth) → adds it, or merges into its account
//  POST /api/auth/telegram/code/start  {}                         → {id, url}: open the bot, get a code
//  POST /api/auth/telegram/code/confirm {id, code}                → signs in (creates the account if new)
//  POST /api/auth/telegram/link/start  {}                 (auth)  → {id, url}
//  POST /api/auth/telegram/link/confirm {id, code}        (auth)  → attaches Telegram (merges a Telegram-only account)
//  GET  /api/auth/providers                                       → {google, telegram}
// The bot side of the Telegram codes is app.telegramReply (used by routes/telegram.js and the polling bot).
import { hashPassword, passwordProblem } from '../auth/password.js';
import { CODE_PATTERN, CODE_TTL_MINUTES, MAX_ATTEMPTS, codeMatches, hashCode, newCode } from '../auth/codes.js';
import { mergeAccounts } from '../auth/merge.js';
import { issueSession, publicUser, requireAuth } from '../auth/session.js';
import { hashToken, newToken, TOKEN_PATTERN } from '../auth/tokens.js';
import { botReply } from '../bot.js';
import { dailyCommands, unblockChat } from '../daily-bot.js';
import { withTransaction } from '../db.js';
import { ApiError } from '../errors.js';
import { telegramDisplayName } from '../telegram.js';
import { cleanName, emailSchema, nameSchema, normalizeEmail, passwordSchema, sessionResponse } from './schemas.js';

const RESEND_SECONDS = 60;
const MAX_PER_HOUR = 5;
const codeSchema = { type: 'string', pattern: CODE_PATTERN };
const idSchema = { type: 'string', maxLength: 64 };

const codeError = (code, message) => new ApiError(400, code, message);
const invalidCode = () => codeError('code_invalid', 'Код устарел или уже использован. Запроси новый.');
const wrongCode = (left) =>
  left > 0
    ? codeError('code_wrong', `Неверный код. Осталось попыток: ${left}.`)
    : codeError('code_invalid', 'Неверный код. Попытки закончились — запроси новый код.');

function weakPassword(password) {
  const problem = passwordProblem(password);
  if (problem) throw new ApiError(400, 'weak_password', problem);
}

/**
 * Checks a code row inside a transaction (the row was read FOR UPDATE). Counts a wrong attempt; throws on
 * any failure; marks the row used on success.
 */
async function consume(db, table, keyColumn, row, salt, code) {
  if (!row || row.used_at || !row.fresh || !row.code_hash || row.attempts >= MAX_ATTEMPTS) throw invalidCode();
  if (!codeMatches(row.code_hash, salt, code)) {
    // Must survive the rollback that the thrown error causes: written by the caller outside this transaction.
    throw Object.assign(wrongCode(MAX_ATTEMPTS - row.attempts - 1), { failedAttempt: { table, keyColumn, key: row[keyColumn] } });
  }
  await db.query(`UPDATE ${table} SET used_at = now() WHERE ${keyColumn} = $1`, [row[keyColumn]]);
}

/** @param {import('fastify').FastifyInstance} app */
export default async function identityRoutes(app) {
  const { config } = app;
  const authLimit = { rateLimit: { max: config.rateLimit.auth, timeWindow: config.rateLimit.timeWindow } };
  const authenticate = requireAuth(app);
  const pendingMail = new Set();
  app.addHook('onClose', async () => {
    await Promise.allSettled([...pendingMail]);
  });

  /** Runs `fn` in a transaction; a wrong code still counts as an attempt after the rollback. */
  async function withCode(fn) {
    try {
      return await withTransaction(app.pg, fn);
    } catch (err) {
      const f = err?.failedAttempt;
      if (f) await app.pg.query(`UPDATE ${f.table} SET attempts = attempts + 1 WHERE ${f.keyColumn} = $1`, [f.key]);
      throw err;
    }
  }

  // ------------------------------------------------------------------ email codes

  async function sendEmailCode(request, { purpose, email, userId = null }) {
    const { rows: [stats] } = await app.pg.query(
      `SELECT EXISTS (SELECT 1 FROM email_codes WHERE email = $1 AND created_at > now() - make_interval(secs => $2)) AS recent,
              (SELECT count(*) FROM email_codes WHERE email = $1 AND created_at > now() - interval '1 hour')::int AS last_hour`,
      [email, RESEND_SECONDS],
    );
    // Per address, whatever the IP: nobody can flood a mailbox through these forms.
    if (stats.recent) {
      throw new ApiError(429, 'too_soon', 'Код уже отправлен. Проверь почту и папку «Спам» или запроси новый через минуту.');
    }
    if (stats.last_hour >= MAX_PER_HOUR) throw new ApiError(429, 'too_soon', 'Слишком много кодов за час. Попробуй позже.');
    const code = newCode();
    await app.pg.query("DELETE FROM email_codes WHERE email = $1 AND created_at < now() - interval '1 day'", [email]);
    // A new code replaces the older ones for the same purpose.
    await app.pg.query('UPDATE email_codes SET used_at = now() WHERE email = $1 AND purpose = $2 AND used_at IS NULL', [email, purpose]);
    await app.pg.query(
      `INSERT INTO email_codes (purpose, email, user_id, code_hash, expires_at)
       VALUES ($1, $2, $3, $4, now() + make_interval(mins => $5))`,
      [purpose, email, userId, hashCode(email, code), CODE_TTL_MINUTES],
    );
    const sending = (async () => app.mailer.sendCode(email, code, purpose))()
      .catch((err) => request.log.error({ err: { message: err.message } }, 'code mail failed'))
      .finally(() => pendingMail.delete(sending));
    pendingMail.add(sending);
  }

  async function latestEmailCode(db, { purpose, email, userId = null }) {
    const { rows: [row] } = await db.query(
      `SELECT id, code_hash, attempts, used_at, expires_at > now() AS fresh FROM email_codes
        WHERE purpose = $1 AND email = $2 AND user_id IS NOT DISTINCT FROM $3
        ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [purpose, email, userId],
    );
    return row;
  }

  app.post(
    '/api/auth/register/start',
    {
      config: authLimit,
      schema: {
        body: { type: 'object', required: ['email'], additionalProperties: false, properties: { email: emailSchema } },
      },
    },
    async (request) => {
      const email = normalizeEmail(request.body.email);
      const { rows } = await app.pg.query('SELECT 1 FROM users WHERE email = $1', [email]);
      if (rows.length) throw new ApiError(409, 'email_taken', 'Этот адрес уже зарегистрирован. Войди или восстанови пароль.');
      await sendEmailCode(request, { purpose: 'register', email });
      return { ok: true };
    },
  );

  app.post(
    '/api/auth/register',
    {
      config: authLimit,
      schema: {
        body: {
          type: 'object',
          required: ['email', 'code', 'password'],
          additionalProperties: false,
          properties: { email: emailSchema, code: codeSchema, password: passwordSchema, name: nameSchema },
        },
        response: { 201: sessionResponse },
      },
    },
    async (request, reply) => {
      const email = normalizeEmail(request.body.email);
      weakPassword(request.body.password);
      const hash = await hashPassword(request.body.password);
      const result = await withCode(async (db) => {
        const row = await latestEmailCode(db, { purpose: 'register', email });
        await consume(db, 'email_codes', 'id', row, email, request.body.code);
        let user;
        try {
          ({ rows: [user] } = await db.query(
            `INSERT INTO users (email, password_hash, name, email_verified_at) VALUES ($1, $2, $3, now()) RETURNING *`,
            [email, hash, cleanName(request.body.name)],
          ));
        } catch (err) {
          if (err.code === '23505') throw new ApiError(409, 'email_taken', 'Этот адрес уже зарегистрирован. Войди или восстанови пароль.');
          throw err;
        }
        return issueSession(app, request, reply, user, db);
      });
      reply.code(201);
      return result;
    },
  );

  app.post(
    '/api/auth/email/link/start',
    {
      config: authLimit,
      preParsing: authenticate,
      schema: {
        body: { type: 'object', required: ['email'], additionalProperties: false, properties: { email: emailSchema } },
      },
    },
    async (request) => {
      if (request.user.email) throw new ApiError(400, 'has_email', 'К аккаунту уже привязана почта.');
      const email = normalizeEmail(request.body.email);
      await sendEmailCode(request, { purpose: 'link', email, userId: request.user.id });
      return { ok: true };
    },
  );

  app.post(
    '/api/auth/email/link/confirm',
    {
      config: authLimit,
      preParsing: authenticate,
      schema: {
        body: {
          type: 'object',
          required: ['email', 'code'],
          additionalProperties: false,
          properties: { email: emailSchema, code: codeSchema, password: passwordSchema },
        },
        response: { 200: sessionResponse },
      },
    },
    async (request, reply) => {
      const me = request.user;
      if (me.email) throw new ApiError(400, 'has_email', 'К аккаунту уже привязана почта.');
      const email = normalizeEmail(request.body.email);
      const { password } = request.body;
      if (password) weakPassword(password);
      const hash = password ? await hashPassword(password) : null;
      return withCode(async (db) => {
        const row = await latestEmailCode(db, { purpose: 'link', email, userId: me.id });
        await consume(db, 'email_codes', 'id', row, email, request.body.code);
        const { rows: [owner] } = await db.query('SELECT * FROM users WHERE email = $1 FOR UPDATE', [email]);
        if (!owner) {
          const { rows: [user] } = await db.query(
            `UPDATE users SET email = $2, email_verified_at = now(), password_hash = COALESCE($3, password_hash),
                    updated_at = now() WHERE id = $1 RETURNING *`,
            [me.id, email, hash],
          );
          return { user: publicUser(user) };
        }
        // The address has its own account: the learner proved both, so this account joins that one.
        if (owner.telegram_id && me.telegram_id && String(owner.telegram_id) !== String(me.telegram_id)) {
          throw new ApiError(409, 'telegram_conflict', 'К аккаунту с этой почтой уже привязан другой Telegram.');
        }
        if (owner.google_sub && me.google_sub && owner.google_sub !== me.google_sub) {
          throw new ApiError(409, 'google_conflict', 'К аккаунту с этой почтой уже привязан другой Google-аккаунт.');
        }
        await mergeAccounts(db, me.id, owner.id);
        const { rows: [user] } = await db.query(
          `UPDATE users SET telegram_id = COALESCE(telegram_id, $2), telegram_username = COALESCE(telegram_username, $3),
                  google_sub = COALESCE(google_sub, $4), email_verified_at = COALESCE(email_verified_at, now()),
                  password_hash = COALESCE(password_hash, $5), updated_at = now()
            WHERE id = $1 RETURNING *`,
          [owner.id, me.telegram_id, me.telegram_username, me.google_sub, hash],
        );
        return issueSession(app, request, reply, user, db);
      });
    },
  );

  // ------------------------------------------------------------------ Telegram codes

  let botUsername = config.telegramBotUsername || null;
  async function getBotUsername() {
    if (botUsername) return botUsername;
    if (!config.telegramBotToken) return null;
    const res = await app.fetchImpl(`https://api.telegram.org/bot${config.telegramBotToken}/getMe`, {
      signal: AbortSignal.timeout(10_000),
    });
    const json = await res.json().catch(() => null);
    botUsername = json?.ok ? json.result.username : null;
    return botUsername;
  }

  async function startTelegramCode(purpose, userId = null) {
    const username = await getBotUsername().catch(() => null);
    if (!username) throw new ApiError(503, 'telegram_disabled', 'Вход через Telegram на этом сервере не настроен.');
    const id = newToken();
    await app.pg.query("DELETE FROM tg_codes WHERE expires_at < now() - interval '1 day'");
    await app.pg.query(
      `INSERT INTO tg_codes (id_hash, purpose, user_id, expires_at) VALUES ($1, $2, $3, now() + make_interval(mins => $4))`,
      [hashToken(id), purpose, userId, CODE_TTL_MINUTES],
    );
    return { id, url: `https://t.me/${username}?start=${purpose}_${id}`, bot: username };
  }

  async function takeTelegramCode(db, purpose, id, code, userId = null) {
    if (!new RegExp(TOKEN_PATTERN).test(id)) throw invalidCode();
    const { rows: [row] } = await db.query(
      `SELECT id_hash, purpose, user_id, telegram_id, telegram_username, telegram_name, code_hash, attempts, used_at,
              expires_at > now() AS fresh
         FROM tg_codes WHERE id_hash = $1 FOR UPDATE`,
      [hashToken(id)],
    );
    if (!row || row.purpose !== purpose || (userId !== null && String(row.user_id) !== String(userId))) throw invalidCode();
    if (!row.telegram_id) {
      throw codeError('code_pending', 'Сначала открой бота и нажми «Старт» — он пришлёт код.');
    }
    await consume(db, 'tg_codes', 'id_hash', row, id, code);
    return row;
  }

  const tgStartSchema = { body: { type: ['object', 'null'], additionalProperties: false, properties: {} } };
  const tgConfirmSchema = {
    body: {
      type: 'object',
      required: ['id', 'code'],
      additionalProperties: false,
      properties: { id: idSchema, code: codeSchema },
    },
    response: { 200: sessionResponse },
  };

  app.post('/api/auth/telegram/code/start', { config: authLimit, schema: tgStartSchema }, async () =>
    startTelegramCode('login'));

  app.post('/api/auth/telegram/code/confirm', { config: authLimit, schema: tgConfirmSchema }, async (request, reply) =>
    withCode(async (db) => {
      const tg = await takeTelegramCode(db, 'login', request.body.id, request.body.code);
      const { rows: [user] } = await db.query(
        `INSERT INTO users (telegram_id, telegram_username, name) VALUES ($1, $2, $3)
         ON CONFLICT (telegram_id) DO UPDATE SET telegram_username = EXCLUDED.telegram_username
         RETURNING *`,
        [tg.telegram_id, tg.telegram_username, cleanName(tg.telegram_name)],
      );
      return issueSession(app, request, reply, user, db);
    }));

  app.post('/api/auth/telegram/link/start', { config: authLimit, preParsing: authenticate, schema: tgStartSchema }, async (request) => {
    if (request.user.telegram_id) throw new ApiError(400, 'has_telegram', 'Telegram уже привязан к аккаунту.');
    return startTelegramCode('link', request.user.id);
  });

  app.post(
    '/api/auth/telegram/link/confirm',
    { config: authLimit, preParsing: authenticate, schema: tgConfirmSchema },
    async (request, reply) =>
      withCode(async (db) => {
        const me = request.user;
        const tg = await takeTelegramCode(db, 'link', request.body.id, request.body.code, me.id);
        const { rows: [current] } = await db.query('SELECT * FROM users WHERE id = $1 FOR UPDATE', [me.id]);
        if (current.telegram_id && String(current.telegram_id) !== String(tg.telegram_id)) {
          throw new ApiError(409, 'has_telegram', 'К аккаунту уже привязан другой Telegram.');
        }
        const { rows: [other] } = await db.query('SELECT * FROM users WHERE telegram_id = $1 AND id <> $2 FOR UPDATE', [
          tg.telegram_id,
          me.id,
        ]);
        if (other) {
          // A Telegram-only account (from the Mini App) joins this one; an account with its own email or Google
          // sign-in is a separate account the learner must sign in to.
          if (other.email || other.google_sub) {
            throw new ApiError(409, 'telegram_taken', 'Этот Telegram уже привязан к другому аккаунту с почтой. Войди в тот аккаунт.');
          }
          await mergeAccounts(db, other.id, me.id);
        }
        const { rows: [user] } = await db.query(
          'UPDATE users SET telegram_id = $2, telegram_username = $3, updated_at = now() WHERE id = $1 RETURNING *',
          [me.id, tg.telegram_id, tg.telegram_username],
        );
        return { user: publicUser(user) };
      }),
  );

  /**
   * The bot's answer to one update: `/start login_<id>` / `/start link_<id>` get a code for that request,
   * /start, /stop and /word switch or show the daily message (daily-bot.js), everything else gets the usual
   * welcome (bot.js botReply). Returns sendMessage parameters or null.
   */
  const dailyReply = dailyCommands({ db: app.pg, publicUrl: config.publicUrl });
  app.decorate('telegramReply', async (update) => {
    const msg = update?.message;
    const m = typeof msg?.text === 'string' ? /^\/start(?:@\w+)?\s+(login|link)_([A-Za-z0-9_-]{43})\s*$/.exec(msg.text.trim()) : null;
    if (!m || !msg.from?.id || msg.chat?.type !== 'private') return (await dailyReply(update)) ?? botReply(update, config.publicUrl);
    const [, purpose, id] = m;
    const from = msg.from;
    await unblockChat(app.pg, from.id);
    const code = newCode();
    const { rows: [row] } = await app.pg.query(
      `UPDATE tg_codes SET telegram_id = $2, telegram_username = $3, telegram_name = $4, code_hash = $5, attempts = 0
        WHERE id_hash = $1 AND purpose = $6 AND used_at IS NULL AND expires_at > now()
          AND (telegram_id IS NULL OR telegram_id = $2)
        RETURNING purpose`,
      [
        hashToken(id),
        from.id,
        typeof from.username === 'string' ? from.username.slice(0, 64) : null,
        cleanName(telegramDisplayName(from)),
        hashCode(id, code),
        purpose,
      ],
    );
    if (!row) {
      return {
        chat_id: msg.chat.id,
        text: 'Ссылка устарела или уже использована. Начни вход на сайте заново и снова нажми кнопку «Открыть Telegram».',
      };
    }
    const action = purpose === 'login' ? 'входа на сайт' : 'привязки Telegram к аккаунту';
    return {
      chat_id: msg.chat.id,
      parse_mode: 'HTML',
      text:
        `Код для ${action} Wordroom: <code>${code}</code>\n\n` +
        `Введи его на сайте в течение ${CODE_TTL_MINUTES} минут. Никому не сообщай этот код: ` +
        'с ним можно войти в твой аккаунт. Если ты ничего не запрашивал, просто не используй его.',
    };
  });

  app.get('/api/auth/providers', async () => ({
    google: Boolean(config.googleClientId && config.googleClientSecret),
    telegram: Boolean(config.telegramBotToken),
  }));
}

// Not encapsulated (like fastify-plugin): app.telegramReply is used by routes/telegram.js and src/index.js.
identityRoutes[Symbol.for('skip-override')] = true;
