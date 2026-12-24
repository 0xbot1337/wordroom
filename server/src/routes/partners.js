// Partner tutors: the application, the invitation link, what has been earned, and the owner's list.
// A partner never sees who the invited students are: only how many there are and the purchases without names.
import { randomInt } from 'node:crypto';
import { requireAuth } from '../auth/session.js';
import { withTransaction } from '../db.js';
import { ApiError, errors } from '../errors.js';
import { DEFAULT_PERCENT, JOIN_DAYS } from '../partners.js';
import { CURRENCY } from '../plans.js';
import { ownerGate } from './admin.js';

const ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz';
const newCode = () => Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

const code = { type: 'string', pattern: '^[0-9a-zA-Z]{4,20}$' };
const id = { type: 'string', pattern: '^[0-9]{1,18}$' };
const body = (properties, required = Object.keys(properties)) => ({
  body: { type: 'object', additionalProperties: false, required, properties },
});
const noInvite = () => errors.notFound('Такого приглашения нет: проверь ссылку.');
const noPartner = () => errors.notFound('Такого партнёра нет.');
const clean = (text) => text.replace(/\s+/g, ' ').trim();

const TOTALS = `
  (SELECT count(*)::int FROM referrals r WHERE r.partner_id = p.id) AS invited,
  (SELECT count(DISTINCT o.user_id)::int FROM partner_rewards w JOIN plus_orders o ON o.id = w.order_id
    WHERE w.partner_id = p.id AND w.cancelled_at IS NULL) AS buyers,
  (SELECT coalesce(sum(w.amount), 0)::int FROM partner_rewards w WHERE w.partner_id = p.id AND w.cancelled_at IS NULL) AS earned,
  (SELECT coalesce(sum(x.amount), 0)::int FROM partner_payouts x WHERE x.partner_id = p.id) AS paid`;
const totals = (row) => ({ invited: row.invited, buyers: row.buyers, earned: row.earned, paid: row.paid, balance: row.earned - row.paid });

