// The tutor's view of the students (admin panel, «Ученики») and the words the tutor assigns to them.
//
// Everything under /api/admin/students needs the owner's account and the code from the mail (ownerGate).
// A student reads and answers only their own assignments: /api/teacher-words.
// Never selected here: a word's notes and lists, the `focus` key (notes of the focus panel) and the answers
// kept in theory.path. Those are private to the learner (web/public/privacy.html).
//
// Word keys are '<collection>:<id>' like the review log ('words:A1:you') and 'de:<id>' for the German course.
// The words table knows only the `words` collection; the client names the other ones from the site data.
import { createHash } from 'node:crypto';
import { requireAuth } from '../auth/session.js';
import { withTransaction } from '../db.js';
import { errors } from '../errors.js';
import { ownerGate } from './admin.js';

const DAY_MS = 86_400_000;
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const ACTIVITY_DAYS = 90;
const LESSON_PAUSE_DAYS = 14; // a word used in a lesson is not offered again for two weeks
const RECENT_DAYS = 30;
const STUDENTS_PAGE = 30;
const WORDS_PAGE = 40;
const MAX_FOUND = 15_000; // keys the client may name for one search: every phrasal verb, collocation and picture fits
const MAX_PENDING = 300; // assigned words waiting for the student's answer
const KEY = '^(words|phrasal|images|custom|colloc|de):.{1,200}$';
const ASSIGN_KEY = '^(words|phrasal|images|custom|colloc):.{1,200}$';

const isoDay = (day) => new Date(day * DAY_MS).toISOString().slice(0, 10);
/** The tutor's calendar. `tz` = new Date().getTimezoneOffset(), like /api/stats. */
function calendar(tz = 0) {
  const today = Math.floor((Date.now() - tz * 60_000) / DAY_MS);
  return {
    today: isoDay(today),
    /** First day of a window of n days that ends today. */
    since: (n) => isoDay(today - n + 1),
    sinceMs: (n) => (today - n + 1) * DAY_MS + tz * 60_000,
    // A student east of the tutor may already be in the next day.
    last: isoDay(today + 1),
    yesterday: isoDay(today - 1),
    list: (n) => Array.from({ length: n }, (_, i) => isoDay(today - n + 1 + i)),
  };
}

// ---------------------------------------------------------------- SQL pieces
// Synced values come from the client, so every cast below is guarded.
const SEEN = "CASE WHEN value->>'firstSeen' ~ '^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01]) THEN value->>'firstSeen' END";
const LEARNING = "('learning', 'review')";
// Added by the student and not started yet: such a word is new for the tutor from the day it was added.
const ADDED = `CASE WHEN coalesce(value->>'status', 'new') = 'new' AND (key LIKE 'p:custom:%' OR jsonb_typeof(value->'queued') = 'number')
  THEN to_char(to_timestamp(least(greatest(updated_at, 0), 4102444800000) / 1000.0) AT TIME ZONE 'UTC', 'YYYY-MM-DD') END`;

/** Studied items of student $1; $2 is the key pattern of the course ('p:%' or 'de:%'). */
const ITEMS = `
  SELECT CASE WHEN key LIKE 'p:%' THEN substr(key, 3) ELSE key END AS key, updated_at AS changed,
         coalesce(value->>'status', 'new') AS status, coalesce(${SEEN}, ${ADDED}) AS seen,
         coalesce(value->'hard' = 'true', false) AS hard,
         coalesce(value->'fav' = 'true' OR value->'saved' = 'true', false) AS fav,
         coalesce(jsonb_typeof(value->'queued') = 'number', false) AS queued,
         CASE WHEN jsonb_typeof(value->'card'->'lapses') = 'number'
              THEN least(greatest((value->'card'->>'lapses')::numeric, 0), 9999)::int ELSE 0 END AS lapses,
         CASE WHEN key LIKE 'p:custom:%' THEN left(value->>'en', 200) END AS own_en,
         CASE WHEN key LIKE 'p:custom:%' THEN left(value->>'ru', 300) END AS own_ru,
         CASE WHEN key LIKE 'p:custom:%' THEN left(value->>'pos', 20) END AS own_pos,
         CASE WHEN key LIKE 'p:custom:%' THEN left(value->>'example', 300) END AS own_ex
    FROM kv WHERE user_id = $1 AND key LIKE $2 AND NOT deleted`;

/** Wrong answers per word of student $1 since the moment ${from}. */
const fails = (from) => `SELECT k, count(*)::int AS n FROM reviews WHERE user_id = $1 AND t >= ${from} AND r = 1 GROUP BY k`;

// Ids of phrasal verbs, collocations and German words contain the spelling; pictures have only a hash.
const NAME = `coalesce(w.en, i.own_en, CASE
    WHEN i.key LIKE 'phrasal:pv-%' THEN replace(substr(i.key, 12), '-', ' ')
    WHEN i.key LIKE 'colloc:c:%' THEN replace(substr(i.key, 10), '-', ' ')
    WHEN i.key LIKE 'de:%' THEN split_part(i.key, ':', 2) END)`;
const COLUMNS = `i.key, i.status, i.seen, i.hard, i.fav, i.lapses, i.own_ex, i.fails, i.changed,
    ${NAME} AS en, coalesce(w.ru, i.own_ru) AS ru, coalesce(w.pos, i.own_pos) AS pos,
    CASE WHEN i.key LIKE 'words:%' THEN coalesce(w.level, split_part(i.key, ':', 2)) END AS level`;
const DICTIONARY = "LEFT JOIN words w ON i.key LIKE 'words:%' AND w.id = substr(i.key, 7)";

/** Adds pronunciation, an example, lesson marks and the assignment to the rows of the CTE `page` (column n = order). */
const withPage = (ctes) => `WITH ${ctes}
  SELECT p.*, w.ipa, coalesce(nullif(w.ex, ''), w.details->'examples'->0->>'en', p.own_ex) AS ex,
         l.used_on, l.times, t.state AS assigned
    FROM page p
    LEFT JOIN words w ON p.key LIKE 'words:%' AND w.id = substr(p.key, 7)
    LEFT JOIN LATERAL (SELECT max(used_on)::text AS used_on, count(*)::int AS times
                         FROM lesson_words WHERE user_id = $1 AND word_key = p.key) l ON true
    LEFT JOIN teacher_words t ON t.user_id = $1 AND t.word_key = p.key
   ORDER BY p.n`;

const toWord = (r) => ({
  key: r.key,
  en: r.en ?? null,
  ru: r.ru ?? null,
  level: LEVELS.includes(r.level) ? r.level : null,
  pos: r.pos ?? null,
  ipa: r.ipa ?? '',
  ex: r.ex ?? '',
  status: r.status ?? 'new',
  firstSeen: r.seen ?? null,
  waiting: (r.status ?? 'new') === 'new' && Boolean(r.seen), // added by the student, not started: firstSeen is the day it was added
  hard: r.hard === true,
  fav: r.fav === true,
  lapses: r.lapses ?? 0,
  fails: r.fails ?? 0,
  usedOn: r.used_on ?? null,
  times: r.times ?? 0,
  assigned: r.assigned ?? null,
});

// ---------------------------------------------------------------- filters (keys are checked by the schema)
const SOURCES = { all: 'true', own: "i.key LIKE 'custom:%'", dict: "i.key NOT LIKE 'custom:%'" };
const STATUSES = {
  // A row stays after «сбросить прогресс» or a removed star: nothing to show there.
  all: "(i.status <> 'new' OR i.hard OR i.fav OR i.queued OR i.key LIKE 'custom:%')",
  learning: `i.status IN ${LEARNING}`,
  known: "i.status = 'known'",
  hard: 'i.hard',
};
const SORTS = {
  new: 'x.seen DESC NULLS LAST, x.changed DESC, x.key',
  old: 'x.seen ASC NULLS LAST, x.changed, x.key',
  weak: 'x.lapses DESC, x.hard DESC, x.seen DESC NULLS LAST, x.key',
  az: 'lower(x.en) NULLS LAST, x.key',
};
const STUDENT_SORTS = {
  active: 's.active DESC NULLS LAST',
  name: "s.name = '', lower(s.name)",
  streak: 's.streak DESC',
  known: 's.known DESC',
  learning: 's.learning DESC',
  fresh: 's.fresh DESC',
  reviews: 's.reviews DESC',
};

// ---------------------------------------------------------------- results from kv `theory`
export const object = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const number = (v, max = 1e6) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : 0);
export const time = (v) => number(v, 8.64e15) || null; // the last moment a JS Date can hold
export const isScore = (v) => typeof v.ok === 'number' && typeof v.total === 'number';

