// Partner tutors: who invited an account and what the inviter gets from its paid orders.
// Called inside the transactions of routes/plus.js and auth/merge.js. The routes are in routes/partners.js.

/** Share of a new partner, percent of the paid amount. The owner can change it for each partner. */
export const DEFAULT_PERCENT = 10;
/** An invitation can be attached only to an account made this recently: an old student is not "invited" again. */
export const JOIN_DAYS = 7;

/** Whole kopecks, never more than the exact share. */
export const share = (amount, percent) => Math.floor((amount * percent) / 100);

/** An order has been paid: its reward, if the learner was invited by a partner who is still active. */
export async function addReward(db, order) {
  const { rows: [partner] } = await db.query(
    `SELECT p.id, p.percent FROM referrals r JOIN partners p ON p.id = r.partner_id
      WHERE r.user_id = $1 AND p.state = 'active'`,
    [order.user_id],
  );
  if (!partner) return;
  await db.query(
    `INSERT INTO partner_rewards (order_id, partner_id, percent, amount) VALUES ($1, $2, $3, $4)
     ON CONFLICT (order_id) DO NOTHING`,
    [order.id, partner.id, partner.percent, share(order.amount, partner.percent)],
  );
}

/** A paid order was cancelled (refund, mistake): the reward goes too, even when it was already paid out. */
export const cancelReward = (db, orderId) =>
  db.query('UPDATE partner_rewards SET cancelled_at = now() WHERE order_id = $1 AND cancelled_at IS NULL', [orderId]);

/** Part of mergeAccounts(): the invitation, the partner and the money of the source account go to the target. */
export async function mergePartners(db, fromId, intoId) {
  await db.query(
    `UPDATE referrals SET user_id = $2 WHERE user_id = $1 AND NOT EXISTS (SELECT 1 FROM referrals WHERE user_id = $2)`,
    [fromId, intoId],
  );
  const { rows } = await db.query('SELECT id, user_id FROM partners WHERE user_id = ANY($1::bigint[]) ORDER BY id FOR UPDATE', [[fromId, intoId]]);
  const from = rows.find((p) => String(p.user_id) === String(fromId));
  const into = rows.find((p) => String(p.user_id) === String(intoId));
  if (from && !into) await db.query('UPDATE partners SET user_id = $2 WHERE id = $1', [from.id, intoId]);
  if (from && into) {
    for (const table of ['referrals', 'partner_rewards', 'partner_payouts']) {
      await db.query(`UPDATE ${table} SET partner_id = $2 WHERE partner_id = $1`, [from.id, into.id]);
    }
    await db.query('DELETE FROM partners WHERE id = $1', [from.id]);
  }
  // Nobody is their own student.
  await db.query('DELETE FROM referrals r USING partners p WHERE p.id = r.partner_id AND p.user_id = r.user_id AND r.user_id = $1', [intoId]);
}
