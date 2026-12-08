// /api/auth/* — email+password, Telegram Mini App, password change and reset.
import { burnPasswordCheck, hashPassword, passwordProblem, verifyPassword } from '../auth/password.js';
import {
  clearSessionCookie,
  issueSession,
  publicUser,
  readToken,
  requireAuth,
} from '../auth/session.js';
import { hashToken, isTokenShape, newToken, TOKEN_PATTERN } from '../auth/tokens.js';
import { withTransaction } from '../db.js';
import { ApiError, errors } from '../errors.js';
import { InitDataError, telegramDisplayName, validateInitData } from '../telegram.js';
import {
  cleanName,
  emailSchema,
  nameSchema,
  normalizeEmail,
  okSchema,
  passwordSchema,
  sessionResponse,
  userResponse,
} from './schemas.js';

const RESET_TTL_MINUTES = 60;
const RESET_RESEND_SECONDS = 60;
const RESET_MAX_PER_HOUR = 5;
const VERIFY_TTL_HOURS = 24;
const VERIFY_RESEND_SECONDS = 60;
const VERIFY_MAX_PER_HOUR = 5;
const LOOPBACK_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

function weakPassword(password) {
  const problem = passwordProblem(password);
  if (problem) throw new ApiError(400, 'weak_password', problem);
}