// The format is described in web/src/views/exams/progress.js: short arrays, times in minutes since 2026.
const EXAM_EPOCH = Date.UTC(2026, 0, 1);
export const examTime = (v) => (number(v) ? EXAM_EPOCH + number(v, 1e8) * 60_000 : null);
const entries = (v, max = 500) => Object.entries(object(v)).slice(0, max);
export const numbers = (v, from, to) => Array.isArray(v) && v.slice(from, to).every((n) => typeof n === 'number' && Number.isFinite(n));

/** [{ id, topics: [{ id, sets, average, mistakes, at }], tests: [{ id, points, max, scaled, at }] }] */
function examResults(exams) {
  const newest = (x, y) => (y.at ?? 0) - (x.at ?? 0);
  return entries(exams, 20).map(([id, value]) => {
    const exam = object(value);
    const topics = new Map();
    const topic = (name) => {
      if (!topics.has(name)) topics.set(name, { id: name.slice(0, 100), sets: 0, average: null, mistakes: 0, wrong: [], at: null });
      return topics.get(name);
    };
    for (const [name, sets] of entries(exam.sets)) {
      const done = Object.values(object(sets)).filter((v) => numbers(v, 0, 4)); // [best %, ok, total, at]
      if (!done.length) continue;
      Object.assign(topic(name), {
        sets: done.length,
        average: Math.round(done.reduce((n, v) => n + number(v[0], 100), 0) / done.length),
        at: examTime(Math.max(...done.map((v) => v[3]))),
      });
    }
    for (const [name, marks] of entries(exam.wrong)) {
      const open = Object.values(object(marks)).filter((v) => typeof v === 'number' && v > 0);
      const ids = Object.entries(object(marks)).filter(([, v]) => typeof v === 'number' && v > 0).sort((x, y) => y[1] - x[1]);
      if (open.length) Object.assign(topic(name), { wrong: ids.slice(0, 20).map(([item]) => item.slice(0, 100)), mistakes: open.length, at: Math.max(topic(name).at ?? 0, examTime(Math.max(...open))) });
    }
    const tests = entries(exam.tests).map(([name, test]) => [name, object(test).best])
      .filter(([, v]) => numbers(v, 0, 2) && v[1] > 0) // [points, max, scaled or null, at]
      .map(([name, v]) => ({ id: name.slice(0, 100), points: number(v[0]), max: number(v[1]), scaled: typeof v[2] === 'number' ? number(v[2]) : null, at: examTime(v[3]) }));
    return { id: id.slice(0, 50), topics: [...topics.values()].sort(newest), tests: tests.sort(newest) };
  }).filter((e) => e.topics.length || e.tests.length);
}

/** The grammar route (web/src/views/grammar/route-model.js): steps[id] = [stage, due, right, total], stage -1 = skipped by the test. */
function routeResults(route) {
  const steps = entries(object(route).steps, 2000).filter(([, v]) => numbers(v, 0, 1) && v[0] >= 0)
    .map(([id, v]) => ({ id: id.slice(0, 100), stage: number(v[0], 100), ok: number(v[2]), total: number(v[3]) }));
  return { level: LEVELS.includes(object(route).level) ? route.level : null, steps };
}

/** What the tutor sees of `theory`: lessons read, exercise scores, the grammar route, speaking topics, exam results. */
export function lessonResults(theory) {
  const t = object(theory);
  const byTime = (a, b) => (b.at ?? 0) - (a.at ?? 0);
  const grammar = Object.entries(object(t.grammar)).slice(0, 300).map(([id, g]) => {
    const list = Object.values(object(object(g).practice)).map(object).filter(isScore);
    const read = time(object(g).read);
    return {
      id: id.slice(0, 100),
      read,
      exercises: list.length,
      ok: list.reduce((n, s) => n + number(s.ok), 0),
      total: list.reduce((n, s) => n + number(s.total), 0),
      at: Math.max(read ?? 0, ...list.map((s) => time(s.at) ?? 0)) || null,
    };
  }).filter((g) => g.read || g.exercises).sort(byTime);
  const speaking = Object.entries(object(t.speaking)).slice(0, 300)
    .map(([id, s]) => ({ id: id.slice(0, 100), at: time(object(s).done) })).filter((s) => s.at).sort(byTime);
  return { grammar, route: routeResults(t.route), speaking, exams: examResults(t.exams) };
}

// ---------------------------------------------------------------- schemas
const tzSchema = { type: 'integer', minimum: -840, maximum: 840, default: 0 };
const idSchema = { type: 'string', pattern: '^\\d{1,15}$' };
const query = (properties = {}) => ({ type: 'object', properties: { tz: tzSchema, ...properties } });
const body = (required, properties) => ({ type: 'object', additionalProperties: false, required, properties });
const params = (...names) => ({ type: 'object', properties: Object.fromEntries(names.map((n) => [n, idSchema])) });
const keyList = (max, pattern = KEY) => ({ type: 'array', maxItems: max, items: { type: 'string', maxLength: 210, pattern } });
const pageSchema = { type: 'integer', minimum: 0, maximum: 100_000, default: 0 };
const choice = (map, fallback) => ({ type: 'string', enum: Object.keys(map), default: fallback });

const line = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
/** One id per spelling, so assigning the same own word twice updates one row and creates one card. */
const ownKey = (en) => `custom:teacher-${createHash('sha256').update(en.toLowerCase()).digest('hex').slice(0, 20)}`;

