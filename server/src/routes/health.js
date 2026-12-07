// /api/health — liveness + database check (used by Docker HEALTHCHECK and hosting platforms).
//
// Not rate limited (monitors poll it from shared addresses), so the database check is shared: at most one
// `SELECT 1` per CHECK_EVERY_MS however many requests arrive. A flood of health checks cannot occupy the pool.
const CHECK_EVERY_MS = 1000;

const healthSchema = { type: 'object', properties: { ok: { type: 'boolean' }, db: { type: 'boolean' }, version: { type: 'string' } } };

/** @param {import('fastify').FastifyInstance} app */
export default async function healthRoutes(app) {
  let last = { at: -Infinity, check: null };
  const dbReachable = () => {
    const now = Date.now();
    if (!last.check || now - last.at >= CHECK_EVERY_MS) {
      last = {
        at: now,
        check: app.pg.query('SELECT 1').then(
          () => true,
          (err) => {
            app.log.warn({ err: { message: err.message, code: err.code } }, 'health: database unreachable');
            return false;
          },
        ),
      };
    }
    return last.check;
  };

  app.get(
    '/api/health',
    {
      config: { rateLimit: false },
      schema: { response: { '2xx': healthSchema, 503: healthSchema } },
    },
    async (request, reply) => {
      const db = await dbReachable();
      reply.header('cache-control', 'no-store');
      if (!db) reply.code(503);
      return { ok: db, db, version: app.config.version };
    },
  );
}
