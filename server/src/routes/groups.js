// Groups of teachers (/api/groups). Joining is the student's own choice, by a code, and leaving is one press.
// The teacher sees only the name, the days, minutes by skill and share of right answers of the last seven days and the
// ticks of the group's tasks. Never the mail, the words, the notes, the texts or anything from before (privacy.html).
import { randomInt } from 'node:crypto';
import { requireAuth } from '../auth/session.js';
import { errors } from '../errors.js';
import { object } from './students.js';

const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MAX_GROUPS = 10, MAX_MEMBERS = 60, MAX_JOINED = 10, MAX_TASKS = 50;
const SKILLS = ['vocab', 'grammar', 'reading', 'listening', 'speaking', 'writing', 'exam'];
const newCode = () => Array.from({ length: 8 }, () => ABC[randomInt(ABC.length)]).join('');
const DAY = 86_400_000;

/** Minutes by skill and the days of the last week from kv `theory`.days; values come from the client. */
export function weekOf(theory, now = Date.now()) {
  const from = new Date(now - 6 * DAY).toISOString().slice(0, 10), to = new Date(now + DAY).toISOString().slice(0, 10);
  const minutes = Object.fromEntries(SKILLS.map((s) => [s, 0])), days = [];
  for (const [day, row] of Object.entries(object(object(theory).days))) {
    if (!/^\d{4}-\d\d-\d\d$/.test(day) || day < from || day > to) continue;
    days.push(day);
    for (const s of SKILLS) { const ms = Array.isArray(object(row)[s]) ? Number(row[s][1]) : 0; if (ms > 0) minutes[s] += Math.min(ms, DAY) / 60_000; }
  }
  return { days, minutes: Object.fromEntries(Object.entries(minutes).map(([k, v]) => [k, Math.round(v)])) };
}