/** @param {import('fastify').FastifyInstance} app */
export default async function studentRoutes(app) {
  const db = app.pg;
  const { gate } = ownerGate(app);
  const write = { ...gate, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } };
  const base = '/api/admin/students';

  /** The student of the route, or 404. The tutor's own account is not a student. */
  async function student(request) {
    const { rows: [row] } = await db.query(
      `SELECT u.id, u.name, u.email, u.telegram_username AS telegram, u.created_at, ${activity('u.id')} AS active
         FROM users u WHERE u.id = $1 AND u.id <> $2`,
      [request.params.id, request.user.id],
    );
    if (!row) throw errors.notFound('Ученик не найден. Возможно, аккаунт удалён.');
    return row;
  }

  // ------------------------------------------------------------ list
  app.get(
    base,
    {
      ...gate,
      schema: { querystring: query({ q: { type: 'string', maxLength: 120, default: '' }, sort: choice(STUDENT_SORTS, 'active'), page: pageSchema }) },
    },
    async (request) => {
      const { q, sort, page, tz } = request.query;
      const day = calendar(tz);
      await refreshStats(day);
      const { rows } = await db.query(
        `WITH s AS (
           SELECT u.id, u.name, u.email, u.telegram_username AS telegram, ${activity('u.id')} AS active,
                  coalesce(st.known, 0) AS known, coalesce(st.learning, 0) AS learning,
                  (SELECT coalesce(sum((e->>1)::int), 0)::int FROM jsonb_array_elements(st.seen) e
                    WHERE e->>0 BETWEEN $3 AND $4) AS fresh,
                  (SELECT count(*)::int FROM reviews r WHERE r.user_id = u.id AND r.t >= $5) AS reviews,
                  CASE WHEN d.value->>'lastActiveDate' BETWEEN $6 AND $4 AND jsonb_typeof(d.value->'streak') = 'number'
                       THEN least(greatest((d.value->>'streak')::numeric, 0), 99999)::int ELSE 0 END AS streak
             FROM users u
             LEFT JOIN student_stats st ON st.user_id = u.id
             LEFT JOIN kv d ON d.user_id = u.id AND d.key = 'daily' AND NOT d.deleted
            WHERE u.id <> $1 AND ($2 = '' OR strpos(lower(concat_ws(' ', u.name, u.email, u.telegram_username)), lower($2)) > 0)
         )
         SELECT s.*, count(*) OVER ()::int AS total FROM s
          ORDER BY ${STUDENT_SORTS[sort]}, s.id DESC LIMIT ${STUDENTS_PAGE} OFFSET $7`,
        [request.user.id, line(q), day.since(7), day.last, day.sinceMs(7), day.yesterday, page * STUDENTS_PAGE],
      );
      return { total: rows[0]?.total ?? 0, pageSize: STUDENTS_PAGE, students: rows.map(({ total, ...r }) => r) };
    },
  );

  /** Recounts the words of students whose newest kv rev changed since the last count. */
  async function refreshStats(day) {
    await db.query(
      `INSERT INTO student_stats AS s (user_id, rev, known, learning, seen)
       SELECT u.id, newest.rev, c.known, c.learning, c.seen
         FROM users u
        CROSS JOIN LATERAL (SELECT max(rev) AS rev FROM kv WHERE user_id = u.id) newest
         LEFT JOIN student_stats old ON old.user_id = u.id
        CROSS JOIN LATERAL (
          SELECT coalesce(sum(n) FILTER (WHERE status = 'known'), 0) AS known,
                 coalesce(sum(n) FILTER (WHERE status IN ${LEARNING}), 0) AS learning,
                 coalesce(jsonb_agg(jsonb_build_array(day, n)) FILTER (WHERE day >= $1), '[]') AS seen
            FROM (SELECT value->>'status' AS status, ${SEEN} AS day, count(*)::int AS n
                    FROM kv WHERE user_id = u.id AND key LIKE 'p:%' AND NOT deleted GROUP BY 1, 2) g
        ) c
        WHERE newest.rev IS NOT NULL AND newest.rev IS DISTINCT FROM old.rev
        ORDER BY u.id
       ON CONFLICT (user_id) DO UPDATE
         SET rev = EXCLUDED.rev, known = EXCLUDED.known, learning = EXCLUDED.learning, seen = EXCLUDED.seen
         WHERE s.rev < EXCLUDED.rev`,
      [day.since(8)],
    );
  }

  // ------------------------------------------------------------ one student
  app.get(`${base}/:id`, { ...gate, schema: { params: params('id'), querystring: query() } }, async (request) => {
    const who = await student(request);
    const day = calendar(request.query.tz);
    const from = day.sinceMs(ACTIVITY_DAYS);
    const [state, counts, reviews, fresh] = await Promise.all([
      db.query("SELECT key, value FROM kv WHERE user_id = $1 AND key IN ('settings', 'daily', 'theory') AND NOT deleted", [who.id]),
      db.query(
        `SELECT c, level, count(*) FILTER (WHERE status = 'known')::int AS known,
                count(*) FILTER (WHERE status IN ${LEARNING})::int AS learning, count(*) FILTER (WHERE hard)::int AS hard
           FROM (SELECT CASE WHEN key LIKE 'p:%' THEN split_part(key, ':', 2) ELSE 'de' END AS c,
                        CASE WHEN key LIKE 'p:words:%' THEN coalesce(w.level, split_part(key, ':', 3)) END AS level,
                        value->>'status' AS status, value->'hard' = 'true' AS hard
                   FROM kv LEFT JOIN words w ON key LIKE 'p:words:%' AND w.id = substr(key, 9)
                  WHERE user_id = $1 AND (key LIKE 'p:%' OR key LIKE 'de:%') AND NOT deleted) i
          GROUP BY c, level`,
        [who.id],
      ),
      db.query(
        `SELECT floor((t - $2::bigint) / ${DAY_MS}.0)::int AS day, count(*)::int AS n, count(*) FILTER (WHERE r = 1)::int AS wrong
           FROM reviews WHERE user_id = $1 AND t >= $2 GROUP BY 1`,
        [who.id, from],
      ),
      db.query(
        `SELECT day, count(*)::int AS n FROM (SELECT ${SEEN} AS day FROM kv WHERE user_id = $1 AND key LIKE 'p:%' AND NOT deleted) i
          WHERE day BETWEEN $2 AND $3 GROUP BY 1`,
        [who.id, day.since(ACTIVITY_DAYS), day.last],
      ),
    ]);
    const { rows: [lesson] } = await db.query('SELECT max(used_on)::text AS day FROM lesson_words WHERE user_id = $1', [who.id]);
    const weak = await db.query(
      withPage(`fails AS (${fails('$3')}), items AS (${ITEMS}),
        i AS (SELECT coalesce(m.key, f.k) AS key, m.status, m.seen, m.hard, m.fav, coalesce(m.lapses, 0) AS lapses, m.changed,
                     m.own_en, m.own_ru, m.own_pos, m.own_ex, coalesce(f.n, 0) AS fails
                FROM items m FULL JOIN fails f ON f.k = m.key
               WHERE coalesce(m.status, 'new') NOT IN ('known', 'paused') AND coalesce(m.lapses, 0) + coalesce(f.n, 0) > 0
                 AND (m.key IS NOT NULL OR f.k NOT LIKE 'custom:%') -- a deleted own word has no name any more
               ORDER BY coalesce(m.lapses, 0) + coalesce(f.n, 0) DESC, 1 LIMIT 20),
        page AS (SELECT ${COLUMNS}, row_number() OVER (ORDER BY i.lapses + i.fails DESC, i.key) AS n FROM i ${DICTIONARY})`),
      [who.id, 'p:%', from],
    );

    const value = Object.fromEntries(state.rows.map((r) => [r.key, object(r.value)]));
    const settings = object(value.settings);
    const daily = object(value.daily);
    const reviewsBy = new Map(reviews.rows.map((r) => [r.day, r]));
    const freshBy = new Map(fresh.rows.map((r) => [r.day, r.n]));
    const collections = {};
    const levels = Object.fromEntries(LEVELS.map((l) => [l, { level: l, known: 0, learning: 0 }]));
    for (const row of counts.rows) {
      const c = (collections[row.c] ??= { known: 0, learning: 0, hard: 0 });
      for (const k of Object.keys(c)) c[k] += row[k];
      if (levels[row.level]) for (const k of ['known', 'learning']) levels[row.level][k] += row[k];
    }
    const current = typeof daily.lastActiveDate === 'string' && daily.lastActiveDate >= day.yesterday && daily.lastActiveDate <= day.last;
    const goal = object(object(value.theory).path).goal;
    const placement = object(settings.placement);
    return {
      student: { id: who.id, name: who.name, email: who.email, telegram: who.telegram, createdAt: who.created_at, active: who.active },
      level: LEVELS.includes(settings.level) ? settings.level : null,
      goal: {
        id: typeof goal === 'string' ? goal.slice(0, 20) : null,
        // 0 is a choice, null: never changed
        dailyNew: typeof settings.dailyNew === 'number' ? number(settings.dailyNew, 1000) : null,
        dailyReviews: typeof settings.dailyReviews === 'number' ? number(settings.dailyReviews, 1000) : null,
      },
      placement: LEVELS.includes(placement.level) ? { level: placement.level, vocab: number(placement.vocab) || null } : null,
      streak: current ? number(daily.streak, 99_999) : 0,
      today: daily.date === day.today
        ? { newDone: number(daily.newDone), reviewsDone: number(daily.reviewsDone), minutes: number(daily.minutes), goalMet: daily.goalMet === true }
        : null,
      collections,
      levels: Object.values(levels),
      days: day.list(ACTIVITY_DAYS).map((date, i) => ({
        date, reviews: reviewsBy.get(i)?.n ?? 0, wrong: reviewsBy.get(i)?.wrong ?? 0, fresh: freshBy.get(date) ?? 0,
      })),
      lastLesson: lesson.day, // the last day the tutor marked words of a lesson
      weak: weak.rows.map(toWord),
      ...lessonResults(value.theory),
    };
  });

  // POST because `keys` can hold thousands of ids: the words the client found in the site data for this query.
  app.post(
    `${base}/:id/words`,
    {
      ...gate,
      bodyLimit: 2 * 1024 * 1024,
      schema: {
        params: params('id'),
        querystring: query(),
        body: body([], {
          course: { type: 'string', enum: ['en', 'de'], default: 'en' },
          source: choice(SOURCES, 'all'),
          status: choice(STATUSES, 'all'),
          days: { type: 'integer', enum: [0, 7, 14, 30], default: 0 },
          sort: choice(SORTS, 'new'),
          q: { type: 'string', maxLength: 100, default: '' },
          keys: { ...keyList(MAX_FOUND), default: [] },
          page: pageSchema,
        }),
      },
    },
    async (request) => {
      const who = await student(request);
      const { course = 'en', source = 'all', status = 'all', days = 0, sort = 'new', q = '', keys = [], page = 0 } = request.body ?? {};
      const day = calendar(request.query.tz);
      const { rows } = await db.query(
        withPage(`i AS (SELECT m.*, 0 AS fails FROM (${ITEMS}) m),
          x AS (SELECT ${COLUMNS} FROM i ${DICTIONARY}
                 WHERE ${SOURCES[source]} AND ${STATUSES[status]} AND ($3::text IS NULL OR i.seen BETWEEN $3 AND $4)),
          page AS (SELECT x.*, count(*) OVER ()::int AS total, row_number() OVER (ORDER BY ${SORTS[sort]}) AS n FROM x
                    WHERE $5 = '' OR x.key IN (SELECT unnest($6::text[])) OR strpos(lower(x.en), $5) > 0
                       OR strpos(replace(lower(x.ru), 'ё', 'е'), $5) > 0
                    ORDER BY n LIMIT ${WORDS_PAGE} OFFSET $7)`),
        [who.id, course === 'de' ? 'de:%' : 'p:%', days ? day.since(days) : null, day.last,
          line(q).toLowerCase().replaceAll('ё', 'е'), keys, page * WORDS_PAGE],
      );
      return { total: rows[0]?.total ?? 0, pageSize: WORDS_PAGE, words: rows.map(toWord) };
    },
  );

  // Ten words for today's lesson: the weakest and the newest in turn, without those used in the last two weeks.
  app.get(
    `${base}/:id/pick`,
    { ...gate, schema: { params: params('id'), querystring: query({ page: pageSchema }) } },
    async (request) => {
      const who = await student(request);
      const day = calendar(request.query.tz);
      const { rows } = await db.query(
        withPage(`fails AS (${fails('$3')}),
          pool AS (SELECT m.*, coalesce(f.n, 0) AS fails, m.lapses + coalesce(f.n, 0) + CASE WHEN m.hard THEN 3 ELSE 0 END AS weak
                     FROM (${ITEMS}) m LEFT JOIN fails f ON f.k = m.key
                    WHERE (m.status IN ${LEARNING} OR (m.status = 'new' AND m.seen >= $5)) AND NOT EXISTS (
                      SELECT 1 FROM lesson_words l WHERE l.user_id = $1 AND l.word_key = m.key AND l.used_on > $4::date - ${LESSON_PAUSE_DAYS})),
          i AS (SELECT pool.*, CASE WHEN weak > 0 THEN row_number() OVER (ORDER BY weak DESC, key) END AS by_weak,
                       CASE WHEN seen >= $5 THEN row_number() OVER (ORDER BY seen DESC NULLS LAST, key) END AS by_new FROM pool),
          page AS (SELECT ${COLUMNS}, i.by_new IS NOT NULL AS recent, i.by_weak IS NOT NULL AS weak, count(*) OVER ()::int AS total,
                          row_number() OVER (ORDER BY least(i.by_weak, i.by_new) NULLS LAST, i.by_weak NULLS LAST, i.seen DESC NULLS LAST, i.key) AS n
                     FROM i ${DICTIONARY} ORDER BY n LIMIT 10 OFFSET $6)`),
        [who.id, 'p:%', day.sinceMs(ACTIVITY_DAYS), day.today, day.since(RECENT_DAYS), request.query.page * 10],
      );
      return { total: rows[0]?.total ?? 0, words: rows.map((r) => ({ ...toWord(r), recent: r.recent, weak: r.weak })) };
    },
  );

  app.get(`${base}/:id/folders`, { ...gate, schema: { params: params('id') } }, async (request) => {
    const who = await student(request);
    const { rows } = await db.query(
      `SELECT id::text, name, course, published, cardinality(items) AS size, updated_at
         FROM word_folders WHERE owner_id = $1 ORDER BY updated_at DESC, id DESC`,
      [who.id],
    );
    return { folders: rows };
  });

  app.get(`${base}/:id/folders/:folder`, { ...gate, schema: { params: params('id', 'folder') } }, async (request) => {
    const who = await student(request);
    const { rows: [folder] } = await db.query('SELECT items FROM word_folders WHERE id = $1 AND owner_id = $2', [request.params.folder, who.id]);
    if (!folder) throw errors.notFound('Подборка удалена учеником.');
    const { rows } = await db.query(
      withPage(`listed AS (SELECT * FROM unnest($3::text[]) WITH ORDINALITY AS u(key, n)),
        items AS (${ITEMS}),
        i AS (SELECT u.key, u.n, m.status, m.seen, m.hard, m.fav, coalesce(m.lapses, 0) AS lapses, m.changed,
                     m.own_en, m.own_ru, m.own_pos, m.own_ex, 0 AS fails FROM listed u LEFT JOIN items m ON m.key = u.key),
        page AS (SELECT ${COLUMNS}, i.n FROM i ${DICTIONARY})`),
      [who.id, folder.items[0]?.startsWith('de:') ? 'de:%' : 'p:%', folder.items],
    );
    return { words: rows.map(toWord) };
  });

  // ------------------------------------------------------------ lessons
  app.post(
    `${base}/:id/lesson`,
    {
      ...write,
      schema: {
        params: params('id'),
        querystring: query(),
        body: body(['keys', 'date'], {
          keys: { ...keyList(200), minItems: 1 },
          date: { type: 'string', format: 'date' },
          used: { type: 'boolean', default: true },
        }),
      },
    },
    async (request) => {
      const who = await student(request);
      const { keys, date, used = true } = request.body;
      if (date < '2020-01-01' || date > calendar(request.query.tz).last) throw errors.invalid('Дата урока не может быть в будущем.');
      const list = [...new Set(keys)];
      const { rowCount } = used
        ? await db.query('INSERT INTO lesson_words(user_id, word_key, used_on) SELECT $1, k, $3 FROM unnest($2::text[]) k ON CONFLICT DO NOTHING', [who.id, list, date])
        : await db.query('DELETE FROM lesson_words WHERE user_id = $1 AND word_key = ANY($2::text[]) AND used_on = $3', [who.id, list, date]);
      return { ok: true, changed: rowCount };
    },
  );

  // ------------------------------------------------------------ assignments (the tutor's side)
  app.get(`${base}/:id/assigned`, { ...gate, schema: { params: params('id') } }, async (request) => {
    const who = await student(request);
    const { rows } = await db.query(
      `SELECT id, word_key AS key, en, ru, note, state, created_at, decided_at FROM teacher_words
        WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 200`,
      [who.id],
    );
    return { items: rows };
  });

  app.post(
    `${base}/:id/assigned`,
    {
      ...write,
      schema: {
        params: params('id'),
        body: body(['words'], {
          note: { type: 'string', maxLength: 500, default: '' },
          words: {
            type: 'array',
            minItems: 1,
            maxItems: 100,
            items: body(['en'], {
              key: { type: 'string', maxLength: 210, pattern: ASSIGN_KEY },
              en: { type: 'string', minLength: 1, maxLength: 200 },
              ru: { type: 'string', maxLength: 300, default: '' },
            }),
          },
        }),
      },
    },
    async (request) => {
      const who = await student(request);
      const byKey = new Map();
      for (const w of request.body.words) {
        const en = line(w.en);
        const ru = line(w.ru);
        if (!/[a-z]/i.test(en)) throw errors.invalid(`Слово «${en}» нужно написать латиницей.`);
        if (!w.key && !ru) throw errors.invalid(`Добавь перевод слова «${en}».`);
        const key = w.key ?? ownKey(en);
        byKey.set(key, { key, en, ru });
      }
      await withTransaction(db, async (client) => {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`teacher-words:${who.id}`]);
        // The dictionary's spelling and translation win over the ones the page sent.
        await client.query(
          `INSERT INTO teacher_words(user_id, word_key, en, ru, note)
           SELECT $1, x.key, coalesce(w.en, x.en), left(coalesce(w.ru, x.ru), 300), $3
             FROM jsonb_to_recordset($2::jsonb) AS x(key text, en text, ru text)
             LEFT JOIN words w ON x.key LIKE 'words:%' AND w.id = substr(x.key, 7)
           ON CONFLICT (user_id, word_key) DO UPDATE
             SET en = EXCLUDED.en, ru = EXCLUDED.ru, note = EXCLUDED.note, state = 'new', created_at = now(), decided_at = NULL`,
          [who.id, JSON.stringify([...byKey.values()]), request.body.note?.trim() ?? ''],
        );
        const { rows: [{ n }] } = await client.query("SELECT count(*)::int AS n FROM teacher_words WHERE user_id = $1 AND state = 'new'", [who.id]);
        if (n > MAX_PENDING) throw errors.invalid(`У ученика уже ${MAX_PENDING} неразобранных слов. Убери часть старых.`);
      });
      return { ok: true, assigned: byKey.size };
    },
  );

  app.delete(`${base}/:id/assigned/:word`, { ...write, schema: { params: params('id', 'word') } }, async (request) => {
    const { rowCount } = await db.query('DELETE FROM teacher_words WHERE id = $2 AND user_id = $1', [request.params.id, request.params.word]);
    if (!rowCount) throw errors.notFound('Этого слова в списке уже нет.');
    return { ok: true };
  });

  // ------------------------------------------------------------ assignments (the student's side)
  const auth = requireAuth(app);
  const answer = { preParsing: auth, bodyLimit: 8192, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } };
  const stateSchema = { type: 'string', enum: ['added', 'dismissed'] };

  app.get('/api/teacher-words', { preParsing: auth }, async (request) => {
    const { rows } = await db.query(
      `SELECT id, word_key AS key, en, ru, note, state, created_at FROM teacher_words
        WHERE user_id = $1 ORDER BY state <> 'new', created_at DESC, id LIMIT ${MAX_PENDING}`,
      [request.user.id],
    );
    return { items: rows };
  });

  const decide = (userId, ids, state) => db.query(
    `UPDATE teacher_words SET state = $3, decided_at = now()
      WHERE user_id = $1 AND id = ANY($2::bigint[]) RETURNING id`,
    [userId, ids, state],
  );

  // «Добавить все»: one request for the whole list.
  app.post(
    '/api/teacher-words',
    {
      ...answer,
      schema: { body: body(['ids', 'state'], { ids: { type: 'array', minItems: 1, maxItems: MAX_PENDING, items: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER } }, state: stateSchema }) },
    },
    async (request) => {
      const { rows } = await decide(request.user.id, request.body.ids, request.body.state);
      return { ok: true, ids: rows.map((r) => r.id) };
    },
  );

  app.post(
    '/api/teacher-words/:id',
    { ...answer, schema: { params: params('id'), body: body(['state'], { state: stateSchema }) } },
    async (request) => {
      const { rowCount } = await decide(request.user.id, [request.params.id], request.body.state);
      if (!rowCount) throw errors.notFound('Преподаватель уже убрал это слово.');
      return { ok: true };
    },
  );
}