/** @param {import('fastify').FastifyInstance} app */
export default async function authRoutes(app) {
  const { config } = app;
  const authLimit = { rateLimit: { max: config.rateLimit.auth, timeWindow: config.rateLimit.timeWindow } };
  const authenticate = requireAuth(app);
  // Reset mails are sent after the response (see reset/request); shutdown waits for them.
  const pendingMail = new Set();
  app.addHook('onClose', async () => {
    await Promise.allSettled([...pendingMail]);
  });

  // Links in mail must point to our own site. PUBLIC_URL is the only trusted source; the Host header (which a
  // caller controls) is used only for a server on this machine (localhost) in development.
  const linkBase = (request) =>
    config.publicUrl ||
    (!config.production && LOOPBACK_HOST.test(request.host) ? `${request.protocol}://${request.host}` : null);

  /** Sends after the response: the answer must not wait for (or reveal, by its timing) the SMTP conversation. */
  function sendLater(request, what, fn) {
    const sending = (async () => fn())()
      .catch((err) => request.log.error({ err: { message: err.message } }, `${what} mail failed`))
      .finally(() => pendingMail.delete(sending));
    pendingMail.add(sending);
  }

  /** Creates a one-time confirmation link for the user's current email and mails it. */
  async function sendVerification(request, user) {
    const base = linkBase(request);
    if (!base) {
      request.log.warn('PUBLIC_URL is not set: email verification mail not sent');
      return false;
    }
    const token = newToken();
    await app.pg.query('DELETE FROM email_verifications WHERE user_id = $1 AND (expires_at < now() OR used_at IS NOT NULL)', [user.id]);
    await app.pg.query(
      `INSERT INTO email_verifications (token_hash, user_id, email, expires_at)
       VALUES ($1, $2, $3, now() + make_interval(hours => $4))`,
      [hashToken(token), user.id, user.email, VERIFY_TTL_HOURS],
    );
    const link = `${base}/#/verify?token=${token}`;
    sendLater(request, 'email verification', () => app.mailer.sendEmailVerification(user.email, link));
    return true;
  }

  app.post(
    '/api/auth/register',
    {
      config: authLimit,
      schema: {
        body: {
          type: 'object',
          required: ['email', 'password'],
          additionalProperties: false,
          properties: { email: emailSchema, password: passwordSchema, name: nameSchema },
        },
        response: { 201: sessionResponse },
      },
    },
    async (request, reply) => {
      const email = normalizeEmail(request.body.email);
      weakPassword(request.body.password);
      const hash = await hashPassword(request.body.password);
      const name = cleanName(request.body.name);
      let user;
      try {
        ({ rows: [user] } = await app.pg.query(
          'INSERT INTO users (email, password_hash, name) VALUES ($1, $2, $3) RETURNING *',
          [email, hash, name],
        ));
      } catch (err) {
        if (err.code === '23505') {
          throw new ApiError(409, 'email_taken', 'Этот адрес уже зарегистрирован. Войди или восстанови пароль.');
        }
        throw err;
      }
      // A failed confirmation mail must not fail the registration: the profile offers to send it again.
      await sendVerification(request, user).catch((err) =>
        request.log.error({ err: { message: err.message } }, 'email verification not prepared'));
      reply.code(201);
      return issueSession(app, request, reply, user);
    },
  );

  app.post(
    '/api/auth/login',
    {
      config: authLimit,
      schema: {
        body: {
          type: 'object',
          required: ['email', 'password'],
          additionalProperties: false,
          properties: { email: { type: 'string', maxLength: 254 }, password: passwordSchema },
        },
        response: { 200: sessionResponse },
      },
    },
    async (request, reply) => {
      const email = normalizeEmail(request.body.email);
      // Per-account brake (the per-IP limit alone lets a botnet guess one password from many addresses).
      // Applied to every address, registered or not, so it reveals nothing about which accounts exist.
      const wait = app.loginThrottle.blockedFor(email);
      if (wait) {
        reply.header('retry-after', String(wait));
        throw new ApiError(
          429,
          'too_many_attempts',
          'Слишком много неудачных попыток входа в этот аккаунт. Подожди 15 минут или восстанови пароль по почте.',
        );
      }
      const { rows } = await app.pg.query('SELECT * FROM users WHERE email = $1', [email]);
      const user = rows[0];
      const ok = user?.password_hash
        ? await verifyPassword(request.body.password, user.password_hash)
        : await burnPasswordCheck(request.body.password);
      if (!ok) {
        app.loginThrottle.fail(email);
        throw errors.badCredentials();
      }
      app.loginThrottle.reset(email);
      return issueSession(app, request, reply, user);
    },
  );

  app.post('/api/auth/logout', { schema: { response: { 200: okSchema } } }, async (request, reply) => {
    const found = readToken(request);
    if (found && isTokenShape(found.token)) {
      await app.pg.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(found.token)]);
    }
    clearSessionCookie(reply, config);
    return { ok: true };
  });

  app.get(
    '/api/auth/me',
    { preParsing: authenticate, schema: { response: { 200: userResponse } } },
    async (request) => ({ user: publicUser(request.user) }),
  );

  app.post(
    '/api/auth/telegram',
    {
      config: authLimit,
      schema: {
        body: {
          type: 'object',
          required: ['initData'],
          additionalProperties: false,
          properties: { initData: { type: 'string', minLength: 1, maxLength: 8192 } },
        },
        response: { 200: sessionResponse },
      },
    },
    async (request, reply) => {
      if (!config.telegramBotToken) {
        throw new ApiError(503, 'telegram_disabled', 'Вход через Telegram на этом сервере не настроен.');
      }
      let data;
      try {
        data = validateInitData(request.body.initData, config.telegramBotToken);
      } catch (err) {
        if (!(err instanceof InitDataError)) throw err;
        request.log.info({ reason: err.reason }, 'telegram initData rejected');
        if (err.reason === 'expired') {
          throw new ApiError(401, 'telegram_expired', 'Данные Telegram устарели. Закрой приложение и открой его из бота снова.');
        }
        throw new ApiError(401, 'telegram_invalid', 'Не удалось подтвердить вход через Telegram. Открой приложение из бота снова.');
      }
      const tg = data.user;
      const username = typeof tg.username === 'string' ? tg.username.slice(0, 64) : null;
      const { rows: [user] } = await app.pg.query(
        `INSERT INTO users (telegram_id, telegram_username, name) VALUES ($1, $2, $3)
         ON CONFLICT (telegram_id) DO UPDATE
           SET telegram_username = EXCLUDED.telegram_username,
               updated_at = CASE WHEN users.telegram_username IS DISTINCT FROM EXCLUDED.telegram_username
                                 THEN now() ELSE users.updated_at END
         RETURNING *`,
        [tg.id, username, cleanName(telegramDisplayName(tg))],
      );
      return issueSession(app, request, reply, user);
    },
  );

  app.post(
    '/api/auth/password',
    {
      config: authLimit,
      preParsing: authenticate,
      schema: {
        body: {
          type: 'object',
          required: ['newPassword'],
          additionalProperties: false,
          properties: { currentPassword: passwordSchema, newPassword: passwordSchema },
        },
        response: { 200: okSchema },
      },
    },
    async (request) => {
      const { currentPassword, newPassword } = request.body;
      const user = request.user;
      if (user.password_hash && !(await verifyPassword(currentPassword ?? '', user.password_hash))) {
        throw new ApiError(403, 'wrong_password', 'Текущий пароль указан неверно.');
      }
      weakPassword(newPassword);
      const hash = await hashPassword(newPassword);
      await withTransaction(app.pg, async (db) => {
        await db.query('UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1', [user.id, hash]);
        // Sign out every other device; keep the current session.
        await db.query('DELETE FROM sessions WHERE user_id = $1 AND id <> $2', [user.id, request.session.sessionId]);
        await db.query('DELETE FROM password_resets WHERE user_id = $1', [user.id]);
      });
      return { ok: true };
    },
  );

  app.post(
    '/api/auth/reset/request',
    {
      config: authLimit,
      schema: {
        body: {
          type: 'object',
          required: ['email'],
          additionalProperties: false,
          properties: { email: { type: 'string', maxLength: 254 } },
        },
        response: { 200: okSchema },
      },
    },
    async (request) => {
      const email = normalizeEmail(request.body.email);
      const base = linkBase(request);
      // Unexpired rows are at most RESET_TTL_MINUTES (one hour) old, so counting them counts the last hour.
      const { rows: [user] } = await app.pg.query(
        `SELECT u.id, u.email,
                EXISTS (SELECT 1 FROM password_resets r
                         WHERE r.user_id = u.id AND r.created_at > now() - make_interval(secs => $2)) AS recent,
                (SELECT count(*) FROM password_resets r
                  WHERE r.user_id = u.id AND r.created_at > now() - interval '1 hour')::int AS last_hour
           FROM users u WHERE u.email = $1`,
        [email, RESET_RESEND_SECONDS],
      );
      if (user && !base) {
        request.log.warn('PUBLIC_URL is not set: password reset mail not sent');
      } else if (user?.recent || user?.last_hour >= RESET_MAX_PER_HOUR) {
        // At most one mail per address per minute and five per hour, so nobody can flood a mailbox through
        // this form (the per-IP limit does not help against many IPs).
        request.log.info('password reset requested again too soon: not sent');
      } else if (user) {
        const token = newToken();
        await app.pg.query('DELETE FROM password_resets WHERE user_id = $1 AND (expires_at < now() OR used_at IS NOT NULL)', [user.id]);
        await app.pg.query(
          `INSERT INTO password_resets (token_hash, user_id, expires_at)
           VALUES ($1, $2, now() + make_interval(mins => $3))`,
          [hashToken(token), user.id, RESET_TTL_MINUTES],
        );
        const link = `${base}/#/reset?token=${token}`;
        sendLater(request, 'password reset', () => app.mailer.sendPasswordReset(user.email, link));
      }
      return { ok: true };
    },
  );

  app.post(
    '/api/auth/reset/confirm',
    {
      config: authLimit,
      schema: {
        body: {
          type: 'object',
          required: ['token', 'newPassword'],
          additionalProperties: false,
          properties: { token: { type: 'string', maxLength: 64 }, newPassword: passwordSchema },
        },
        response: { 200: okSchema },
      },
    },
    async (request) => {
      const { token, newPassword } = request.body;
      const invalid = () =>
        new ApiError(400, 'reset_invalid', 'Ссылка для сброса пароля недействительна или устарела. Запроси новую.');
      if (!new RegExp(TOKEN_PATTERN).test(token)) throw invalid();
      weakPassword(newPassword);
      const hash = await hashPassword(newPassword);
      await withTransaction(app.pg, async (db) => {
        const { rows: [reset] } = await db.query(
          `SELECT user_id FROM password_resets
            WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() FOR UPDATE`,
          [hashToken(token)],
        );
        if (!reset) throw invalid();
        const { rows: [user] } = await db.query(
          // The reset link reached this mailbox, so the address is confirmed as well.
          `UPDATE users SET password_hash = $2, email_verified_at = COALESCE(email_verified_at, now()), updated_at = now()
            WHERE id = $1 RETURNING email`,
          [reset.user_id, hash],
        );
        await db.query('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [reset.user_id]);
        await db.query('DELETE FROM sessions WHERE user_id = $1', [reset.user_id]);
        return user.email;
      }).then((email) => email && app.loginThrottle.reset(normalizeEmail(email)));
      return { ok: true };
    },
  );

  app.post(
    '/api/auth/verify/request',
    { config: authLimit, preParsing: authenticate, schema: { response: { 200: okSchema } } },
    async (request) => {
      const user = request.user;
      if (!user.email) throw new ApiError(400, 'no_email', 'У аккаунта нет почты: подтверждать нечего.');
      if (user.email_verified_at) return { ok: true };
      const { rows: [stats] } = await app.pg.query(
        `SELECT EXISTS (SELECT 1 FROM email_verifications
                        WHERE user_id = $1 AND created_at > now() - make_interval(secs => $2)) AS recent,
                (SELECT count(*) FROM email_verifications
                  WHERE user_id = $1 AND created_at > now() - interval '1 hour')::int AS last_hour`,
        [user.id, VERIFY_RESEND_SECONDS],
      );
      if (stats.recent || stats.last_hour >= VERIFY_MAX_PER_HOUR) {
        throw new ApiError(
          429,
          'too_soon',
          stats.recent
            ? 'Письмо только что отправлено. Проверь почту и папку «Спам» или попробуй через минуту.'
            : 'Слишком много писем за час. Попробуй позже.',
        );
      }
      if (!(await sendVerification(request, user))) {
        throw new ApiError(503, 'mail_disabled', 'Отправка писем на этом сервере не настроена.');
      }
      return { ok: true };
    },
  );

  app.post(
    '/api/auth/verify/confirm',
    {
      config: authLimit,
      schema: {
        body: {
          type: 'object',
          required: ['token'],
          additionalProperties: false,
          properties: { token: { type: 'string', maxLength: 64 } },
        },
        response: { 200: okSchema },
      },
    },
    async (request) => {
      const { token } = request.body;
      const invalid = () =>
        new ApiError(400, 'verify_invalid', 'Ссылка для подтверждения недействительна или устарела. Отправь письмо ещё раз из профиля.');
      if (!new RegExp(TOKEN_PATTERN).test(token)) throw invalid();
      await withTransaction(app.pg, async (db) => {
        const { rows: [row] } = await db.query(
          `SELECT v.user_id, v.used_at, v.expires_at > now() AS fresh, (u.email = v.email) AS same_email,
                  u.email_verified_at IS NOT NULL AS verified
             FROM email_verifications v JOIN users u ON u.id = v.user_id
            WHERE v.token_hash = $1 FOR UPDATE OF v, u`,
          [hashToken(token)],
        );
        if (!row || !row.same_email) throw invalid();
        // Opening the link twice (mail scanners, a second tap) is fine once the address is confirmed.
        if (row.verified) return;
        if (row.used_at || !row.fresh) throw invalid();
        await db.query('UPDATE users SET email_verified_at = now(), updated_at = now() WHERE id = $1', [row.user_id]);
        await db.query('UPDATE email_verifications SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [row.user_id]);
      });
      return { ok: true };
    },
  );
}
