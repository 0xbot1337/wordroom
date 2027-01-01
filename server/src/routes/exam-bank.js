// Exam tasks: the editor's decisions over the published files, the queue of moderation, statistics of answers and the
// voluntary real results. Everything that changes a task needs the owner's gate on the server.
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { requireAuth } from '../auth/session.js';
import { withTransaction } from '../db.js';
import { ApiError, errors } from '../errors.js';
import { checkPatch } from '../exam-edits.js';
import { ownerGate } from './admin.js';

const QUEUE = new URL('../data/exam-queue.json', import.meta.url);
const EXAM = '^[a-z0-9-]{1,20}$', GROUP = '^[a-z0-9-]{1,40}$', ITEM = '^[A-Za-z0-9._:-]{1,80}$';
/** Results are shown only as one number over so many people. */
export const MIN_RESULTS = 10;
const MIN_ANSWERS = 8;
let queue = null;
const hidden = () => (queue ??= existsSync(QUEUE) ? JSON.parse(readFileSync(QUEUE, 'utf8')) : []);
const LATEST = `SELECT DISTINCT ON (grp,item) id,grp,item,action,patch,base,version,reason,created_at FROM exam_edits WHERE exam=$1 AND undone_at IS NULL AND action<>'recheck' ORDER BY grp,item,id DESC`;