/** Last sign of life of a user: an open tab, a request or an answer (sessions end, the review log stays). */
function activity(id) {
  return `(SELECT least(max(at), now()) FROM (
      SELECT greatest(last_seen_at, active_at) AS at FROM sessions WHERE user_id = ${id}
      UNION ALL (SELECT to_timestamp(t / 1000.0) FROM reviews WHERE user_id = ${id} ORDER BY t DESC LIMIT 1)) seen)`;
}
 THEN value->>'firstSeen' END";
const LEARNING = "('learning', 'review')";
// Added by the student and not started yet: such a word is new for the tutor from the day it was added.
const ADDED = `CASE WHEN coalesce(value->>'status', 'new') = 'new' AND (key LIKE 'p:custom:%' OR jsonb_typeof(value->'queued') = 'number')
  THEN to_char(to_timestamp(least(greatest(updated_at, 0), 4102444800000) / 1000.0) AT TIME ZONE 'UTC', 'YYYY-MM-DD') END`;

/** Studied items of student $1; $2 is the key pattern of the course ('p:%' or 'de:%'). */
const ITEMS = `
  SELECT CASE WHEN key LIKE 'p:%' THEN substr(key, 3) ELSE key END AS key, updated_at AS changed,
         coalesce(value->>'status', 'new') AS status, coalesce(${SEEN}, ${ADDED}) AS seen,
         coalesce(value->'hard' = 'true', false) AS hard,
         coalesce(value->'fav' = 'true' OR value->'saved' = 'true', false) AS fav,
         coalesce(jsonb_typeof(value->'queued') = 'number', false) AS queued,
         CASE WHEN jsonb_typeof(value->'card'->'lapses') = 'number'
              THEN least(greatest((value->'card'->>'lapses')::numeric, 0), 9999)::int ELSE 0 END AS lapses,
         CASE WHEN key LIKE 'p:custom:%' THEN left(value->>'en', 200) END AS own_en,
         CASE WHEN key LIKE 'p:custom:%' THEN left(value->>'ru', 300) END AS own_ru,
         CASE WHEN key LIKE 'p:custom:%' THEN left(value->>'pos', 20) END AS own_pos,
         CASE WHEN key LIKE 'p:custom:%' THEN left(value->>'example', 300) END AS own_ex
    FROM kv WHERE user_id = $1 AND key LIKE $2 AND NOT deleted`;

