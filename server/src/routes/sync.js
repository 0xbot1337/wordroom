// /api/sync — per-key last-writer-wins sync of the client kv store + append-only reviews (ARCHITECTURE.md §5).
//
// Every accepted write gets a fresh `rev` from the global sequence kv_rev_seq (kv rows and reviews share
// it). A client keeps the `rev` from the last response as its cursor and sends it back as `since`.
// Responses are paged: at most KV_PAGE items (and about PAGE_BYTES of values) and REVIEWS_PAGE reviews. When
// `more` is true, `rev` is the cursor of the last row included, so a client that simply stores `rev` and
// syncs again never misses data.
//
// Conflicts: the newer `updatedAt` wins. On equal `updatedAt` the value already on the server wins (the server
// is the arbiter: the first write to arrive is kept) and is sent back to the losing device, which must accept
// it so that every device converges. `updatedAt` / review `t` more than a day ahead of the server clock are
// refused (`clock_skew`): one device with a wrong clock would otherwise win every conflict until that date.
//
// Syncs of one account run one at a time in this process (and under a database lock across processes);
// a few more may wait, further concurrent ones get 429 `sync_busy`.
import { requireAuth } from '../auth/session.js';
import { withTransaction } from '../db.js';
import { ApiError } from '../errors.js';
import { createKeyedLimiter } from '../limits.js';

export const KEY_PATTERN = '^(p:(words|phrasal|images|custom|colloc):.{1,200}|de:.{1,160}|prep:[a-z0-9-]{1,20}:(plan|log:[a-z0-9]{4,16}:[0-9]{1,4}|try:[a-z0-9-]{1,40})|settings|daily|focus|theory)$';
export const REVIEW_KEY_PATTERN = '^(words|phrasal|images|custom|colloc):.{1,200}$';
export const MAX_ITEMS = 5000;
export const MAX_REVIEWS = 20000;
export const MAX_VALUE_BYTES = 64 * 1024;
// All 39 workbooks, both exams and the grammar route of one learner take about 130 KB.
export const MAX_THEORY_BYTES = 256 * 1024;
const maxBytes = (key) => (key === 'theory' ? MAX_THEORY_BYTES : MAX_VALUE_BYTES);
export const MAX_FUTURE_MS = 86_400_000;
const KV_PAGE = 5000;
const REVIEWS_PAGE = 20000;
// Byte budget of the values in one response page (stored sizes + a per-row allowance for key and metadata).
// Without it a page could hold 5000 values of 64 KB each (~320 MB).
export const PAGE_BYTES = 4 * 1024 * 1024;
const ROW_OVERHEAD = 128;
const MAX_MS = 2_147_483_647;

const itemSchema = {
  type: 'object',
  required: ['key', 'updatedAt'],
  additionalProperties: false,
  properties: {
    key: { type: 'string', maxLength: 260, pattern: KEY_PATTERN },
    value: {},
    updatedAt: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
    deleted: { type: 'boolean', default: false },
  },
};
const reviewSchema = {
  type: 'object',
  required: ['k', 'r', 't'],
  additionalProperties: false,
  properties: {
    k: { type: 'string', maxLength: 260, pattern: REVIEW_KEY_PATTERN },
    r: { type: 'integer', minimum: 1, maximum: 4 },
    t: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
    mode: { type: ['string', 'null'], maxLength: 32 },
    ms: { type: ['number', 'null'], minimum: 0 },
  },
};
const itemOut = {
  type: 'object',
  properties: { key: { type: 'string' }, value: {}, updatedAt: { type: 'integer' }, deleted: { type: 'boolean' } },
};
const reviewOut = {
  type: 'object',
  properties: {
    k: { type: 'string' },
    r: { type: 'integer' },
    t: { type: 'integer' },
    mode: { type: ['string', 'null'] },
    ms: { type: ['integer', 'null'] },
  },
};
const syncResponse = {
  type: 'object',
  properties: {
    rev: { type: 'integer' },
    more: { type: 'boolean' },
    items: { type: 'array', items: itemOut },
    reviews: { type: 'array', items: reviewOut },
    accepted: { type: 'object', properties: { items: { type: 'integer' }, reviews: { type: 'integer' } } },
  },
};

