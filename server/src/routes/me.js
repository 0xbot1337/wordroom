// /api/me — profile update and account deletion.
import { verifyPassword } from '../auth/password.js';
import { clearSessionCookie, publicUser, requireAuth } from '../auth/session.js';
import { ApiError } from '../errors.js';
import { cleanName, nameSchema, okSchema, passwordSchema, userResponse } from './schemas.js';

/** @param {import('fastify').FastifyInstance} app */
export default async function meRoutes(app) {
  const authenticate = requireAuth(app);

  app.patch(
    '/api/me',
    {
      preParsing: authenticate,
      schema: {
        body: { type: 'object', additionalProperties: false, properties: { name: nameSchema } },
        response: { 200: userResponse },
      },
    },
    async (request) => {
      let user = request.user;
      if (request.body?.name !== undefined) {
        ({ rows: [user] } = await app.pg.query(
          'UPDATE users SET name = $2, updated_at = now() WHERE id = $1 RETURNING *',
          [user.id, cleanName(request.body.name)],
        ));
      }
      return { user: publicUser(user, app.ownerDigest) };
    },
  );

  app.delete(
    '/api/me',
    {
      config: { rateLimit: { max: app.config.rateLimit.auth, timeWindow: app.config.rateLimit.timeWindow } },
      preParsing: authenticate,
      schema: {
        body: {
          type: ['object', 'null'],
          additionalProperties: false,
          properties: { password: passwordSchema },
        },
        response: { 200: okSchema },
      },
    },
    async (request, reply) => {
      const user = request.user;
      if (user.password_hash && !(await verifyPassword(request.body?.password ?? '', user.password_hash))) {
        throw new ApiError(403, 'wrong_password', 'Неверный пароль. Чтобы удалить аккаунт, введи текущий пароль.');
      }
      // ON DELETE CASCADE removes sessions, resets, kv and reviews.
      await app.pg.query('DELETE FROM users WHERE id = $1', [user.id]);
      clearSessionCookie(reply, app.config);
      request.log.info('account deleted');
      return { ok: true };
    },
  );
}