/** Wrong answers per word of student $1 since the moment ${from}. */
const fails = (from) => `SELECT k, count(*)::int AS n FROM reviews WHERE user_id = $1 AND t >= ${from} AND r = 1 GROUP BY k`;

// Ids of phrasal verbs, collocations and German words contain the spelling; pictures have only a hash.
const NAME = `coalesce(w.en, i.own_en, CASE
    WHEN i.key LIKE 'phrasal:pv-%' THEN replace(substr(i.key, 12), '-', ' ')
    WHEN i.key LIKE 'colloc:c:%' THEN replace(substr(i.key, 10), '-', ' ')
    WHEN i.key LIKE 'de:%' THEN split_part(i.key, ':', 2) END)`;
const COLUMNS = `i.key, i.status, i.seen, i.hard, i.fav, i.lapses, i.own_ex, i.fails, i.changed,
    ${NAME} AS en, coalesce(w.ru, i.own_ru) AS ru, coalesce(w.pos, i.own_pos) AS pos,
    CASE WHEN i.key LIKE 'words:%' THEN coalesce(w.level, split_part(i.key, ':', 2)) END AS level`;
const DICTIONARY = "LEFT JOIN words w ON i.key LIKE 'words:%' AND w.id = substr(i.key, 7)";

/** Adds pronunciation, an example, lesson marks and the assignment to the rows of the CTE `page` (column n = order). */
const withPage = (ctes) => `WITH ${ctes}
  SELECT p.*, w.ipa, coalesce(nullif(w.ex, ''), w.details->'examples'->0->>'en', p.own_ex) AS ex,
         l.used_on, l.times, t.state AS assigned
    FROM page p
    LEFT JOIN words w ON p.key LIKE 'words:%' AND w.id = substr(p.key, 7)
    LEFT JOIN LATERAL (SELECT max(used_on)::text AS used_on, count(*)::int AS times
                         FROM lesson_words WHERE user_id = $1 AND word_key = p.key) l ON true
    LEFT JOIN teacher_words t ON t.user_id = $1 AND t.word_key = p.key
   ORDER BY p.n`;

const toWord = (r) => ({
  key: r.key,
  en: r.en ?? null,
  ru: r.ru ?? null,
  level: LEVELS.includes(r.level) ? r.level : null,
  pos: r.pos ?? null,
  ipa: r.ipa ?? '',
  ex: r.ex ?? '',
  status: r.status ?? 'new',
  firstSeen: r.seen ?? null,
  waiting: (r.status ?? 'new') === 'new' && Boolean(r.seen), // added by the student, not started: firstSeen is the day it was added
  hard: r.hard === true,
  fav: r.fav === true,
  lapses: r.lapses ?? 0,
  fails: r.fails ?? 0,
  usedOn: r.used_on ?? null,
  times: r.times ?? 0,
  assigned: r.assigned ?? null,
});

// ---------------------------------------------------------------- filters (keys are checked by the schema)
const SOURCES = { all: 'true', own: "i.key LIKE 'custom:%'", dict: "i.key NOT LIKE 'custom:%'" };
const STATUSES = {
  // A row stays after «сбросить прогресс» or a removed star: nothing to show there.
  all: "(i.status <> 'new' OR i.hard OR i.fav OR i.queued OR i.key LIKE 'custom:%')",
  learning: `i.status IN ${LEARNING}`,
  known: "i.status = 'known'",
  hard: 'i.hard',
};
const SORTS = {
  new: 'x.seen DESC NULLS LAST, x.changed DESC, x.key',
  old: 'x.seen ASC NULLS LAST, x.changed, x.key',
  weak: 'x.lapses DESC, x.hard DESC, x.seen DESC NULLS LAST, x.key',
  az: 'lower(x.en) NULLS LAST, x.key',
};
const STUDENT_SORTS = {
  active: 's.active DESC NULLS LAST',
  name: "s.name = '', lower(s.name)",
  streak: 's.streak DESC',
  known: 's.known DESC',
  learning: 's.learning DESC',
  fresh: 's.fresh DESC',
  reviews: 's.reviews DESC',
};

// ---------------------------------------------------------------- results from kv `theory`
export const object = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const number = (v, max = 1e6) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : 0);
export const time = (v) => number(v, 8.64e15) || null; // the last moment a JS Date can hold
export const isScore = (v) => typeof v.ok === 'number' && typeof v.total === 'number';

// The format is described in web/src/views/exams/progress.js: short arrays, times in minutes since 2026.
const EXAM_EPOCH = Date.UTC(2026, 0, 1);
export const examTime = (v) => (number(v) ? EXAM_EPOCH + number(v, 1e8) * 60_000 : null);
const entries = (v, max = 500) => Object.entries(object(v)).slice(0, max);
export const numbers = (v, from, to) => Array.isArray(v) && v.slice(from, to).every((n) => typeof n === 'number' && Number.isFinite(n));