// Merge independent offline grammar exercises even when the older client reconnects last.
const object = value=>value && typeof value==='object'&&!Array.isArray(value)?value:{};
// Exam results (format: web/src/views/exams/progress.js): records of both devices stay, the web client trims the lists.
const union=(a,b,join)=>{
  const x=object(a), y=object(b);
  return Object.fromEntries([...new Set([...Object.keys(x),...Object.keys(y)])].map(k=>
    [k,!Object.hasOwn(x,k)?y[k]:!Object.hasOwn(y,k)?x[k]:join(x[k],y[k],k)]));
};
const EXAM_LOG=8;
const EXAM_RECORDS=new Map([
  ['sets',(a,b)=>{ // [best %, ok, total, at]
    if(!Array.isArray(a)||!Array.isArray(b)) return b;
    const last=a[3]>b[3]?a:b;
    return [Math.max(a[0],b[0]),...last.slice(1)];
  }],
  ['wrong',(a,b)=>Math.abs(a)>Math.abs(b)?a:b], // at, or -at when corrected
  ['tests',(a,b,id)=>{ // best: [points, max, scaled, at]; log: [[at, …]]
    if(!Array.isArray(a)||!Array.isArray(b)) return b;
    if(id!=='log') return a[0]/a[1]>b[0]/b[1]?a:b;
    return [...new Map([...a,...b].map(r=>[JSON.stringify(r),r])).values()].sort((p,q)=>q?.[0]-p?.[0]).slice(0,EXAM_LOG);
  }],
]);
export const mergeExams=(before,after)=>union(before,after,(a,b)=>union(a,b,(p,q,part)=>{
  const join=EXAM_RECORDS.get(part);
  return join?union(p,q,(g,h)=>union(g,h,join)):q;
}));
// Grammar route (web/src/views/grammar/route-model.js): steps { id: [stage, due, right, total] }. The record with more
// answers is the later one. Steps only assumed by an old level test (-1) do not come back.
export function mergeRoute(before,after){
  const old=object(before), now=object(after);
  const steps=Object.fromEntries(Object.entries(object(old.steps)).filter(([,r])=>Array.isArray(r)&&r[0]!==-1));
  const list=v=>Array.isArray(v)?v:[];
  const mine=[...new Map([...list(now.mine),...list(old.mine)].map(m=>[JSON.stringify(m),m])).values()].slice(0,30);
  return {...old,...now,steps:union(steps,now.steps,(a,b)=>!Array.isArray(b)||a[3]>b[3]?a:b),mine};
}
export function mergeLessons(previous, latest){
  const before=object(previous), after=object(latest);
  const grammar={...object(before.grammar),...object(after.grammar)};
  for(const [id,current] of Object.entries(object(after.grammar))){
    const old=Object.hasOwn(object(before.grammar),id)?object(before.grammar[id]):{};
    const practice={...object(old.practice)};
    for(const [key,score] of Object.entries(object(current?.practice))){
      if(!Object.hasOwn(practice,key)||Number(score?.at||0)>=Number(practice[key]?.at||0))
        Object.defineProperty(practice,key,{enumerable:true,configurable:true,value:score});
    }
    grammar[id]={...old,...object(current),practice};
  }
  const merged={...before,...after,grammar,speaking:{...object(before.speaking),...object(after.speaking)}};
  if(before.route&&after.route) merged.route=mergeRoute(before.route,after.route);
  if(!before.exams||!after.exams) return merged;
  const full={...merged,exams:mergeExams(before.exams,after.exams)};
  // Near the size limit the newer results are enough: a value that is too large would stop the whole sync.
  return Buffer.byteLength(JSON.stringify(full))>MAX_THEORY_BYTES?merged:full;
}
const toItem = (row) => ({ key: row.key, value: row.value, updatedAt: row.updated_at, deleted: row.deleted });
const toReview = (row) => ({ k: row.k, r: row.r, t: row.t, mode: row.mode, ms: row.ms });
const reviewId = (k, t) => `${t}\u0000${k}`;

