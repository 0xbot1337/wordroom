// /api/stats — streak, reviews per day (last 90 local days) and word counts for the signed-in user.
//
// `tz` is the value of `new Date().getTimezoneOffset()` on the client (minutes, UTC − local;
// Moscow = −180). Days are counted in the learner's local time.
import { requireAuth } from '../auth/session.js';
import { ApiError } from '../errors.js';
import { createKeyedLimiter } from '../limits.js';

const DAY_MS = 86_400_000;
const DAYS = 90;
// ARCHITECTURE.md §4: a day counts when the daily goal is met or at least 10 reviews were done.
export const STREAK_MIN_REVIEWS = 10;

const isoDay = (day) => new Date(day * DAY_MS).toISOString().slice(0, 10);
const dayOf = (isoDate) => Math.floor(Date.parse(`${isoDate}T00:00:00Z`) / DAY_MS);

/** @param {import('fastify').FastifyInstance} app */
export default async function statsRoutes(app) {
  // The per-day aggregate reads the account's whole review history: one at a time per account.
  const gate = createKeyedLimiter({
    concurrency: 1,
    queue: 3,
    busy: () => new ApiError(429, 'busy', 'Статистика уже считается. Попробуй ещё раз через несколько секунд.'),
  });

  app.get(
    '/api/stats',
    {
      preParsing: requireAuth(app),
      schema: {
        querystring: {
          type: 'object',
          properties: { tz: { type: 'integer', minimum: -840, maximum: 840, default: 0 } },
        },
        response: {
          200: {
            type: 'object',
            properties: {
              streak: { type: 'integer' },
              today: { type: 'object', properties: { date: { type: 'string' }, count: { type: 'integer' } } },
              reviewsByDay: {
                type: 'array',
                items: { type: 'object', properties: { date: { type: 'string' }, count: { type: 'integer' } } },
              },
              totalReviews: { type: 'integer' },
              known: { type: 'integer' },
              learning: { type: 'integer' },
            },
          },
        },
      },
    },
    async (request) => gate.run(request.user.id, () => stats(request.user.id, request.query.tz ?? 0)),
  );

  async function stats(userId, tz) {
    const shift = tz * 60_000;
    const [days, counts, daily] = await Promise.all([
      app.pg.query(
        `SELECT floor((t - $2::bigint) / ${DAY_MS}.0)::int AS day, count(*)::int AS n
           FROM reviews WHERE user_id = $1 GROUP BY 1 ORDER BY 1 DESC`,
        [userId, shift],
      ),
      app.pg.query(
        `SELECT count(*) FILTER (WHERE value->>'status' = 'known')::int AS known,
                count(*) FILTER (WHERE value->>'status' IN ('learning', 'review'))::int AS learning
           FROM kv WHERE user_id = $1 AND key LIKE 'p:%' AND NOT deleted`,
        [userId],
      ),
      app.pg.query(`SELECT value FROM kv WHERE user_id = $1 AND key = 'daily' AND NOT deleted`, [userId]),
    ]);

    const byDay = new Map(days.rows.map((r) => [r.day, r.n]));
    const today = Math.floor((Date.now() - shift) / DAY_MS);
    const dailyValue = daily.rows[0]?.value;
    const goalDay = dailyValue?.goalMet && typeof dailyValue.date === 'string' ? dayOf(dailyValue.date) : null;
    const counts90 = [];
    for (let d = today - DAYS + 1; d <= today; d++) counts90.push({ date: isoDay(d), count: byDay.get(d) ?? 0 });

    const qualifies = (d) => (byDay.get(d) ?? 0) >= STREAK_MIN_REVIEWS || d === goalDay;
    let streak = 0;
    let d = qualifies(today) ? today : today - 1; // today may still be in progress
    while (qualifies(d)) {
      streak++;
      d--;
    }
    // The client keeps its own streak (it knows the daily goal); trust it while it is current.
    if (Number.isInteger(dailyValue?.streak) && typeof dailyValue.lastActiveDate === 'string') {
      const last = dayOf(dailyValue.lastActiveDate);
      if (last === today || last === today - 1) streak = Math.max(streak, dailyValue.streak);
    }

    let totalReviews = 0;
    for (const r of days.rows) totalReviews += r.n;
    return {
      streak,
      today: { date: isoDay(today), count: byDay.get(today) ?? 0 },
      reviewsByDay: counts90,
      totalReviews,
      known: counts.rows[0].known,
      learning: counts.rows[0].learning,
    };
  }
}
