// The learner's cabinet: the avatar and the daily Telegram message.
//
//  GET   /api/profile              → {avatar, daily: {available, linked, on, hour, tz, blocked}}
//  PATCH /api/profile              {avatar?: 'set:<id>' | null, daily?: {on?, hour?, tz?}} → the same
//  POST  /api/profile/avatar       {image: base64 of a WebP or JPEG picture, at most 60 KB} → {user}
//  GET   /api/profile/avatar/:id   the picture itself; only for its owner and for the site owner
//
// The web app crops a picture to a square and re-encodes it before the upload (web/src/views/account/photo.js),
// so what arrives is small and has no EXIF data; the server checks the type by the first bytes and the size.
import { createHash } from 'node:crypto';
import { isOwner, publicUser, requireAuth } from '../auth/session.js';
import { DEFAULT_HOUR, DEFAULT_TZ, dailyEnabled, validTimeZone } from '../daily-bot.js';
import { withTransaction } from '../db.js';
import { ApiError, errors } from '../errors.js';
import { bitsOf, daysOf } from '../reminders.js';
import { ownerGate } from './admin.js';
import { userResponse } from './schemas.js';

export const MAX_PHOTO_BYTES = 60 * 1024;
const SET_AVATAR = '^set:[a-z]{2,20}$';