/** [{ id, topics: [{ id, sets, average, mistakes, at }], tests: [{ id, points, max, scaled, at }] }] */
function examResults(exams) {
  const newest = (x, y) => (y.at ?? 0) - (x.at ?? 0);
  return entries(exams, 20).map(([id, value]) => {
    const exam = object(value);
    const topics = new Map();
    const topic = (name) => {
      if (!topics.has(name)) topics.set(name, { id: name.slice(0, 100), sets: 0, average: null, mistakes: 0, wrong: [], at: null });
      return topics.get(name);
    };
    for (const [name, sets] of entries(exam.sets)) {
      const done = Object.values(object(sets)).filter((v) => numbers(v, 0, 4)); // [best %, ok, total, at]
      if (!done.length) continue;
      Object.assign(topic(name), {
        sets: done.length,
        average: Math.round(done.reduce((n, v) => n + number(v[0], 100), 0) / done.length),
        at: examTime(Math.max(...done.map((v) => v[3]))),
      });
    }
    for (const [name, marks] of entries(exam.wrong)) {
      const open = Object.values(object(marks)).filter((v) => typeof v === 'number' && v > 0);
      const ids = Object.entries(object(marks)).filter(([, v]) => typeof v === 'number' && v > 0).sort((x, y) => y[1] - x[1]);
      if (open.length) Object.assign(topic(name), { wrong: ids.slice(0, 20).map(([item]) => item.slice(0, 100)), mistakes: open.length, at: Math.max(topic(name).at ?? 0, examTime(Math.max(...open))) });
    }
    const tests = entries(exam.tests).map(([name, test]) => [name, object(test).best])
      .filter(([, v]) => numbers(v, 0, 2) && v[1] > 0) // [points, max, scaled or null, at]
      .map(([name, v]) => ({ id: name.slice(0, 100), points: number(v[0]), max: number(v[1]), scaled: typeof v[2] === 'number' ? number(v[2]) : null, at: examTime(v[3]) }));
    return { id: id.slice(0, 50), topics: [...topics.values()].sort(newest), tests: tests.sort(newest) };
  }).filter((e) => e.topics.length || e.tests.length);
}

/** The grammar route (web/src/views/grammar/route-model.js): steps[id] = [stage, due, right, total], stage -1 = skipped by the test. */
function routeResults(route) {
  const steps = entries(object(route).steps, 2000).filter(([, v]) => numbers(v, 0, 1) && v[0] >= 0)
    .map(([id, v]) => ({ id: id.slice(0, 100), stage: number(v[0], 100), ok: number(v[2]), total: number(v[3]) }));
  return { level: LEVELS.includes(object(route).level) ? route.level : null, steps };
}

/** What the tutor sees of `theory`: lessons read, exercise scores, the grammar route, speaking topics, exam results. */
export function lessonResults(theory) {
  const t = object(theory);
  const byTime = (a, b) => (b.at ?? 0) - (a.at ?? 0);
  const grammar = Object.entries(object(t.grammar)).slice(0, 300).map(([id, g]) => {
    const list = Object.values(object(object(g).practice)).map(object).filter(isScore);
    const read = time(object(g).read);
    return {
      id: id.slice(0, 100),
      read,
      exercises: list.length,
      ok: list.reduce((n, s) => n + number(s.ok), 0),
      total: list.reduce((n, s) => n + number(s.total), 0),
      at: Math.max(read ?? 0, ...list.map((s) => time(s.at) ?? 0)) || null,
    };
  }).filter((g) => g.read || g.exercises).sort(byTime);
  const speaking = Object.entries(object(t.speaking)).slice(0, 300)
    .map(([id, s]) => ({ id: id.slice(0, 100), at: time(object(s).done) })).filter((s) => s.at).sort(byTime);
  return { grammar, route: routeResults(t.route), speaking, exams: examResults(t.exams) };
}

// ---------------------------------------------------------------- schemas
const tzSchema = { type: 'integer', minimum: -840, maximum: 840, default: 0 };
const idSchema = { type: 'string', pattern: '^\\d{1,15}$' };
const query = (properties = {}) => ({ type: 'object', properties: { tz: tzSchema, ...properties } });
const body = (required, properties) => ({ type: 'object', additionalProperties: false, required, properties });
const params = (...names) => ({ type: 'object', properties: Object.fromEntries(names.map((n) => [n, idSchema])) });
const keyList = (max, pattern = KEY) => ({ type: 'array', maxItems: max, items: { type: 'string', maxLength: 210, pattern } });
const pageSchema = { type: 'integer', minimum: 0, maximum: 100_000, default: 0 };
const choice = (map, fallback) => ({ type: 'string', enum: Object.keys(map), default: fallback });

const line = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
/** One id per spelling, so assigning the same own word twice updates one row and creates one card. */
const ownKey = (en) => `custom:teacher-${createHash('sha256').update(en.toLowerCase()).digest('hex').slice(0, 20)}`;

