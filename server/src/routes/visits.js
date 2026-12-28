// Visits of a signed-in learner: time, device, browser, screen, language, time zone and IP address, for the page
// «Статистика» and the results of the month. Only the learner sees them here.
//   POST /api/visits  { app, screen, lang, tz }   the web app sends it when it opens
//   GET  /api/visits                               → { visits, devices, days }
import { requireAuth } from '../auth/session.js';
import { validTimeZone } from '../daily-bot.js';
import { withTransaction } from '../db.js';

const SAME_VISIT = '30 minutes';
export const KEEP_IP_DAYS = 90;
export const KEEP_VISIT_DAYS = 400;

const first = (ua, list) => list.find(([, re]) => re.test(ua))?.[0] ?? '';
/** { device, os, browser } of a User-Agent string: only the names, no versions. */
export function parseAgent(value) {
  const ua = String(value ?? '');
  const os = first(ua, [['iOS', /iPhone|iPad|iPod/], ['Android', /Android/], ['Windows', /Windows/], ['ChromeOS', /CrOS/], ['macOS', /Mac OS X|Macintosh/], ['Linux', /Linux/]]);
  const device = /iPad|Tablet/i.test(ua) || (os === 'Android' && !/Mobile/.test(ua)) ? 'Планшет' : /Mobile|iPhone|iPod/.test(ua) ? 'Телефон' : os ? 'Компьютер' : '';
  const browser = first(ua, [['Яндекс Браузер', /YaBrowser/], ['Opera', /OPR\/|Opera/], ['Edge', /Edg(e|A|iOS)?\//], ['Samsung Internet', /SamsungBrowser/], ['Firefox', /Firefox|FxiOS/], ['Chrome', /Chrome|CriOS/], ['Safari', /Safari/]]);
  return { device, os, browser };
}

export async function cleanupVisits(db) {
  await db.query('UPDATE visits SET ip = NULL WHERE ip IS NOT NULL AND last_at < now() - make_interval(days => $1)', [KEEP_IP_DAYS]);
  return (await db.query('DELETE FROM visits WHERE last_at < now() - make_interval(days => $1)', [KEEP_VISIT_DAYS])).rowCount;
}

export default async function visitRoutes(app) {
  const authenticate = requireAuth(app);
  const text = (maxLength) => ({ type: 'string', maxLength });
  app.post('/api/visits', {
    preParsing: authenticate, bodyLimit: 2048, config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    schema: { body: { type: 'object', additionalProperties: false, properties: { app: { enum: ['browser', 'pwa', 'telegram'] }, screen: { type: 'string', pattern: '^\\d{2,5}x\\d{2,5}$' }, lang: text(35), tz: text(64) } } },
  }, async (request) => {
    const { app: kind = 'browser', screen = '', lang = '', tz = '' } = request.body;
    const { device, os, browser } = parseAgent(request.headers['user-agent']);
    const zone = validTimeZone(tz) ? tz : '';
    const row = [request.user.id, request.ip, device, os, browser, kind];
    await withTransaction(app.pg, async (db) => {
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`visit:${request.user.id}`]);
      const { rowCount } = await db.query(
        `UPDATE visits SET last_at = now(), hits = hits + 1 WHERE id = (SELECT id FROM visits WHERE user_id = $1 AND ip = $2 AND device = $3
           AND os = $4 AND browser = $5 AND app = $6 AND last_at > now() - interval '${SAME_VISIT}' ORDER BY id DESC LIMIT 1)`, row);
      if (!rowCount) await db.query('INSERT INTO visits (user_id, ip, device, os, browser, app, screen, lang, tz) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [...row, screen, lang.replace(/[^\w-]/g, ''), zone]);
    });
    return { ok: true };
  });
  app.get('/api/visits', { preParsing: authenticate }, async (request) => {
    const id = [request.user.id];
    const [{ rows: visits }, { rows: devices }, { rows: [total] }] = await Promise.all([
      app.pg.query('SELECT started_at AS "at", last_at AS "last", hits, ip, device, os, browser, app, screen, lang, tz FROM visits WHERE user_id = $1 ORDER BY id DESC LIMIT 30', id),
      app.pg.query('SELECT device, os, browser, app, count(*)::int AS n, max(last_at) AS "last" FROM visits WHERE user_id = $1 GROUP BY 1,2,3,4 ORDER BY n DESC LIMIT 12', id),
      app.pg.query('SELECT count(*)::int AS n, count(DISTINCT ip)::int AS ips FROM visits WHERE user_id = $1', id),
    ]);
    return { visits, devices, total: total.n, ips: total.ips, keepIpDays: KEEP_IP_DAYS };
  });
}