/** @param {import('fastify').FastifyInstance} app */
export default async function partnerRoutes(app) {
  const db = app.pg;
  const auth = requireAuth(app);
  const admin = ownerGate(app).gate;
  const perMinute = { rateLimit: { max: app.config.rateLimit.auth, timeWindow: app.config.rateLimit.timeWindow } };

  async function view(userId) {
    const { rows: [row] } = await db.query(`SELECT p.*, ${TOTALS} FROM partners p WHERE p.user_id = $1`, [userId]);
    const { rows: [inviter] } = await db.query(
      "SELECT p.name FROM referrals r JOIN partners p ON p.id = r.partner_id WHERE r.user_id = $1 AND p.state <> 'pending'",
      [userId],
    );
    const base = { percent: row?.percent ?? DEFAULT_PERCENT, currency: CURRENCY, invitedBy: inviter?.name ?? null, partner: null };
    if (!row) return base;
    const partner = { state: row.state, name: row.name, about: row.about, since: row.created_at };
    if (row.state !== 'pending') {
      const rewards = await db.query(
        `SELECT w.created_at AS at, o.plan, o.amount AS price, w.percent, w.amount, w.cancelled_at IS NOT NULL AS cancelled
           FROM partner_rewards w JOIN plus_orders o ON o.id = w.order_id
          WHERE w.partner_id = $1 ORDER BY w.created_at DESC LIMIT 100`,
        [row.id],
      );
      const payouts = await db.query(
        'SELECT created_at AS at, amount, note FROM partner_payouts WHERE partner_id = $1 ORDER BY id DESC LIMIT 50',
        [row.id],
      );
      Object.assign(partner, { code: row.code, ...totals(row), rewards: rewards.rows, payouts: payouts.rows });
    }
    return { ...base, partner };
  }

  app.get('/api/partner', { preParsing: auth }, async (request) => view(request.user.id));

  app.post(
    '/api/partner',
    { preParsing: auth, bodyLimit: 4096, config: perMinute, schema: body({ name: { type: 'string', maxLength: 60 }, about: { type: 'string', maxLength: 500 } }) },
    async (request) => {
      const name = clean(request.body.name);
      const about = request.body.about.trim();
      if (name.length < 2) throw errors.invalid('Напиши имя, которое увидят ученики.');
      if (about.length < 10) throw errors.invalid('Расскажи в двух словах, кого и чему ты учишь.');
      const userId = request.user.id;
      for (let made = null; !made;) {
        const { rows: [mine] } = await db.query('SELECT state FROM partners WHERE user_id = $1', [userId]);
        // The name is shown to students, so after the approval only the owner changes it.
        if (mine && mine.state !== 'pending') throw new ApiError(409, 'conflict', 'Заявка уже рассмотрена. Обнови страницу.');
        const result = await db.query(
          `INSERT INTO partners (user_id, code, name, about, percent) VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (user_id) DO UPDATE SET name = excluded.name, about = excluded.about WHERE partners.state = 'pending'
           RETURNING id`,
          [userId, newCode(), name, about, DEFAULT_PERCENT],
        ).catch((err) => { if (err.code === '23505') return { rows: [] }; throw err; });
        [made] = result.rows;
      }
      return view(userId);
    },
  );

  // Public: the page behind the link greets the student with the tutor's name.
  app.get('/api/partner/invite/:code', { config: perMinute, schema: { params: { type: 'object', properties: { code } } } }, async (request) => {
    const { rows: [row] } = await db.query("SELECT name FROM partners WHERE code = $1 AND state = 'active'", [request.params.code.toLowerCase()]);
    if (!row) throw noInvite();
    return row;
  });

  app.post('/api/partner/join', { preParsing: auth, bodyLimit: 1024, config: perMinute, schema: body({ code }) }, async (request) => {
    const userId = request.user.id;
    const { rows: [partner] } = await db.query(
      "SELECT id, user_id, name FROM partners WHERE code = $1 AND state = 'active'",
      [request.body.code.toLowerCase()],
    );
    if (!partner) throw noInvite();
    if (String(partner.user_id) === String(userId)) throw new ApiError(409, 'own_invite', 'Это твоя собственная ссылка.');
    const added = await db.query(
      `INSERT INTO referrals (user_id, partner_id)
       SELECT u.id, $2 FROM users u WHERE u.id = $1 AND u.created_at > now() - make_interval(days => $3)
          AND NOT EXISTS (SELECT 1 FROM plus_orders o WHERE o.user_id = u.id AND o.paid_at IS NOT NULL)
       ON CONFLICT (user_id) DO NOTHING RETURNING partner_id`,
      [userId, partner.id, JOIN_DAYS],
    );
    if (!added.rowCount) {
      const { rows: [mine] } = await db.query('SELECT partner_id FROM referrals WHERE user_id = $1', [userId]);
      if (mine && String(mine.partner_id) === String(partner.id)) return { name: partner.name };
      throw new ApiError(409, 'not_new', mine ? 'Аккаунт уже привязан к другому приглашению.' : 'Приглашение действует только для новых аккаунтов.');
    }
    return { name: partner.name };
  });

  // ---------------------------------------------------------------- the owner

  app.get('/api/admin/partners', admin, async () => {
    const { rows } = await db.query(
      `SELECT p.id, p.user_id AS account, p.name, p.about, p.code, p.percent, p.state, p.created_at AS since, u.email, ${TOTALS}
         FROM partners p LEFT JOIN users u ON u.id = p.user_id
        ORDER BY p.state <> 'pending', p.id DESC LIMIT 500`,
    );
    return { currency: CURRENCY, partners: rows.map((row) => ({ ...row, ...totals(row) })) };
  });

  app.post(
    '/api/admin/partners',
    { ...admin, schema: body({ id, state: { type: 'string', enum: ['active', 'blocked'] }, percent: { type: 'integer', minimum: 1, maximum: 50 } }, ['id']) },
    async (request) => {
      const { id: partnerId, state = null, percent = null } = request.body;
      const done = await db.query(
        `UPDATE partners SET state = coalesce($2, state), percent = coalesce($3, percent),
                decided_at = CASE WHEN $2::text IS NULL THEN decided_at ELSE now() END WHERE id = $1`,
        [partnerId, state, percent],
      );
      if (!done.rowCount) throw noPartner();
      return { ok: true };
    },
  );

  // The money itself is sent by the owner outside the site; this only writes it down.
  app.post(
    '/api/admin/partners/payout',
    { ...admin, schema: body({ id, amount: { type: 'integer', minimum: 1, maximum: 100_000_000 }, note: { type: 'string', maxLength: 200 } }, ['id', 'amount']) },
    async (request) => withTransaction(db, async (client) => {
      const { id: partnerId, amount, note = '' } = request.body;
      const locked = await client.query('SELECT 1 FROM partners WHERE id = $1 FOR UPDATE', [partnerId]);
      if (!locked.rowCount) throw noPartner();
      const { rows: [row] } = await client.query(`SELECT ${TOTALS} FROM partners p WHERE p.id = $1`, [partnerId]);
      if (amount > row.earned - row.paid) throw errors.invalid('Сумма больше, чем накоплено у партнёра.');
      await client.query(
        'INSERT INTO partner_payouts (partner_id, amount, note, created_by) VALUES ($1, $2, $3, $4)',
        [partnerId, amount, note.trim(), request.user.id],
      );
      return { ok: true };
    }),
  );
}