/** @param {import('fastify').FastifyInstance} app */
export default async function studentRoutes(app) {
  const db = app.pg;
  const { gate } = ownerGate(app);
  const write = { ...gate, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } };
  const base = '/api/admin/students';

  /** The student of the route, or 404. The tutor's own account is not a student. */
  async function student(request) {
    const { rows: [row] } = await db.query(
      `SELECT u.id, u.name, u.email, u.telegram_username AS telegram, u.created_at, ${activity('u.id')} AS active
         FROM users u WHERE u.id = $1 AND u.id <> $2`,
      [request.params.id, request.user.id],
    );
    if (!row) throw errors.notFound('Ученик не найден. Возможно, аккаунт удалён.');
    return row;
  }

  // ------------------------------------------------------------ list
  app.get(
    base,
    {
      ...gate,
      schema: { querystring: query({ q: { type: 'string', maxLength: 120, default: '' }, sort: choice(STUDENT_SORTS, 'active'), page: pageSchema }) },
    },
    async (request) => {
      const { q, sort, page, tz } = request.query;
      const day = calendar(tz);
      await refreshStats(day);
      const { rows } = await db.query(
        `WITH s AS (
           SELECT u.id, u.name, u.email, u.telegram_username AS telegram, ${activity('u.id')} AS active,
                  coalesce(st.known, 0) AS known, coalesce(st.learning, 0) AS learning,
                  (SELECT coalesce(sum((e->>1)::int), 0)::int FROM jsonb_array_elements(st.seen) e
                    WHERE e->>0 BETWEEN $3 AND $4) AS fresh,
                  (SELECT count(*)::int FROM reviews r WHERE r.user_id = u.id AND r.t >= $5) AS reviews,
                  CASE WHEN d.value->>'lastActiveDate' BETWEEN $6 AND $4 AND jsonb_typeof(d.value->'streak') = 'number'
                       THEN least(greatest((d.value->>'streak')::numeric, 0), 99999)::int ELSE 0 END AS streak
             FROM users u
             LEFT JOIN student_stats st ON st.user_id = u.id
             LEFT JOIN kv d ON d.user_id = u.id AND d.key = 'daily' AND NOT d.deleted
            WHERE u.id <> $1 AND ($2 = '' OR strpos(lower(concat_ws(' ', u.name, u.email, u.telegram_username)), lower($2)) > 0)
         )
         SELECT s.*, count(*) OVER ()::int AS total FROM s
          ORDER BY ${STUDENT_SORTS[sort]}, s.id DESC LIMIT ${STUDENTS_PAGE} OFFSET $7`,
        [request.user.id, line(q), day.since(7), day.last, day.sinceMs(7), day.yesterday, page * STUDENTS_PAGE],
      );
      return { total: rows[0]?.total ?? 0, pageSize: STUDENTS_PAGE, students: rows.map(({ total, ...r }) => r) };
    },
  );

  /** Recounts the words of students whose newest kv rev changed since the last count. */
  async function refreshStats(day) {
    await db.query(
      `INSERT INTO student_stats AS s (user_id, rev, known, learning, seen)
       SELECT u.id, newest.rev, c.known, c.learning, c.seen
         FROM users u
        CROSS JOIN LATERAL (SELECT max(rev) AS rev FROM kv WHERE user_id = u.id) newest
         LEFT JOIN student_stats old ON old.user_id = u.id
        CROSS JOIN LATERAL (
          SELECT coalesce(sum(n) FILTER (WHERE status = 'known'), 0) AS known,
                 coalesce(sum(n) FILTER (WHERE status IN ${LEARNING}), 0) AS learning,
                 coalesce(jsonb_agg(jsonb_build_array(day, n)) FILTER (WHERE day >= $1), '[]') AS seen
            FROM (SELECT value->>'status' AS status, ${SEEN} AS day, count(*)::int AS n
                    FROM kv WHERE user_id = u.id AND key LIKE 'p:%' AND NOT deleted GROUP BY 1, 2) g
        ) c
        WHERE newest.rev IS NOT NULL AND newest.rev IS DISTINCT FROM old.rev
        ORDER BY u.id
       ON CONFLICT (user_id) DO UPDATE
         SET rev = EXCLUDED.rev, known = EXCLUDED.known, learning = EXCLUDED.learning, seen = EXCLUDED.seen
         WHERE s.rev < EXCLUDED.rev`,
      [day.since(8)],
    );
  }

  // ------------------------------------------------------------ one student
  app.get(`${base}/:id`, { ...gate, schema: { params: params('id'), querystring: query() } }, async (request) => {
    const who = await student(request);
    const day = calendar(request.query.tz);
    const from = day.sinceMs(ACTIVITY_DAYS);
    const [state, counts, reviews, fresh] = await Promise.all([
      db.query("SELECT key, value FROM kv WHERE user_id = $1 AND key IN ('settings', 'daily', 'theory') AND NOT deleted", [who.id]),
      db.query(
        `SELECT c, level, count(*) FILTER (WHERE status = 'known')::int AS known,
                count(*) FILTER (WHERE status IN ${LEARNING})::int AS learning, count(*) FILTER (WHERE hard)::int AS hard
           FROM (SELECT CASE WHEN key LIKE 'p:%' THEN split_part(key, ':', 2) ELSE 'de' END AS c,
                        CASE WHEN key LIKE 'p:words:%' THEN coalesce(w.level, split_part(key, ':', 3)) END AS level,
                        value->>'status' AS status, value->'hard' = 'true' AS hard
                   FROM kv LEFT JOIN words w ON key LIKE 'p:words:%' AND w.id = substr(key, 9)
                  WHERE user_id = $1 AND (key LIKE 'p:%' OR key LIKE 'de:%') AND NOT deleted) i
          GROUP BY c, level`,
        [who.id],
      ),
      db.query(
        `SELECT floor((t - $2::bigint) / ${DAY_MS}.0)::int AS day, count(*)::int AS n, count(*) FILTER (WHERE r = 1)::int AS wrong
           FROM reviews WHERE user_id = $1 AND t >= $2 GROUP BY 1`,
        [who.id, from],
      ),
      db.query(
        `SELECT day, count(*)::int AS n FROM (SELECT ${SEEN} AS day FROM kv WHERE user_id = $1 AND key LIKE 'p:%' AND NOT deleted) i
          WHERE day BETWEEN $2 AND $3 GROUP BY 1`,
        [who.id, day.since(ACTIVITY_DAYS), day.last],
      ),
    ]);
    const { rows: [lesson] } = await db.query('SELECT max(used_on)::text AS day FROM lesson_words WHERE user_id = $1', [who.id]);
    const weak = await db.query(
      withPage(`fails AS (${fails('$3')}), items AS (${ITEMS}),
        i AS (SELECT coalesce(m.key, f.k) AS key, m.status, m.seen, m.hard, m.fav, coalesce(m.lapses, 0) AS lapses, m.changed,
                     m.own_en, m.own_ru, m.own_pos, m.own_ex, coalesce(f.n, 0) AS fails
                FROM items m FULL JOIN fails f ON f.k = m.key
               WHERE coalesce(m.status, 'new') NOT IN ('known', 'paused') AND coalesce(m.lapses, 0) + coalesce(f.n, 0) > 0
                 AND (m.key IS NOT NULL OR f.k NOT LIKE 'custom:%') -- a deleted own word has no name any more
               ORDER BY coalesce(m.lapses, 0) + coalesce(f.n, 0) DESC, 1 LIMIT 20),
        page AS (SELECT ${COLUMNS}, row_number() OVER (ORDER BY i.lapses + i.fails DESC, i.key) AS n FROM i ${DICTIONARY})`),
      [who.id, 'p:%', from],
    );

    const value = Object.fromEntries(state.rows.map((r) => [r.key, object(r.value)]));
    const settings = object(value.settings);
    const daily = object(value.daily);
    const reviewsBy = new Map(reviews.rows.map((r) => [r.day, r]));
    const freshBy = new Map(fresh.rows.map((r) => [r.day, r.n]));
    const collections = {};
    const levels = Object.fromEntries(LEVELS.map((l) => [l, { level: l, known: 0, learning: 0 }]));
    for (const row of counts.rows) {
      const c = (collections[row.c] ??= { known: 0, learning: 0, hard: 0 });
      for (const k of Object.keys(c)) c[k] += row[k];
      if (levels[row.level]) for (const k of ['known', 'learning']) levels[row.level][k] += row[k];
    }
    const current = typeof daily.lastActiveDate === 'string' && daily.lastActiveDate >= day.yesterday && daily.lastActiveDate <= day.last;
    const goal = object(object(value.theory).path).goal;
    const placement = object(settings.placement);
    return {
      student: { id: who.id, name: who.name, email: who.email, telegram: who.telegram, createdAt: who.created_at, active: who.active },
      level: LEVELS.includes(settings.level) ? settings.level : null,
      goal: {
        id: typeof goal === 'string' ? goal.slice(0, 20) : null,
        // 0 is a choice, null: never changed
        dailyNew: typeof settings.dailyNew === 'number' ? number(settings.dailyNew, 1000) : null,
        dailyReviews: typeof settings.dailyReviews === 'number' ? number(settings.dailyReviews, 1000) : null,
      },
      placement: LEVELS.includes(placement.level) ? { level: placement.level, vocab: number(placement.vocab) || null } : null,
      streak: current ? number(daily.streak, 99_999) : 0,
      today: daily.date === day.today
        ? { newDone: number(daily.newDone), reviewsDone: number(daily.reviewsDone), minutes: number(daily.minutes), goalMet: daily.goalMet === true }
        : null,
      collections,
      levels: Object.values(levels),
      days: day.list(ACTIVITY_DAYS).map((date, i) => ({
        date, reviews: reviewsBy.get(i)?.n ?? 0, wrong: reviewsBy.get(i)?.wrong ?? 0, fresh: freshBy.get(date) ?? 0,
      })),
      lastLesson: lesson.day, // the last day the tutor marked words of a lesson
      weak: weak.rows.map(toWord),
      ...lessonResults(value.theory),
    };
  });

  // POST because `keys` can hold thousands of ids: the words the client found in the site data for this query.
  app.post(
    `${base}/:id/words`,
    {
      ...gate,
      bodyLimit: 2 * 1024 * 1024,
      schema: {
        params: params('id'),
        querystring: query(),
        body: body([], {
          course: { type: 'string', enum: ['en', 'de'], default: 'en' },
          source: choice(SOURCES, 'all'),
          status: choice(STATUSES, 'all'),
          days: { type: 'integer', enum: [0, 7, 14, 30], default: 0 },
          sort: choice(SORTS, 'new'),
          q: { type: 'string', maxLength: 100, default: '' },
          keys: { ...keyList(MAX_FOUND), default: [] },
          page: pageSchema,
        }),
      },
    },
    async (request) => {
      const who = await student(request);
      const { course = 'en', source = 'all', status = 'all', days = 0, sort = 'new', q = '', keys = [], page = 0 } = request.body ?? {};
      const day = calendar(request.query.tz);
      const { rows } = await db.query(
        withPage(`i AS (SELECT m.*, 0 AS fails FROM (${ITEMS}) m),
          x AS (SELECT ${COLUMNS} FROM i ${DICTIONARY}
                 WHERE ${SOURCES[source]} AND ${STATUSES[status]} AND ($3::text IS NULL OR i.seen BETWEEN $3 AND $4)),
          page AS (SELECT x.*, count(*) OVER ()::int AS total, row_number() OVER (ORDER BY ${SORTS[sort]}) AS n FROM x
                    WHERE $5 = '' OR x.key IN (SELECT unnest($6::text[])) OR strpos(lower(x.en), $5) > 0
                       OR strpos(replace(lower(x.ru), 'ё', 'е'), $5) > 0
                    ORDER BY n LIMIT ${WORDS_PAGE} OFFSET $7)`),
        [who.id, course === 'de' ? 'de:%' : 'p:%', days ? day.since(days) : null, day.last,
          line(q).toLowerCase().replaceAll('ё', 'е'), keys, page * WORDS_PAGE],
      );
      return { total: rows[0]?.total ?? 0, pageSize: WORDS_PAGE, words: rows.map(toWord) };
    },
  );

  // Ten words for today's lesson: the weakest and the newest in turn, without those used in the last two weeks.
  app.get(
    `${base}/:id/pick`,
    { ...gate, schema: { params: params('id'), querystring: query({ page: pageSchema }) } },
    async (request) => {
      const who = await student(request);
      const day = calendar(request.query.tz);
      const { rows } = await db.query(
        withPage(`fails AS (${fails('$3')}),
          pool AS (SELECT m.*, coalesce(f.n, 0) AS fails, m.lapses + coalesce(f.n, 0) + CASE WHEN m.hard THEN 3 ELSE 0 END AS weak
                     FROM (${ITEMS}) m LEFT JOIN fails f ON f.k = m.key
                    WHERE (m.status IN ${LEARNING} OR (m.status = 'new' AND m.seen >= $5)) AND NOT EXISTS (
                      SELECT 1 FROM lesson_words l WHERE l.user_id = $1 AND l.word_key = m.key AND l.used_on > $4::date - ${LESSON_PAUSE_DAYS})),
          i AS (SELECT pool.*, CASE WHEN weak > 0 THEN row_number() OVER (ORDER BY weak DESC, key) END AS by_weak,
                       CASE WHEN seen >= $5 THEN row_number() OVER (ORDER BY seen DESC NULLS LAST, key) END AS by_new FROM pool),
          page AS (SELECT ${COLUMNS}, i.by_new IS NOT NULL AS recent, i.by_weak IS NOT NULL AS weak, count(*) OVER ()::int AS total,
                          row_number() OVER (ORDER BY least(i.by_weak, i.by_new) NULLS LAST, i.by_weak NULLS LAST, i.seen DESC NULLS LAST, i.key) AS n
                     FROM i ${DICTIONARY} ORDER BY n LIMIT 10 OFFSET $6)`),
        [who.id, 'p:%', day.sinceMs(ACTIVITY_DAYS), day.today, day.since(RECENT_DAYS), request.query.page * 10],
      );
      return { total: rows[0]?.total ?? 0, words: rows.map((r) => ({ ...toWord(r), recent: r.recent, weak: r.weak })) };
    },
  );

  app.get(`${base}/:id/folders`, { ...gate, schema: { params: params('id') } }, async (request) => {
    const who = await student(request);
    const { rows } = await db.query(
      `SELECT id::text, name, course, published, cardinality(items) AS size, updated_at
         FROM word_folders WHERE owner_id = $1 ORDER BY updated_at DESC, id DESC`,
      [who.id],
    );
    return { folders: rows };
  });

  app.get(`${base}/:id/folders/:folder`, { ...gate, schema: { params: params('id', 'folder') } }, async (request) => {
    const who = await student(request);
    const { rows: [folder] } = await db.query('SELECT items FROM word_folders WHERE id = $1 AND owner_id = $2', [request.params.folder, who.id]);
    if (!folder) throw errors.notFound('Подборка удалена учеником.');
    const { rows } = await db.query(
      withPage(`listed AS (SELECT * FROM unnest($3::text[]) WITH ORDINALITY AS u(key, n)),
        items AS (${ITEMS}),
        i AS (SELECT u.key, u.n, m.status, m.seen, m.hard, m.fav, coalesce(m.lapses, 0) AS lapses, m.changed,
                     m.own_en, m.own_ru, m.own_pos, m.own_ex, 0 AS fails FROM listed u LEFT JOIN items m ON m.key = u.key),
        page AS (SELECT ${COLUMNS}, i.n FROM i ${DICTIONARY})`),
      [who.id, folder.items[0]?.startsWith('de:') ? 'de:%' : 'p:%', folder.items],
    );
    return { words: rows.map(toWord) };
  });

  // ------------------------------------------------------------ lessons
  app.post(
    `${base}/:id/lesson`,
    {
      ...write,
      schema: {
        params: params('id'),
        querystring: query(),
        body: body(['keys', 'date'], {
          keys: { ...keyList(200), minItems: 1 },
          date: { type: 'string', format: 'date' },
          used: { type: 'boolean', default: true },
        }),
      },
    },
    async (request) => {
      const who = await student(request);
      const { keys, date, used = true } = request.body;
      if (date < '2020-01-01' || date > calendar(request.query.tz).last) throw errors.invalid('Дата урока не может быть в будущем.');
      const list = [...new Set(keys)];
      const { rowCount } = used
        ? await db.query('INSERT INTO lesson_words(user_id, word_key, used_on) SELECT $1, k, $3 FROM unnest($2::text[]) k ON CONFLICT DO NOTHING', [who.id, list, date])
        : await db.query('DELETE FROM lesson_words WHERE user_id = $1 AND word_key = ANY($2::text[]) AND used_on = $3', [who.id, list, date]);
      return { ok: true, changed: rowCount };
    },
  );

  // ------------------------------------------------------------ assignments (the tutor's side)
  app.get(`${base}/:id/assigned`, { ...gate, schema: { params: params('id') } }, async (request) => {
    const who = await student(request);
    const { rows } = await db.query(
      `SELECT id, word_key AS key, en, ru, note, state, created_at, decided_at FROM teacher_words
        WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 200`,
      [who.id],
    );
    return { items: rows };
  });

  app.post(
    `${base}/:id/assigned`,
    {
      ...write,
      schema: {
        params: params('id'),
        body: body(['words'], {
          note: { type: 'string', maxLength: 500, default: '' },
          words: {
            type: 'array',
            minItems: 1,
            maxItems: 100,
            items: body(['en'], {
              key: { type: 'string', maxLength: 210, pattern: ASSIGN_KEY },
              en: { type: 'string', minLength: 1, maxLength: 200 },
              ru: { type: 'string', maxLength: 300, default: '' },
            }),
          },
        }),
      },
    },
    async (request) => {
      const who = await student(request);
      const byKey = new Map();
      for (const w of request.body.words) {
        const en = line(w.en);
        const ru = line(w.ru);
        if (!/[a-z]/i.test(en)) throw errors.invalid(`Слово «${en}» нужно написать латиницей.`);
        if (!w.key && !ru) throw errors.invalid(`Добавь перевод слова «${en}».`);
        const key = w.key ?? ownKey(en);
        byKey.set(key, { key, en, ru });
      }
      await withTransaction(db, async (client) => {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`teacher-words:${who.id}`]);
        // The dictionary's spelling and translation win over the ones the page sent.
        await client.query(
          `INSERT INTO teacher_words(user_id, word_key, en, ru, note)
           SELECT $1, x.key, coalesce(w.en, x.en), left(coalesce(w.ru, x.ru), 300), $3
             FROM jsonb_to_recordset($2::jsonb) AS x(key text, en text, ru text)
             LEFT JOIN words w ON x.key LIKE 'words:%' AND w.id = substr(x.key, 7)
           ON CONFLICT (user_id, word_key) DO UPDATE
             SET en = EXCLUDED.en, ru = EXCLUDED.ru, note = EXCLUDED.note, state = 'new', created_at = now(), decided_at = NULL`,
          [who.id, JSON.stringify([...byKey.values()]), request.body.note?.trim() ?? ''],
        );
        const { rows: [{ n }] } = await client.query("SELECT count(*)::int AS n FROM teacher_words WHERE user_id = $1 AND state = 'new'", [who.id]);
        if (n > MAX_PENDING) throw errors.invalid(`У ученика уже ${MAX_PENDING} неразобранных слов. Убери часть старых.`);
      });
      return { ok: true, assigned: byKey.size };
    },
  );

  app.delete(`${base}/:id/assigned/:word`, { ...write, schema: { params: params('id', 'word') } }, async (request) => {
    const { rowCount } = await db.query('DELETE FROM teacher_words WHERE id = $2 AND user_id = $1', [request.params.id, request.params.word]);
    if (!rowCount) throw errors.notFound('Этого слова в списке уже нет.');
    return { ok: true };
  });

  // ------------------------------------------------------------ assignments (the student's side)
  const auth = requireAuth(app);
  const answer = { preParsing: auth, bodyLimit: 8192, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } };
  const stateSchema = { type: 'string', enum: ['added', 'dismissed'] };

  app.get('/api/teacher-words', { preParsing: auth }, async (request) => {
    const { rows } = await db.query(
      `SELECT id, word_key AS key, en, ru, note, state, created_at FROM teacher_words
        WHERE user_id = $1 ORDER BY state <> 'new', created_at DESC, id LIMIT ${MAX_PENDING}`,
      [request.user.id],
    );
    return { items: rows };
  });

  const decide = (userId, ids, state) => db.query(
    `UPDATE teacher_words SET state = $3, decided_at = now()
      WHERE user_id = $1 AND id = ANY($2::bigint[]) RETURNING id`,
    [userId, ids, state],
  );

  // «Добавить все»: one request for the whole list.
  app.post(
    '/api/teacher-words',
    {
      ...answer,
      schema: { body: body(['ids', 'state'], { ids: { type: 'array', minItems: 1, maxItems: MAX_PENDING, items: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER } }, state: stateSchema }) },
    },
    async (request) => {
      const { rows } = await decide(request.user.id, request.body.ids, request.body.state);
      return { ok: true, ids: rows.map((r) => r.id) };
    },
  );

  app.post(
    '/api/teacher-words/:id',
    { ...answer, schema: { params: params('id'), body: body(['state'], { state: stateSchema }) } },
    async (request) => {
      const { rowCount } = await decide(request.user.id, [request.params.id], request.body.state);
      if (!rowCount) throw errors.notFound('Преподаватель уже убрал это слово.');
      return { ok: true };
    },
  );
}

/** Last sign of life of a user: an open tab, a request or an answer (sessions end, the review log stays). */
function activity(id) {
  return `(SELECT least(max(at), now()) FROM (
      SELECT greatest(last_seen_at, active_at) AS at FROM sessions WHERE user_id = ${id}
      UNION ALL (SELECT to_timestamp(t / 1000.0) FROM reviews WHERE user_id = ${id} ORDER BY t DESC LIMIT 1)) seen)`;
}