export default async function examBank(app) {
  const db = app.pg, auth = requireAuth(app), { gate } = ownerGate(app);
  const examParams = { params: { type: 'object', properties: { exam: { type: 'string', pattern: EXAM } } } };

  // Public: what the site lays over the files. No author, no reason.
  app.get('/api/exams/:exam/edits', { schema: examParams }, async (req, reply) => {
    const { rows } = await db.query(LATEST, [req.params.exam]);
    const items = rows.filter((r) => r.action !== 'restore').map((r) => ({ g: r.grp, i: r.item, a: r.action, v: r.version, ...(r.patch ? { p: r.patch, b: r.base } : {}) }));
    const tag = `"${createHash('sha256').update(JSON.stringify(items)).digest('hex').slice(0, 20)}"`;
    reply.header('cache-control', 'no-cache').header('etag', tag);
    if (req.headers['if-none-match'] === tag) return reply.code(304).send();
    return { items };
  });

  const key = { exam: { type: 'string', pattern: EXAM }, group: { type: 'string', pattern: GROUP }, item: { type: 'string', pattern: ITEM } };
  app.post('/api/admin/exam-bank/edits', { ...gate, bodyLimit: 32_768, schema: { body: { type: 'object', required: ['exam', 'group', 'item', 'action', 'expect'], additionalProperties: false, properties: {
    ...key, action: { enum: ['edit', 'exclude', 'restore', 'approve', 'recheck'] }, patch: { type: ['object', 'null'] }, source: { type: ['object', 'null'] },
    version: { type: 'string', maxLength: 40 }, reason: { type: 'string', maxLength: 600 }, expect: { type: ['string', 'null'], maxLength: 20 },
  } } } }, async (req) => {
    const b = req.body, reason = (b.reason ?? '').trim();
    let patch = null, base = null;
    if (b.action === 'edit') {
      const wrong = checkPatch(b.patch, b.source ?? {});
      if (wrong) throw errors.invalid(wrong);
      patch = b.patch; base = Object.fromEntries(Object.keys(patch).map((k) => [k, b.source?.[k] ?? null]));
    }
    if (['edit', 'exclude'].includes(b.action) && reason.length < 3) throw errors.invalid('Напиши причину: она останется в истории.');
    return withTransaction(db, async (c) => {
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`exam-edit:${b.exam}:${b.group}:${b.item}`]);
      // `expect`: the last decision the editor saw. Two open panels must not overwrite each other silently.
      const { rows: [last] } = await c.query('SELECT id FROM exam_edits WHERE exam=$1 AND grp=$2 AND item=$3 ORDER BY id DESC LIMIT 1', [b.exam, b.group, b.item]);
      if (String(last?.id ?? '') !== String(b.expect ?? '')) throw new ApiError(409, 'conflict', 'Задание уже изменили в другом окне. Обнови страницу.');
      const { rows: [row] } = await c.query(`INSERT INTO exam_edits(exam,grp,item,action,patch,base,version,reason,author_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, [b.exam, b.group, b.item, b.action, patch && JSON.stringify(patch), base && JSON.stringify(base), b.version ?? '', reason, req.user.id]);
      if (b.action !== 'recheck') await c.query(`UPDATE material_reports SET decision='fixed',reviewed_at=now() WHERE exam=$1 AND grp=$2 AND item=$3 AND decision IS NULL`, [b.exam, b.group, b.item]);
      return { ok: true, id: String(row.id) };
    });
  });
  // Rollback: the decision before this one comes back into force.
  app.post('/api/admin/exam-bank/undo', { ...gate, schema: { body: { type: 'object', required: ['id'], additionalProperties: false, properties: { id: { type: 'string', pattern: '^[0-9]{1,18}$' } } } } }, async (req) => {
    const r = await db.query('UPDATE exam_edits SET undone_at=now() WHERE id=$1 AND undone_at IS NULL', [req.body.id]);
    if (!r.rowCount) throw new ApiError(409, 'conflict', 'Это решение уже отменено.');
    return { ok: true };
  });
  app.get('/api/admin/exam-bank/:exam', { ...gate, schema: examParams }, async (req) => {
    const { exam } = req.params;
    const [edits, reports] = await Promise.all([
      db.query(`SELECT id,grp,item,action,patch,base,version,reason,created_at,undone_at FROM exam_edits WHERE exam=$1 ORDER BY id DESC LIMIT 2000`, [exam]),
      db.query(`SELECT id,grp,item,category,message,version,created_at FROM material_reports WHERE exam=$1 AND decision IS NULL ORDER BY id DESC LIMIT 1000`, [exam]),
    ]);
    return { queue: hidden().filter((x) => x.exam === exam), edits: edits.rows, reports: reports.rows };
  });
  // First answers only: a repeated task says nothing about its difficulty.
  app.get('/api/admin/exam-bank/:exam/stats', { ...gate, schema: examParams, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const { rows } = await db.query(`WITH a AS (
        SELECT DISTINCT ON (k.user_id, r->>1, r->>2) r->>1 grp, r->>2 item, r->>3 ok, r->>8 chosen, r->>12 version
        FROM kv k CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(k.value->'rows')='array' THEN k.value->'rows' ELSE '[]'::jsonb END) r
        WHERE k.key LIKE $1 AND NOT k.deleted AND jsonb_typeof(r)='array' AND jsonb_typeof(r->0)='number' AND r->>3 IN ('0','1')
        ORDER BY k.user_id, r->>1, r->>2, (r->>0)::numeric)
      SELECT grp,item,version,count(*)::int n,count(*) FILTER (WHERE ok='1')::int right_n,
        jsonb_object_agg(chosen,c) FILTER (WHERE chosen ~ '^[0-9]$') chosen
      FROM (SELECT *,count(*) OVER (PARTITION BY grp,item,version,chosen) c FROM a) x
      GROUP BY grp,item,version HAVING count(*)>=$2 ORDER BY n DESC LIMIT 5000`, [`prep:${req.params.exam}:log:%`, MIN_ANSWERS]);
    return { min: MIN_ANSWERS, items: rows };
  });
  app.get('/api/admin/exam-bank/:exam/calibration', { ...gate, schema: examParams }, async (req) => {
    const { rows: [r] } = await db.query(`SELECT count(*)::int n,avg((score BETWEEN lo AND hi)::int)::float inside,avg(score-mid)::float bias,avg(abs(score-mid))::float error FROM exam_results WHERE exam=$1`, [req.params.exam]);
    return r.n >= MIN_RESULTS ? r : { n: r.n, min: MIN_RESULTS };
  });

  const num = { type: 'integer', minimum: 0, maximum: 100 };
  app.put('/api/exams/:exam/real', { preParsing: auth, config: { rateLimit: { max: 10, timeWindow: '1 hour' } }, schema: { ...examParams, body: { type: 'object', required: ['score', 'lo', 'mid', 'hi', 'variants', 'year', 'consent'], additionalProperties: false, properties: { score: num, lo: num, mid: num, hi: num, variants: num, year: { type: 'integer', minimum: 2020, maximum: 2100 }, consent: { const: true } } } } }, async (req) => {
    const b = req.body;
    await db.query(`INSERT INTO exam_results(user_id,exam,score,lo,mid,hi,variants,year) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      ON CONFLICT (user_id,exam) DO UPDATE SET score=$3,lo=$4,mid=$5,hi=$6,variants=$7,year=$8,consent_at=now()`, [req.user.id, req.params.exam, b.score, b.lo, b.mid, b.hi, b.variants, b.year]);
    return { ok: true };
  });
  app.delete('/api/exams/:exam/real', { preParsing: auth, schema: examParams }, async (req) => {
    await db.query('DELETE FROM exam_results WHERE user_id=$1 AND exam=$2', [req.user.id, req.params.exam]);
    return { ok: true };
  });
}
