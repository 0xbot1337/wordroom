// Merges one account into another when the learner proves they own both (e.g. a Telegram-only account from
// the Mini App and an email account from the browser). Progress is combined last-writer-wins per key, every
// moved row gets a fresh `rev` so the target's other devices pull it, and the source account is deleted.
import { mergePartners } from '../partners.js';
import { mergePlus } from '../payments/ledger.js';

/** Takes the per-account sync locks (routes/sync.js) of both accounts, in id order so two merges cannot deadlock. */
export async function lockAccounts(db, ...ids) {
  for (const id of [...new Set(ids.map(Number))].sort((a, b) => a - b)) {
    await db.query("SELECT pg_advisory_xact_lock(hashtextextended('wordroom-sync:' || $1::text, 0))", [id]);
  }
}

/**
 * Must run inside a transaction. Moves kv rows and reviews of `fromId` to `intoId` and deletes `fromId`.
 * The caller moves identities (telegram_id, google_sub, email) afterwards: unique columns must be free first.
 * @param {import('pg').PoolClient} db
 */
export async function mergeAccounts(db, fromId, intoId) {
  if (Number(fromId) === Number(intoId)) return;
  await lockAccounts(db, fromId, intoId);
  await db.query(
    `INSERT INTO kv AS kv (user_id, key, value, updated_at, deleted, size, rev)
     SELECT $2, key, value, updated_at, deleted, size, nextval('kv_rev_seq') FROM kv WHERE user_id = $1
     ON CONFLICT (user_id, key) DO UPDATE
       SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at, deleted = EXCLUDED.deleted,
           size = EXCLUDED.size, rev = EXCLUDED.rev
     WHERE EXCLUDED.updated_at > kv.updated_at`,
    [fromId, intoId],
  );
  await db.query(
    `INSERT INTO reviews (user_id, k, r, t, mode, ms)
     SELECT $2, k, r, t, mode, ms FROM reviews WHERE user_id = $1
     ON CONFLICT (user_id, k, t) DO NOTHING`,
    [fromId, intoId],
  );
  const { rows: [from] } = await db.query('SELECT name FROM users WHERE id = $1', [fromId]);
  await db.query('UPDATE material_reports SET user_id=$2 WHERE user_id=$1', [fromId,intoId]);
  const pair=[fromId,intoId];
  await db.query('UPDATE word_folders SET owner_id=$2 WHERE owner_id=$1',pair);
  // One publication per slot. Keep the destination account's publication on a collision.
  await db.query(`UPDATE word_tips t SET owner_id=$2 WHERE t.owner_id=$1 AND NOT EXISTS
    (SELECT 1 FROM word_tips d WHERE d.owner_id=$2 AND d.word_key=t.word_key AND d.field=t.field)`,pair);
  await db.query(`INSERT INTO tip_votes(tip_id,voter_id)
    SELECT v.tip_id,$2 FROM tip_votes v JOIN word_tips t ON t.id=v.tip_id
    WHERE v.voter_id=$1 AND t.owner_id<>$2 ON CONFLICT DO NOTHING`,pair);
  await db.query('DELETE FROM tip_votes v USING word_tips t WHERE v.tip_id=t.id AND v.voter_id=$1 AND t.owner_id=$1',[intoId]);
  // The picture moves only when the destination has none. The settings of the daily Telegram message
  // (daily-bot.js) follow the Telegram account, so /stop survives the merge; so do the sent days.
  await db.query(`INSERT INTO user_photos (user_id,type,bytes) SELECT $2,p.type,p.bytes FROM user_photos p
    WHERE p.user_id=$1 AND EXISTS (SELECT 1 FROM users u WHERE u.id=$2 AND u.avatar IS NULL) ON CONFLICT DO NOTHING`,pair);
  await db.query('UPDATE users SET avatar=(SELECT avatar FROM users WHERE id=$1) WHERE id=$2 AND avatar IS NULL',pair);
  await db.query(`INSERT INTO bot_prefs (user_id,daily,monthly,days,again,mail,hour,tz,blocked_tg)
    SELECT $2,p.daily,p.monthly,p.days,p.again,p.mail,p.hour,p.tz,p.blocked_tg FROM bot_prefs p JOIN users u ON u.id=p.user_id
     WHERE p.user_id=$1 AND u.telegram_id IS NOT NULL
    ON CONFLICT (user_id) DO UPDATE SET daily=EXCLUDED.daily,monthly=EXCLUDED.monthly,days=EXCLUDED.days,again=EXCLUDED.again,mail=EXCLUDED.mail,hour=EXCLUDED.hour,tz=EXCLUDED.tz,blocked_tg=EXCLUDED.blocked_tg`,pair);
  await db.query('UPDATE visits SET user_id=$2 WHERE user_id=$1',pair);
  await db.query('INSERT INTO monthly_reports (user_id,month,state,created_at) SELECT $2,month,state,created_at FROM monthly_reports WHERE user_id=$1 ON CONFLICT DO NOTHING',pair);
  await db.query('INSERT INTO bot_daily (user_id,day,state,created_at) SELECT $2,day,state,created_at FROM bot_daily WHERE user_id=$1 ON CONFLICT DO NOTHING',pair);
  await mergePlus(db, fromId, intoId); // subscription periods and orders
  await mergePartners(db, fromId, intoId); // invitations and what they earned
  // Words from the tutor and lesson marks (routes/students.js). The destination's own assignment of a word stays.
  await db.query(`UPDATE teacher_words t SET user_id=$2 WHERE t.user_id=$1 AND NOT EXISTS
    (SELECT 1 FROM teacher_words d WHERE d.user_id=$2 AND d.word_key=t.word_key)`,pair);
  await db.query('INSERT INTO lesson_words (user_id,word_key,used_on) SELECT $2,word_key,used_on FROM lesson_words WHERE user_id=$1 ON CONFLICT DO NOTHING',pair);
  await db.query('UPDATE homework SET user_id=$2 WHERE user_id=$1',pair);
  await db.query('DELETE FROM users WHERE id = $1', [fromId]); // cascades sessions, codes, kv, reviews
  if (from?.name) {
    await db.query("UPDATE users SET name = $2, updated_at = now() WHERE id = $1 AND name = ''", [intoId, from.name]);
  }
}
