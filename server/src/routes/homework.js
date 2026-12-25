// Homework: the tutor sets it (/api/admin/students/:id/homework), the student sees it on «Сегодня» (/api/homework).
// Work on the site is found in the student's synced results (kv `theory`), so nobody has to tick it off;
// only a task in the tutor's own words is marked by the student.
import { requireAuth } from '../auth/session.js';
import { errors } from '../errors.js';
import { ownerGate } from './admin.js';
import { examTime, isScore, numbers, object, time } from './students.js';

const MAX_OPEN = 50;
const KEEP_DAYS = 7; // done work stays on the student's page for a week
const CLOCK_SLACK = 5 * 60_000; // the student's clock may be behind the server's
const REFS = {
  grammar: /^[\w.-]{1,100}$/,
  speaking: /^[\w.-]{1,100}$/,
  topic: /^[\w.-]{1,50}\/[\w.-]{1,100}$/,
  test: /^[\w.-]{1,50}\/[\w.-]{1,100}$/,
  task: /^$/,
};
const COLUMNS = 'id, kind, ref, title, note, need, due_on::text AS due, created_at, done_at';

/** Results that belong to one piece of homework: [{ ok, total, at }], only those made after it was set. */
export function resultsOf(work, theory) {
  const t = object(theory);
  const since = new Date(work.created_at).getTime() - CLOCK_SLACK;
  const [exam, part] = work.ref.split('/');
  const own = (map, key) => (Object.hasOwn(object(map), key) ? object(map)[key] : undefined);
  const list = {
    grammar: () => Object.values(object(object(own(t.grammar, work.ref)).practice)).map(object).filter(isScore)
      .map((s) => ({ ok: s.ok, total: s.total, at: time(s.at) })),
    speaking: () => [{ ok: 0, total: 0, at: time(object(own(t.speaking, work.ref)).done) }],
    topic: () => Object.values(object(own(object(own(t.exams, exam)).sets, part))).filter((v) => numbers(v, 0, 4))
      .map((v) => ({ ok: v[1], total: v[2], at: examTime(v[3]) })),
    test: () => {
      const { log } = object(own(object(own(t.exams, exam)).tests, part));
      return (Array.isArray(log) ? log : []).filter((v) => numbers(v, 0, 3)).map((v) => ({ ok: v[1], total: v[2], at: examTime(v[0]) }));
    },
  }[work.kind]?.() ?? [];
  return list.filter((r) => r.at && r.at >= since).sort((a, b) => a.at - b.at);
}

