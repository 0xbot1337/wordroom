// Subscription periods in the database. Every change of an account's subscription runs in a transaction that
// first calls lockAccount(), so concurrent codes, payments, grants and account merges of one account queue up.
// The lock is the account's own row in `users`: the callers of mergeAccounts() already hold it (FOR UPDATE), so a
// separate lock taken in another order could deadlock with them.
import { subscription } from '../plans.js';

const lock = (db, ...ids) =>
  db.query('SELECT 1 FROM users WHERE id = ANY($1::bigint[]) ORDER BY id FOR NO KEY UPDATE', [ids]);

/** @returns {Promise<boolean>} false when the account no longer exists (deleted or merged meanwhile) */
export const lockAccount = async (db, userId) => (await lock(db, userId)).rowCount > 0;

/** Current subscription of an account: {active, plan, until, forever}. */
export async function readSubscription(db, userId) {
  const { rows } = await db.query(
    'SELECT plan, months, granted_at FROM plus_periods WHERE user_id = $1 AND revoked_at IS NULL ORDER BY granted_at, id',
    [userId],
  );
  return subscription(rows);
}

/**
 * Adds a period to a locked account.
 * @param {{userId: number, plan: string, months: number|null, promoId?: number, orderId?: number, by?: number}} period
 */
export async function addPeriod(db, { userId, plan, months, promoId = null, orderId = null, by = null }) {
  const source = promoId ? 'promo' : orderId ? 'order' : 'grant';
  await db.query(
    `INSERT INTO plus_periods (user_id, plan, months, source, promo_id, order_id, granted_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [userId, plan, months, source, promoId, orderId, by],
  );
}

/**
 * Part of mergeAccounts() (auth/merge.js), before the source account is deleted: its orders and periods move to
 * the target. A code both accounts have used counts once, like for any single account.
 */
export async function mergePlus(db, fromId, intoId) {
  await lock(db, fromId, intoId);
  await db.query('UPDATE plus_orders SET user_id = $2 WHERE user_id = $1', [fromId, intoId]);
  await db.query(
    `UPDATE plus_periods p SET user_id = $2 WHERE p.user_id = $1 AND NOT EXISTS
       (SELECT 1 FROM plus_periods d WHERE d.user_id = $2 AND d.promo_id = p.promo_id)`,
    [fromId, intoId],
  );
}