/** @param {import('fastify').FastifyInstance} app */
export default async function groupRoutes(app) {
  const db = app.pg;
  const auth = { preParsing: requireAuth(app) };
  const limit = (max) => ({ rateLimit: { max, timeWindow: '1 minute' } });
  const id = { type: 'string', pattern: '^\\d{1,15}$' };
  const params = { type: 'object', properties: { id, part: id } };
  const body = (properties, required) => ({ type: 'object', additionalProperties: false, required, properties });

  const own = async (request) => {
    const { rows: [group] } = await db.query('SELECT id, name, code FROM groups WHERE id = $1 AND owner_id = $2', [request.params.id, request.user.id]);
    if (!group) throw errors.notFound('Такой группы нет.');
    return group;
  };

  app.get('/api/groups', auth, async (request) => {
    const me = request.user.id;
    const [mine, joined, tasks] = await Promise.all([
      db.query('SELECT g.id, g.name, g.code, (SELECT count(*)::int FROM group_members m WHERE m.group_id = g.id) AS members FROM groups g WHERE owner_id = $1 ORDER BY g.id', [me]),
      db.query('SELECT g.id, g.name, u.name AS teacher FROM group_members m JOIN groups g ON g.id = m.group_id JOIN users u ON u.id = g.owner_id WHERE m.user_id = $1 ORDER BY m.joined_at', [me]),
      db.query(`SELECT t.id, t.group_id, t.title, t.path, t.due_on::text AS due, d.done_at IS NOT NULL AS done
        FROM group_members m JOIN group_tasks t ON t.group_id = m.group_id LEFT JOIN group_done d ON d.task_id = t.id AND d.user_id = m.user_id
        WHERE m.user_id = $1 AND (d.done_at IS NULL OR d.done_at > now() - interval '7 days') ORDER BY t.due_on NULLS LAST, t.id DESC LIMIT 200`, [me]),
    ]);
    return { own: mine.rows, joined: joined.rows.map((g) => ({ ...g, tasks: tasks.rows.filter((t) => t.group_id === g.id).map(({ group_id: _, ...t }) => t) })) };
  });

  app.post('/api/groups', { ...auth, config: limit(10), schema: { body: body({ name: { type: 'string', minLength: 1, maxLength: 80 } }, ['name']) } }, async (request) => {
    const name = request.body.name.trim();
    if (!name) throw errors.invalid('Назови группу.');
    for (let i = 0; i < 5; i += 1) {
      const { rows: [row] } = await db.query(`INSERT INTO groups(owner_id, name, code) SELECT $1, $2, $3 WHERE (SELECT count(*) FROM groups WHERE owner_id = $1) < ${MAX_GROUPS} ON CONFLICT (code) DO NOTHING RETURNING id, name, code`, [request.user.id, name, newCode()]);
      if (row) return row;
    }
    throw errors.invalid(`Можно вести не больше ${MAX_GROUPS} групп.`);
  });

  // What a code opens, shown before joining: whose group it is.
  const byCode = async (code) => {
    const { rows: [g] } = await db.query('SELECT g.id, g.name, g.owner_id, u.name AS teacher FROM groups g JOIN users u ON u.id = g.owner_id WHERE g.code = $1', [code.trim().toUpperCase()]);
    if (!g) throw errors.notFound('Группы с таким кодом нет. Проверь код у преподавателя.');
    return g;
  };
  const codeBody = body({ code: { type: 'string', minLength: 4, maxLength: 20 } }, ['code']);
  app.post('/api/groups/look', { ...auth, config: limit(10), schema: { body: codeBody } }, async (request) => { const { name, teacher } = await byCode(request.body.code); return { name, teacher }; });
  app.post('/api/groups/join', { ...auth, config: limit(10), schema: { body: codeBody } }, async (request) => {
    const g = await byCode(request.body.code), me = request.user.id;
    if (String(g.owner_id) === String(me)) throw errors.invalid('Это твоя собственная группа.');
    const { rowCount } = await db.query(`INSERT INTO group_members(group_id, user_id) SELECT $1, $2
      WHERE (SELECT count(*) FROM group_members WHERE group_id = $1) < ${MAX_MEMBERS} AND (SELECT count(*) FROM group_members WHERE user_id = $2) < ${MAX_JOINED} ON CONFLICT DO NOTHING`, [g.id, me]);
    if (!rowCount) {
      const { rowCount: already } = await db.query('SELECT 1 FROM group_members WHERE group_id = $1 AND user_id = $2', [g.id, me]);
      if (!already) throw errors.invalid('В группе нет мест или ты уже состоишь в десяти группах.');
    }
    return { ok: true, name: g.name };
  });
  app.post('/api/groups/:id/leave', { ...auth, config: limit(20), schema: { params } }, async (request) => {
    await db.query('DELETE FROM group_done d USING group_tasks t WHERE d.task_id = t.id AND t.group_id = $1 AND d.user_id = $2', [request.params.id, request.user.id]);
    await db.query('DELETE FROM group_members WHERE group_id = $1 AND user_id = $2', [request.params.id, request.user.id]);
    return { ok: true };
  });
  app.post('/api/groups/:id/tasks/:part/done', { ...auth, config: limit(60), schema: { params, body: body({ done: { type: 'boolean' } }, ['done']) } }, async (request) => {
    const { id: group, part } = request.params, me = request.user.id;
    const { rowCount } = await db.query('SELECT 1 FROM group_tasks t JOIN group_members m ON m.group_id = t.group_id WHERE t.id = $1 AND t.group_id = $2 AND m.user_id = $3', [part, group, me]);
    if (!rowCount) throw errors.notFound('Преподаватель уже убрал это задание.');
    await db.query(request.body.done ? 'INSERT INTO group_done(task_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING' : 'DELETE FROM group_done WHERE task_id = $1 AND user_id = $2', [part, me]);
    return { ok: true };
  });

  // ------------------------------------------------------------ the teacher
  app.get('/api/groups/:id', { ...auth, config: limit(60), schema: { params } }, async (request) => {
    const group = await own(request), since = Date.now() - 7 * DAY;
    const [members, tasks, done] = await Promise.all([
      db.query(`SELECT u.id, u.name, m.joined_at, k.value->'days' AS days, r.n, r.ok, r.ms, r.dates
        FROM group_members m JOIN users u ON u.id = m.user_id
        LEFT JOIN kv k ON k.user_id = u.id AND k.key = 'theory' AND NOT k.deleted
        LEFT JOIN LATERAL (SELECT count(*)::int AS n, count(*) FILTER (WHERE r > 1)::int AS ok, coalesce(sum(least(greatest(coalesce(ms, 0), 0), 120000)), 0)::float8 AS ms,
            coalesce(array_agg(DISTINCT to_char(to_timestamp(t / 1000.0) AT TIME ZONE 'UTC', 'YYYY-MM-DD')), '{}') AS dates
          FROM reviews WHERE user_id = u.id AND t >= greatest($2::bigint, (extract(epoch FROM m.joined_at) * 1000)::bigint)) r ON true
        WHERE m.group_id = $1 ORDER BY lower(u.name), u.id`, [group.id, since]),
      db.query('SELECT id, title, path, due_on::text AS due FROM group_tasks WHERE group_id = $1 ORDER BY id DESC', [group.id]),
      db.query('SELECT d.task_id, d.user_id FROM group_done d JOIN group_tasks t ON t.id = d.task_id WHERE t.group_id = $1', [group.id]),
    ]);
    return {
      ...group,
      members: members.rows.map((m) => {
        // Nothing from before the day of joining.
        const from = new Date(m.joined_at).toISOString().slice(0, 10);
        const week = weekOf({ days: Object.fromEntries(Object.entries(object(m.days)).filter(([d]) => d >= from)) });
        return { id: m.id, name: m.name, joined: m.joined_at, days: new Set([...week.days, ...m.dates]).size, minutes: { ...week.minutes, vocab: week.minutes.vocab + Math.round(m.ms / 60_000) }, reviews: m.n, right: m.n ? Math.round((m.ok / m.n) * 100) : null, done: done.rows.filter((d) => d.user_id === m.id).map((d) => d.task_id) };
      }),
      tasks: tasks.rows,
    };
  });
  app.delete('/api/groups/:id', { ...auth, config: limit(20), schema: { params } }, async (request) => { const g = await own(request); await db.query('DELETE FROM groups WHERE id = $1', [g.id]); return { ok: true }; });
  app.delete('/api/groups/:id/members/:part', { ...auth, config: limit(30), schema: { params } }, async (request) => {
    const g = await own(request);
    await db.query('DELETE FROM group_done d USING group_tasks t WHERE d.task_id = t.id AND t.group_id = $1 AND d.user_id = $2', [g.id, request.params.part]);
    await db.query('DELETE FROM group_members WHERE group_id = $1 AND user_id = $2', [g.id, request.params.part]);
    return { ok: true };
  });
  app.post('/api/groups/:id/tasks', { ...auth, config: limit(30), schema: { params, body: body({ title: { type: 'string', minLength: 1, maxLength: 200 }, path: { type: 'string', maxLength: 160, pattern: '^(/[\\w./?=&:-]*)?$', default: '' }, due: { type: ['string', 'null'], format: 'date', default: null } }, ['title']) } }, async (request) => {
    const g = await own(request), { title, path = '', due = null } = request.body;
    if (!title.trim() || path.startsWith('//')) throw errors.invalid('Напиши, что нужно сделать.');
    const { rows: [row] } = await db.query(`INSERT INTO group_tasks(group_id, title, path, due_on) SELECT $1, $2, $3, $4 WHERE (SELECT count(*) FROM group_tasks WHERE group_id = $1) < ${MAX_TASKS} RETURNING id`, [g.id, title.trim(), path, due]);
    if (!row) throw errors.invalid(`В группе уже ${MAX_TASKS} заданий. Убери старые.`);
    return { ok: true, id: row.id };
  });
  app.delete('/api/groups/:id/tasks/:part', { ...auth, config: limit(30), schema: { params } }, async (request) => { const g = await own(request); await db.query('DELETE FROM group_tasks WHERE id = $1 AND group_id = $2', [request.params.part, g.id]); return { ok: true }; });
}