const clockSkew = () =>
  new ApiError(
    400,
    'clock_skew',
    'Часы на устройстве спешат больше чем на сутки, поэтому синхронизация остановлена. ' +
      'Проверь дату и время в настройках устройства и синхронизируй снова.',
  );

/** Changes with rev > since, paged by count and by value bytes. Must run inside one snapshot (lock or REPEATABLE READ). */
async function changesSince(db, userId, since) {
  const [kv, reviews] = await Promise.all([
    // `fits`: the row starts inside the byte budget. Values of rows that do not fit are not even read.
    db.query(
      `SELECT key, CASE WHEN fits THEN value END AS value, updated_at, deleted, rev, size, fits
         FROM (SELECT key, value, updated_at, deleted, rev, size,
                      sum(size + ${ROW_OVERHEAD}) OVER (ORDER BY rev ROWS UNBOUNDED PRECEDING)
                        - (size + ${ROW_OVERHEAD}) < $4::bigint AS fits
                 FROM kv WHERE user_id = $1 AND rev > $2 ORDER BY rev LIMIT $3) page
        ORDER BY rev`,
      [userId, since, KV_PAGE + 1, PAGE_BYTES],
    ),
    db.query(
      `SELECT k, r, t, mode, ms, rev FROM reviews
        WHERE user_id = $1 AND rev > $2 ORDER BY rev LIMIT $3`,
      [userId, since, REVIEWS_PAGE + 1],
    ),
  ]);
  let boundary = Infinity;
  let kvEnd = kv.rows.findIndex((r) => !r.fits);
  if (kvEnd === -1) kvEnd = kv.rows.length;
  kvEnd = Math.min(kvEnd, KV_PAGE);
  if (kvEnd < kv.rows.length) boundary = kv.rows[kvEnd - 1].rev;
  if (reviews.rows.length > REVIEWS_PAGE) boundary = Math.min(boundary, reviews.rows[REVIEWS_PAGE - 1].rev);
  const more = boundary !== Infinity;
  return {
    more,
    boundary,
    items: more ? kv.rows.filter((r) => r.rev <= boundary) : kv.rows,
    reviews: more ? reviews.rows.filter((r) => r.rev <= boundary) : reviews.rows,
  };
}

async function maxRev(db, userId) {
  const { rows } = await db.query(
    `SELECT GREATEST(
       COALESCE((SELECT max(rev) FROM kv WHERE user_id = $1), 0),
       COALESCE((SELECT max(rev) FROM reviews WHERE user_id = $1), 0)) AS rev`,
    [userId],
  );
  return Number(rows[0].rev);
}

const quotaExceeded = () =>
  new ApiError(413, 'quota_exceeded', 'Слишком много данных в аккаунте. Удали лишние свои слова и попробуй снова.');

