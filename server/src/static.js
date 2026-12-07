// Serves the built web app (web/dist) with cache headers and an SPA fallback for non-/api paths.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import fastifyStatic from '@fastify/static';

const YEAR_IMMUTABLE = 'public, max-age=31536000, immutable';
const MONTH = 'public, max-age=2592000';
const NO_CACHE = 'no-cache';

/** Cache-Control for a path relative to the dist root (forward slashes). */
export function cacheControlFor(rel) {
  if (rel.startsWith('assets/')) return YEAR_IMMUTABLE;
  if (rel === 'data/manifest.json') return NO_CACHE;
  if (/^data\/.+\.[A-Za-z0-9_-]{6,}\.json$/.test(rel)) return YEAR_IMMUTABLE; // content-hashed data files
  if (/^(audio|photos|music)\//.test(rel)) return MONTH;
  if (/^workbox-[A-Za-z0-9_-]{6,}\.js$/.test(rel)) return YEAR_IMMUTABLE;
  return NO_CACHE; // index.html, sw.js, manifest, icons, licenses: revalidate (ETag/Last-Modified)
}

export function hasWebDist(dir) {
  try {
    return statSync(dir).isDirectory() && existsSync(join(dir, 'index.html'));
  } catch {
    return false;
  }
}

/** sha256 sources of inline <script> blocks in index.html, so the CSP can allow exactly them. */
export function inlineScriptHashes(dir) {
  try {
    const html = readFileSync(join(dir, 'index.html'), 'utf8');
    const hashes = [];
    for (const m of html.matchAll(/<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi)) {
      if (/type\s*=\s*["']?application\/(ld\+)?json/i.test(m[0])) continue;
      if (!m[1].trim()) continue;
      hashes.push(`'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
    }
    return hashes;
  } catch {
    return [];
  }
}

/**
 * @param {import('fastify').FastifyInstance} app
 * @param {string} root absolute path of web/dist
 */
export async function registerStatic(app, root) {
  await app.register(fastifyStatic, {
    root,
    prefix: '/',
    wildcard: true,
    index: ['index.html'],
    cacheControl: false,
    etag: true,
    lastModified: true,
    preCompressed: true, // serves .br/.gz siblings when the build emits them
    dotfiles: 'ignore',
    setHeaders(reply, filePath) {
      const rel = relative(root, filePath).split(sep).join('/');
      reply.header('cache-control', cacheControlFor(rel));
    },
  });
}

/** True when a not-found request should get index.html (client-side route). */
export function wantsSpaFallback(request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;
  const path = request.url.split('?')[0];
  if (path === '/api' || path.startsWith('/api/')) return false;
  const last = path.slice(path.lastIndexOf('/') + 1);
  // A missing asset (has an extension) must 404, unless a browser navigates to it.
  return !last.includes('.') || String(request.headers.accept ?? '').includes('text/html');
}