/** 'image/webp' | 'image/jpeg' by the content, or null for anything else. */
export function photoType(bytes) {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  const ascii = (from, to) => bytes.toString('latin1', from, to);
  if (bytes.length > 16 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP' && /^VP8[ LX]$/.test(ascii(12, 16))) return 'image/webp';
  return null;
}

const profileResponse = {
  type: 'object',
  properties: {
    avatar: { type: ['string', 'null'] },
    monthly: { type: 'object', properties: { on: { type: 'boolean' }, by: { type: ['string', 'null'] } } }, // by: 'telegram' | 'email'
    // days of the week with messages (1 is Monday), a second reminder in the evening, letters
    remind: { type: 'object', properties: { days: { type: 'array', items: { type: 'integer' } }, again: { type: 'boolean' }, mail: { type: 'boolean' }, canMail: { type: 'boolean' } } },
    daily: {
      type: 'object',
      properties: {
        available: { type: 'boolean' }, // the bot runs on this server
        linked: { type: 'boolean' },
        on: { type: 'boolean' },
        hour: { type: 'integer' },
        tz: { type: 'string' },
        blocked: { type: 'boolean' }, // Telegram refused: the bot was blocked or never started
      },
    },
  },
};

/** @param {import('fastify').FastifyInstance} app */
export default async function profileRoutes(app) {
  const { config } = app;
  const authenticate = requireAuth(app);
  const { gate } = ownerGate(app);
  const limit = (max) => ({ rateLimit: { max: Math.min(max, config.rateLimit.global), timeWindow: '10 minutes' } });

  async function profile(userId) {
    const { rows: [row] } = await app.pg.query(
      `SELECT u.avatar, u.telegram_id, u.email_verified_at, p.monthly, p.days, p.again, p.mail, p.daily, p.hour, p.tz, p.blocked_tg
         FROM users u LEFT JOIN bot_prefs p ON p.user_id = u.id WHERE u.id = $1`,
      [userId],
    );
    if (!row) throw errors.unauthorized(); // deleted meanwhile
    return {
      avatar: row.avatar,
      monthly: {
        on: row.monthly ?? true,
        by: dailyEnabled(config) && row.telegram_id && row.blocked_tg !== row.telegram_id ? 'telegram' : config.smtpUrl && row.email_verified_at ? 'email' : null,
      },
      remind: { days: daysOf(row.days ?? 127), again: row.again ?? false, mail: row.mail ?? false, canMail: Boolean(config.smtpUrl && row.email_verified_at) },
      daily: {
        available: dailyEnabled(config),
        linked: Boolean(row.telegram_id),
        on: row.daily ?? true,
        hour: row.hour ?? DEFAULT_HOUR,
        tz: row.tz ?? DEFAULT_TZ,
        blocked: Boolean(row.telegram_id) && row.blocked_tg === row.telegram_id,
      },
    };
  }

  app.get('/api/profile', { preParsing: authenticate, schema: { response: { 200: profileResponse } } }, async (request) => profile(request.user.id));

  app.patch(
    '/api/profile',
    {
      preParsing: authenticate,
      config: limit(120),
      bodyLimit: 4 * 1024,
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          minProperties: 1,
          properties: {
            avatar: { type: ['string', 'null'], pattern: SET_AVATAR },
            monthly: { type: 'boolean' },
            remind: {
              type: 'object', additionalProperties: false, minProperties: 1,
              properties: { days: { type: 'array', maxItems: 7, uniqueItems: true, items: { type: 'integer', minimum: 1, maximum: 7 } }, again: { type: 'boolean' }, mail: { type: 'boolean' } },
            },
            daily: {
              type: 'object',
              additionalProperties: false,
              minProperties: 1,
              properties: {
                on: { type: 'boolean' },
                hour: { type: 'integer', minimum: 0, maximum: 23 },
                tz: { type: 'string', maxLength: 64 },
              },
            },
          },
        },
        response: { 200: profileResponse },
      },
    },
    async (request) => {
      const { avatar, daily, monthly, remind } = request.body;
      const { id } = request.user;
      if (daily?.tz !== undefined && !validTimeZone(daily.tz)) throw errors.invalid('Неизвестный часовой пояс.');
      await withTransaction(app.pg, async (db) => {
        if (avatar !== undefined) {
          await db.query('UPDATE users SET avatar = $2, updated_at = now() WHERE id = $1', [id, avatar]);
          await db.query('DELETE FROM user_photos WHERE user_id = $1', [id]);
        }
        if (monthly !== undefined) await db.query('INSERT INTO bot_prefs (user_id, monthly) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET monthly = EXCLUDED.monthly', [id, monthly]);
        if (remind) {
          await db.query(
            `INSERT INTO bot_prefs AS p (user_id, days, again, mail) VALUES ($1, COALESCE($2, 127), COALESCE($3, false), COALESCE($4, false))
             ON CONFLICT (user_id) DO UPDATE SET days = COALESCE($2, p.days), again = COALESCE($3, p.again), mail = COALESCE($4, p.mail)`,
            [id, remind.days ? bitsOf(remind.days) : null, remind.again ?? null, remind.mail ?? null],
          );
        }
        if (daily) {
          // Switching the message on also tries a chat again that refused it before.
          await db.query(
            `INSERT INTO bot_prefs AS p (user_id, daily, hour, tz)
             VALUES ($1, COALESCE($2, true), COALESCE($3, ${DEFAULT_HOUR}), COALESCE($4, '${DEFAULT_TZ}'))
             ON CONFLICT (user_id) DO UPDATE SET daily = COALESCE($2, p.daily), hour = COALESCE($3, p.hour), tz = COALESCE($4, p.tz),
               blocked_tg = CASE WHEN $2 THEN NULL ELSE p.blocked_tg END`,
            [id, daily.on ?? null, daily.hour ?? null, daily.tz ?? null],
          );
        }
      });
      return profile(id);
    },
  );

  app.post(
    '/api/profile/avatar',
    {
      preParsing: authenticate,
      config: limit(20),
      bodyLimit: 96 * 1024, // 60 KB in base64 is 80 KB
      schema: {
        body: {
          type: 'object',
          required: ['image'],
          additionalProperties: false,
          properties: { image: { type: 'string', minLength: 4, pattern: '^[A-Za-z0-9+/]+={0,2}$' } },
        },
        response: { 200: userResponse },
      },
    },
    async (request) => {
      const bytes = Buffer.from(request.body.image, 'base64');
      if (bytes.length > MAX_PHOTO_BYTES) throw new ApiError(413, 'photo_too_large', 'Картинка больше 60 КБ. Выбери другую.');
      const type = photoType(bytes);
      if (!type) throw new ApiError(415, 'photo_type', 'Подойдёт только картинка WebP или JPEG.');
      const version = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
      const { id } = request.user;
      const user = await withTransaction(app.pg, async (db) => {
        const { rows: [row] } = await db.query('UPDATE users SET avatar = $2, updated_at = now() WHERE id = $1 RETURNING *', [id, `photo:${version}`]);
        if (!row) throw errors.unauthorized();
        await db.query(
          `INSERT INTO user_photos (user_id, type, bytes) VALUES ($1, $2, $3)
           ON CONFLICT (user_id) DO UPDATE SET type = EXCLUDED.type, bytes = EXCLUDED.bytes, updated_at = now()`,
          [id, type, bytes],
        );
        return row;
      });
      return { user: publicUser(user, app.ownerDigest) };
    },
  );

  app.get(
    '/api/profile/avatar/:id',
    {
      preParsing: authenticate,
      schema: { params: { type: 'object', properties: { id: { type: 'string', pattern: '^[1-9][0-9]{0,14}$' } } } },
    },
    async (request, reply) => {
      const id = Number(request.params.id);
      if (id !== Number(request.user.id)) {
        // Other learners get the same answer for a missing picture and for somebody else's.
        if (!isOwner(request.user, app.ownerDigest)) throw errors.notFound('Картинка не найдена.');
        await gate.preParsing(request, reply); // the site owner, with the code from the mail
      }
      const { rows: [photo] } = await app.pg.query(
        `SELECT p.type, p.bytes, u.avatar FROM user_photos p JOIN users u ON u.id = p.user_id WHERE p.user_id = $1`,
        [id],
      );
      if (!photo) throw errors.notFound('Картинка не найдена.');
      const etag = `"${photo.avatar}"`;
      reply
        .header('cache-control', 'private, max-age=86400')
        .header('vary', [reply.getHeader('vary'), 'Authorization, Cookie'].filter(Boolean).join(', '))
        .header('etag', etag)
        .header('x-content-type-options', 'nosniff');
      if (request.headers['if-none-match'] === etag) return reply.code(304).send();
      return reply.type(photo.type).send(photo.bytes);
    },
  );
}