/** @param {import('fastify').FastifyInstance} app */
export default async function syncRoutes(app) {
  const authenticate = requireAuth(app);
  const quota = app.config.syncQuota;
  const gate = createKeyedLimiter({ concurrency: 1, queue: 3 });

  app.get(
    '/api/sync',
    {
      preParsing: authenticate,
      schema: {
        querystring: {
          type: 'object',
          properties: { since: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER, default: 0 } },
        },
        response: { 200: syncResponse },
      },
    },
    async (request) => {
      const userId = request.user.id;
      const expected = request.headers['x-wordroom-user'];
      if(expected && String(userId)!==expected) throw new ApiError(401,'unauthorized','Профиль изменён. Войди снова.');
      const since = request.query.since ?? 0;
      return gate.run(userId, () => pull(userId, since));
    },
  );

  async function pull(userId, since) {
    const client = await app.pg.connect();
    try {
      // One snapshot for the page and the cursor, so nothing committed in between is skipped.
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const page = await changesSince(client, userId, since);
      const rev = page.more ? page.boundary : await maxRev(client, userId);
      await client.query('COMMIT');
      return { rev, more: page.more, items: page.items.map(toItem), reviews: page.reviews.map(toReview) };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  app.post(
    '/api/sync',
    {
      preParsing: authenticate,
      bodyLimit: 8 * 1024 * 1024,
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          properties: {
            since: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER, default: 0 },
            items: { type: 'array', maxItems: MAX_ITEMS, items: itemSchema, default: [] },
            reviews: { type: 'array', maxItems: MAX_REVIEWS, items: reviewSchema, default: [] },
          },
        },
        response: { 200: syncResponse },
      },
    },
    async (request) => {
      const userId = request.user.id;
      const expected = request.headers['x-wordroom-user'];
      if(expected && String(userId)!==expected) throw new ApiError(401,'unauthorized','Профиль изменён. Войди снова.');
      const { since = 0, items = [], reviews = [] } = request.body ?? {};
      const latest = Date.now() + MAX_FUTURE_MS;

      // Validate times and value sizes; collapse duplicate keys (newest updatedAt wins; later entry wins a tie).
      const byKey = new Map();
      for (const item of items) {
        if (item.updatedAt > latest) throw clockSkew();
        const deleted = item.deleted === true;
        const value = deleted ? null : (item.value ?? null);
        const size = deleted ? 0 : Buffer.byteLength(JSON.stringify(value), 'utf8');
        if (size > maxBytes(item.key)) {
          throw new ApiError(413, 'value_too_large', `Слишком большое значение для ключа «${item.key}»: больше ${maxBytes(item.key) / 1024} КБ.`);
        }
        const prev = byKey.get(item.key);
        if (!prev || item.updatedAt >= prev.updated_at) {
          byKey.set(item.key, { key: item.key, value, updated_at: item.updatedAt, deleted, size });
        }
      }
      const sentReviews = new Map();
      for (const rv of reviews) {
        if (rv.t > latest) throw clockSkew();
        const ms = rv.ms == null ? null : Math.min(MAX_MS, Math.round(rv.ms));
        sentReviews.set(reviewId(rv.k, rv.t), { k: rv.k, r: rv.r, t: rv.t, mode: rv.mode ?? null, ms });
      }
      const rows = [...byKey.values()];

      return gate.run(userId, () => withTransaction(app.pg, async (db) => {
        // Serialize syncs of the same account so revs of one user commit in order.
        await db.query("SELECT pg_advisory_xact_lock(hashtextextended('wordroom-sync:' || $1::text, 0))", [userId]);

        // What the server holds for the sent keys before this write (sizes for the quota, revs for losers).
        const existing = new Map();
        if (rows.length) {
          const res = await db.query('SELECT key, rev, size FROM kv WHERE user_id = $1 AND key = ANY($2::text[])', [
            userId,
            rows.map((r) => r.key),
          ]);
          for (const r of res.rows) existing.set(r.key, r);
        }

        const lesson=byKey.get('theory');
        let merged=null;
        if(lesson && !lesson.deleted && existing.has('theory')){
          const {rows:[old]}=await db.query("SELECT updated_at,value FROM kv WHERE user_id=$1 AND key='theory' AND NOT deleted",[userId]);
          if(old && existing.get('theory').rev>since){
            const parts=Number(old.updated_at)>lesson.updated_at?[lesson.value,old.value]:[old.value,lesson.value];
            lesson.value=mergeLessons(...parts);
            lesson.updated_at=Math.max(Number(old.updated_at)+1,lesson.updated_at);
            lesson.size=Buffer.byteLength(JSON.stringify(lesson.value));
            if(lesson.size>MAX_THEORY_BYTES)throw new ApiError(413,'value_too_large','История уроков превышает лимит синхронизации.');
            merged=lesson;
          }
        }
        const page = await changesSince(db, userId, since);

        let won = new Set();
        if (rows.length) {
          const res = await db.query(
            `INSERT INTO kv AS kv (user_id, key, value, updated_at, deleted, size, rev)
             SELECT $1, x.key, x.value, x.updated_at, x.deleted, x.size, nextval('kv_rev_seq')
               FROM jsonb_to_recordset($2::jsonb)
                    AS x(key text, value jsonb, updated_at bigint, deleted boolean, size integer)
             ON CONFLICT (user_id, key) DO UPDATE
               SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at,
                   deleted = EXCLUDED.deleted, size = EXCLUDED.size, rev = EXCLUDED.rev
               WHERE kv.updated_at < EXCLUDED.updated_at
             RETURNING key`,
            [userId, JSON.stringify(rows)],
          );
          won = new Set(res.rows.map((r) => r.key));
        }

        // Quotas: checked only when this write added keys or bytes, so an account over a quota can still shrink.
        let newKeys = 0;
        let addedBytes = 0;
        for (const key of won) {
          const old = existing.get(key);
          if (!old) newKeys++;
          addedBytes += byKey.get(key).size - (old?.size ?? 0);
        }
        if (newKeys > 0 || addedBytes > 0) {
          const { rows: [usage] } = await db.query(
            'SELECT count(*)::int AS n, COALESCE(sum(size), 0)::bigint AS bytes FROM kv WHERE user_id = $1',
            [userId],
          );
          if ((newKeys > 0 && usage.n > quota.keys) || (addedBytes > 0 && usage.bytes > quota.bytes)) throw quotaExceeded();
        }

        let acceptedReviews = 0;
        if (sentReviews.size) {
          const res = await db.query(
            `INSERT INTO reviews (user_id, k, r, t, mode, ms)
             SELECT $1, x.k, x.r, x.t, x.mode, x.ms
               FROM jsonb_to_recordset($2::jsonb) AS x(k text, r smallint, t bigint, mode text, ms integer)
             ON CONFLICT (user_id, k, t) DO NOTHING`,
            [userId, JSON.stringify([...sentReviews.values()])],
          );
          acceptedReviews = res.rowCount;
        }
        if (acceptedReviews > 0) {
          // Bounded count: reads at most quota.reviews + 1 index entries.
          const { rows: [{ over }] } = await db.query(
            'SELECT count(*) > $2 AS over FROM (SELECT 1 FROM reviews WHERE user_id = $1 LIMIT $2 + 1) r',
            [userId, quota.reviews],
          );
          if (over) throw quotaExceeded();
        }

        // Keys the client sent but lost carry the server's value back, so the device converges. Losers changed
        // after `since` are already in `page` (or in a later page); older ones are read here, within what is
        // left of the page's byte budget. Those that do not fit get a fresh rev (`overflow`): they then come
        // with the next pages like any other change, instead of being dropped.
        const inPage = new Set(page.items.map((r) => r.key));
        const staleLosers = [];
        const overflow = [];
        let budget = PAGE_BYTES;
        for (const r of page.items) budget -= r.size + ROW_OVERHEAD;
        for (const r of rows) {
          const old = existing.get(r.key);
          if (won.has(r.key) || !old || old.rev > since || inPage.has(r.key)) continue;
          const cost = old.size + ROW_OVERHEAD;
          if (cost > budget) {
            overflow.push(r.key);
            continue;
          }
          budget -= cost;
          staleLosers.push(r.key);
        }
        let staleRows = [];
        if (staleLosers.length) {
          ({ rows: staleRows } = await db.query(
            'SELECT key, value, updated_at, deleted FROM kv WHERE user_id = $1 AND key = ANY($2::text[])',
            [userId, staleLosers],
          ));
        }

        // Rows the client just overwrote are stale in `page`: leave them out (the client has the newer value).
        const outItems = page.items.filter((r) => !won.has(r.key)).concat(staleRows).map(toItem);
        if(merged && won.has('theory'))outItems.push(toItem(merged));
        const outReviews = page.reviews.filter((r) => !sentReviews.has(reviewId(r.k, r.t))).map(toReview);
        // The cursor is taken before the overflow rows get their new revs, so they all lie after it.
        const rev = page.more ? page.boundary : await maxRev(db, userId);
        if (overflow.length) {
          await db.query(`UPDATE kv SET rev = nextval('kv_rev_seq') WHERE user_id = $1 AND key = ANY($2::text[])`, [
            userId,
            overflow,
          ]);
        }
        return {
          rev,
          more: page.more || overflow.length > 0,
          items: outItems,
          reviews: outReviews,
          accepted: { items: won.size, reviews: acceptedReviews },
        };
      }));
    },
  );
}
