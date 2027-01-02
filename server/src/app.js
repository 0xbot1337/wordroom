// Builds the Fastify app. Used by src/index.js and by the tests (buildApp({config, pool, mailer})).
import compress from '@fastify/compress';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify from 'fastify';
import { constants as zlib } from 'node:zlib';
import { loadConfig } from './config.js';
import { createPool } from './db.js';
import { readToken } from './auth/session.js';
import { ApiError, toErrorResponse } from './errors.js';
import { rejectBadInput } from './input.js';
import { createLoginThrottle, rateLimitKey } from './limits.js';
import { createMailer } from './mailer.js';
import authRoutes from './routes/auth.js';
import healthRoutes from './routes/health.js';
import meRoutes from './routes/me.js';
import statsRoutes from './routes/stats.js';
import telegramRoutes from './routes/telegram.js';
import identityRoutes from './routes/identity.js';
import googleRoutes from './routes/google.js';
import administration from './routes/admin.js';
import community from './routes/community.js';
import reports from './routes/reports.js';
import visitRoutes from './routes/visits.js';
import syncRoutes from './routes/sync.js';
import partnerRoutes from './routes/partners.js';
import plusRoutes from './routes/plus.js';
import profileRoutes from './routes/profile.js';
import studentRoutes from './routes/students.js';
import homeworkRoutes from './routes/homework.js';
import groupRoutes from './routes/groups.js';
import wordRoutes from './routes/words.js';
import examBankRoutes from './routes/exam-bank.js';
import { hasWebDist, inlineScriptHashes, registerStatic, wantsSpaFallback } from './static.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const DEV_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/** Content-Security-Policy directives (ARCHITECTURE.md §5 security notes). */
export function cspDirectives(config, inlineHashes = []) {
  const connectSrc = ["'self'"];
  if (config.publicOrigin) connectSrc.push(config.publicOrigin);
  // The service worker keeps a copy of the Telegram SDK (web/vite.config.js): its fetch needs connect-src.
  connectSrc.push('https://telegram.org');
  const directives = {
    defaultSrc: ["'self'"],
    baseUri: ["'self'"],
    scriptSrc: ["'self'", 'https://telegram.org', ...inlineHashes],
    scriptSrcAttr: ["'none'"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", 'data:', 'blob:'],
    fontSrc: ["'self'", 'data:'],
    mediaSrc: ["'self'", 'data:', 'blob:'],
    connectSrc,
    workerSrc: ["'self'", 'blob:'],
    manifestSrc: ["'self'"],
    objectSrc: ["'none'"],
    formAction: ["'self'"],
    // Telegram Web (web.telegram.org) shows Mini Apps in an iframe.
    frameAncestors: ["'self'", 'https://web.telegram.org', 'https://*.telegram.org'],
  };
  // Only for a site served over https: on a plain-http deployment (docker compose on http://localhost) the
  // upgrade would point every subresource at an https:// address that does not answer.
  if (config.production && config.publicOrigin?.startsWith('https:')) directives.upgradeInsecureRequests = [];
  return directives;
}

/**
 * @param {{config?: ReturnType<typeof loadConfig>, pool?: import('pg').Pool, mailer?: object,
 *          logger?: boolean|object, onMail?: (msg: object) => void}} [options]
 */
export async function buildApp(options = {}) {
  const config = options.config ?? loadConfig();
  const app = Fastify({
    logger: options.logger ?? {
      level: config.logLevel,
      serializers: { req: req => ({ method:req.method, url:req.url?.split('?')[0], id:req.id }) },
      redact: {
        paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]', 'token', 'password'],
        censor: '[redacted]',
      },
    },
    // Every body except POST /api/sync (its own 8 MB limit) is a few hundred bytes.
    bodyLimit: 64 * 1024,
    // Fastify's default is no limit: a client trickling a body byte by byte would hold its socket forever
    // (slowloris) when no reverse proxy is in front. Two minutes fits an 8 MB sync on a slow phone link.
    requestTimeout: 120_000,
    trustProxy: config.trustProxy,
    routerOptions: { maxParamLength: 500 },
    return503OnClosing: true,
    // Malformed URLs (bad percent-encoding, over-long params) get the same `{error:{code,message}}` shape.
    frameworkErrors: (err, request, reply) => {
      const [status, body] = toErrorResponse(err);
      reply.code(status).send(body);
    },
  });

  const ownPool = !options.pool;
  // Timeouts keep one slow query or a waiting sync lock from holding a pool connection indefinitely.
  const pool = options.pool ?? createPool(config, { log: app.log, statementTimeoutMs: 30_000 });
  app.decorate('config', config);
  app.decorate('pg', pool);
  app.decorate('mailer', options.mailer ?? createMailer({ config, log: app.log, onSend: options.onMail }));
  app.decorate('fetchImpl', options.fetchImpl ?? fetch); // outgoing HTTP (Google, Telegram); replaced in tests
  app.decorate('loginThrottle', createLoginThrottle(config.loginThrottle));
  app.decorateRequest('user', null);
  app.decorateRequest('session', null);
  if (ownPool) app.addHook('onClose', async () => pool.end());

  // Only JSON bodies: a cross-site <form> cannot post text/plain into the API.
  app.removeContentTypeParser('text/plain');
  // An empty body with `Content-Type: application/json` (e.g. a bare POST /api/auth/logout) means "no body"
  // instead of a 400; everything else goes through Fastify's own parser (prototype-poisoning safe).
  const parseJson = app.getDefaultJsonParser('error', 'error');
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (request, body, done) => {
    if (body.trim() === '') return done(null, undefined);
    return parseJson(request, body, done);
  });

  app.setErrorHandler((err, request, reply) => {
    const [status, body] = toErrorResponse(err);
    if (status >= 500) {
      request.log.error({ err: { message: err.message, code: err.code, stack: err.stack } }, 'request failed');
    }
    reply.header('cache-control', 'no-store'); // even if the handler had set a public one before failing
    reply.code(status).send(body);
  });

  const webDist = hasWebDist(config.webDist) ? config.webDist : null;

  // Must come before @fastify/static so files are compressed too.
  await app.register(compress, {
    global: true,
    globalDecompression: false,
    threshold: 1024,
    encodings: ['br', 'gzip'],
    brotliOptions: { params: { [zlib.BROTLI_PARAM_QUALITY]: 4 } },
    zlibOptions: { level: 6 },
  });

  await app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: cspDirectives(config, webDist ? inlineScriptHashes(webDist) : []),
    },
    xFrameOptions: false, // framing is controlled by CSP frame-ancestors (Telegram Web needs it)
    crossOriginEmbedderPolicy: false,
    strictTransportSecurity: { maxAge: 31_536_000, includeSubDomains: false },
  });

  const trustedOrigins = new Set([...config.allowedOrigins, config.publicOrigin].filter(Boolean));
  const devOriginOk = (origin) => !config.production && DEV_ORIGIN.test(origin);
  // Copies of the site without a server post remarks here, always without credentials.
  const reportOrigins = new Set(config.reportOrigins);
  const reportFrom = (origin, request) => reportOrigins.has(origin) && request.url.split('?')[0] === '/api/reports';
  await app.register(cors, {
    delegator: (request, cb) => {
      const { origin } = request.headers;
      const trusted = Boolean(origin) && (trustedOrigins.has(origin) || devOriginOk(origin));
      cb(null, {
        origin: trusted || reportFrom(origin, request),
        credentials: trusted || !reportFrom(origin, request),
        methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
        allowedHeaders: ['Content-Type', 'Authorization'],
        maxAge: 600,
      });
    },
  });

  await app.register(cookie);

  await app.register(rateLimit, {
    global: true,
    max: config.rateLimit.global,
    timeWindow: config.rateLimit.timeWindow,
    // Static files (audio, data chunks during an offline download) are not limited; the API is. Decided by
    // the matched route, not the raw URL: the router decodes "/%61pi/auth/login" to the login route.
    allowList: (request) => !String(request.routeOptions?.url ?? '').startsWith('/api/'),
    keyGenerator: (request) => rateLimitKey(request.ip),
    errorResponseBuilder: () =>
      new ApiError(429, 'rate_limited', 'Слишком много запросов. Подожди минуту и попробуй снова.'),
  });

  // CSRF guard for state-changing requests (SameSite=Lax and the JSON-only body parser are the other layers).
  //  - A request with an Origin header must come from PUBLIC_URL, ALLOWED_ORIGINS or the request's own host
  //    (scheme ignored: behind a TLS proxy the server itself may see plain http). This also stops login CSRF.
  //  - A request without Origin that relies on the session cookie must show a Referer from one of those
  //    origins; with neither header it is refused. Bearer-token and anonymous requests without Origin pass:
  //    a browser cannot attach an Authorization header cross-site, and they carry no ambient credentials.
  const originAllowed = (origin, request) => {
    if (trustedOrigins.has(origin) || devOriginOk(origin)) return true;
    let host = null;
    try {
      host = new URL(origin).host;
    } catch {
      // "null" or garbage: not same-origin
    }
    return Boolean(host) && host === request.host;
  };
  const forbiddenOrigin = () => new ApiError(403, 'forbidden_origin', 'Запрос с другого сайта отклонён.');
  app.addHook('onRequest', async (request) => {
    if (SAFE_METHODS.has(request.method)) return;
    const origin = request.headers.origin;
    if (origin !== undefined) {
      if (originAllowed(origin, request)) return;
      if (reportFrom(origin, request) && !readToken(request)) return;
      throw forbiddenOrigin();
    }
    if (readToken(request)?.source !== 'cookie') return;
    let refererOrigin = null;
    try {
      refererOrigin = new URL(request.headers.referer).origin;
    } catch {
      // missing or not a URL
    }
    if (refererOrigin && originAllowed(refererOrigin, request)) return;
    throw forbiddenOrigin();
  });

  // API answers are per user and must not be stored by browsers or proxies unless a route says otherwise
  // (static files set their own Cache-Control).
  app.addHook('onSend', async (request, reply, payload) => {
    if (!reply.hasHeader('cache-control')) reply.header('cache-control', 'no-store');
    return payload;
  });

  // NUL characters, lone surrogates and absurd nesting would otherwise reach PostgreSQL and fail with a 500.
  app.addHook('preValidation', rejectBadInput);

  app.decorate('ownerDigest',config.production ? undefined : options.testOwnerDigest);
  await app.register(healthRoutes);
  await app.register(authRoutes);
  await app.register(meRoutes);
  await app.register(syncRoutes);
  await app.register(reports);
  await app.register(visitRoutes);
  await app.register(community);
  await app.register(administration);
  await app.register(plusRoutes);
  await app.register(partnerRoutes);
  await app.register(profileRoutes);
  await app.register(studentRoutes);
  await app.register(homeworkRoutes);
  await app.register(groupRoutes);
  await app.register(wordRoutes);
  await app.register(examBankRoutes);
  await app.register(statsRoutes);
  await app.register(identityRoutes);
  await app.register(googleRoutes);
  await app.register(telegramRoutes);

  if (webDist) await registerStatic(app, webDist);

  app.setNotFoundHandler(async (request, reply) => {
    if (webDist && wantsSpaFallback(request)) {
      reply.code(200);
      return reply.sendFile('index.html');
    }
    reply.code(404);
    return { error: { code: 'not_found', message: 'Не найдено.' } };
  });

  app.decorate('webDist', webDist);
  return app;
}