/** @param {import('fastify').FastifyInstance} app */
export default async function homeworkRoutes(app) {
  const db = app.pg;
  const { gate } = ownerGate(app);
  const auth = requireAuth(app);
  const limit = { rateLimit: { max: 60, timeWindow: '1 minute' } };
  const id = { type: 'string', pattern: '^\\d{1,15}$' };
  const base = '/api/admin/students/:id/homework';

  /** Homework of a user with its progress. Work found done is stored, results in kv may be replaced later. */
  async function load(userId, where = 'true') {
    const [{ rows }, { rows: [state] }] = await Promise.all([
      db.query(`SELECT ${COLUMNS} FROM homework WHERE user_id = $1 AND ${where} ORDER BY done_at IS NOT NULL, due_on NULLS LAST, id DESC LIMIT 200`, [userId]),
      db.query("SELECT value FROM kv WHERE user_id = $1 AND key = 'theory' AND NOT deleted", [userId]),
    ]);
    const items = [];
    for (const work of rows) {
      const found = resultsOf(work, state?.value);
      // A test may be taken twice: the best attempt counts. Exercises and sets add up.
      const counted = work.kind === 'test' && found.length ? [found.reduce((a, b) => (b.ok > a.ok ? b : a))] : found;
      if (!work.done_at && work.kind !== 'task' && found.length >= work.need) {
        work.done_at = new Date(Math.min(found[work.need - 1].at, Date.now()));
        await db.query('UPDATE homework SET done_at = $2 WHERE id = $1 AND done_at IS NULL', [work.id, work.done_at]);
      }
      const sum = (k) => counted.reduce((n, r) => n + Math.max(0, Math.min(r[k], 1e6)), 0);
      items.push({ ...work, count: Math.min(found.length, 999), ok: sum('ok'), total: sum('total') });
    }
    return items;
  }

  // ------------------------------------------------------------ the tutor
  const student = async (request) => {
    const { rowCount } = await db.query('SELECT 1 FROM users WHERE id = $1 AND id <> $2', [request.params.id, request.user.id]);
    if (!rowCount) throw errors.notFound('Ученик не найден. Возможно, аккаунт удалён.');
    return request.params.id;
  };
  const one = { type: 'object', properties: { id, work: id } };

  app.get(base, { ...gate, schema: { params: one } }, async (request) => ({ items: await load(await student(request)) }));

  app.post(
    base,
    {
      ...gate,
      config: limit,
      schema: {
        params: one,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['kind', 'title'],
          properties: {
            kind: { type: 'string', enum: Object.keys(REFS) },
            ref: { type: 'string', maxLength: 160, default: '' },
            title: { type: 'string', minLength: 1, maxLength: 200 },
            note: { type: 'string', maxLength: 1000, default: '' },
            need: { type: 'integer', minimum: 1, maximum: 100, default: 1 },
            due: { type: ['string', 'null'], format: 'date', default: null },
          },
        },
      },
    },
    async (request) => {
      const userId = await student(request);
      const { kind, ref = '', title, note = '', need = 1, due = null } = request.body;
      if (!REFS[kind].test(ref)) throw errors.invalid('Выбери материал для задания.');
      if (!title.trim()) throw errors.invalid('Напиши, что нужно сделать.');
      if (due && due < new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)) throw errors.invalid('Срок уже прошёл. Выбери другую дату.');
      const { rows: [row] } = await db.query(
        `INSERT INTO homework(user_id, kind, ref, title, note, need, due_on)
         SELECT $1, $2, $3, $4, $5, $6, $7 WHERE (SELECT count(*) FROM homework WHERE user_id = $1 AND done_at IS NULL) < ${MAX_OPEN}
         RETURNING id`,
        [userId, kind, ref, title.trim(), note.trim(), ['grammar', 'topic'].includes(kind) ? need : 1, due],
      );
      if (!row) throw errors.invalid(`У ученика уже ${MAX_OPEN} невыполненных заданий. Убери часть старых.`);
      return { ok: true, id: row.id };
    },
  );

  app.delete(`${base}/:work`, { ...gate, config: limit, schema: { params: one } }, async (request) => {
    const { rowCount } = await db.query('DELETE FROM homework WHERE id = $2 AND user_id = $1', [request.params.id, request.params.work]);
    if (!rowCount) throw errors.notFound('Этого задания в списке уже нет.');
    return { ok: true };
  });

  // ------------------------------------------------------------ the student
  app.get('/api/homework', { preParsing: auth }, async (request) => (
    { items: await load(request.user.id, `(done_at IS NULL OR done_at > now() - interval '${KEEP_DAYS} days')`) }
  ));

  app.post(
    '/api/homework/:work',
    {
      preParsing: auth,
      config: limit,
      schema: { params: one, body: { type: 'object', additionalProperties: false, required: ['done'], properties: { done: { type: 'boolean' } } } },
    },
    async (request) => {
      const { rowCount } = await db.query(
        "UPDATE homework SET done_at = CASE WHEN $3 THEN coalesce(done_at, now()) END WHERE id = $2 AND user_id = $1 AND kind = 'task'",
        [request.user.id, request.params.work, request.body.done],
      );
      if (!rowCount) throw errors.notFound('Преподаватель уже убрал это задание.');
      return { ok: true };
    },
  );
}
