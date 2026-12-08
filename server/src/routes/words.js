// /api/words — dictionary lookup (pg_trgm on en and ru).
import { hasTrigrams } from '../db.js';
import { errors } from '../errors.js';

const rowSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    en: { type: 'string' },
    ru: { type: ['string', 'null'] },
    level: { type: ['string', 'null'] },
    pos: { type: ['string', 'null'] },
  },
};

const escapeLike = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
// Dictionary answers are the same for everyone and change only when the dictionary is re-seeded.
const PUBLIC_CACHE = 'public, max-age=3600';

// Candidates come from separate index-friendly branches (GIN trigram indexes on en and ru), then get ranked:
// exact headword > exact Russian alternative > headword prefix > Russian word prefix > fuzzy (trigram) match.
// Inside the exact/prefix tiers more frequent words come first; fuzzy matches are ordered by similarity.
const SEARCH_SQL = `
WITH candidates AS (
  SELECT id FROM words WHERE en ILIKE $2
  UNION SELECT id FROM words WHERE ru ILIKE $2 OR ru ILIKE $3 OR ru ILIKE $4
  UNION SELECT id FROM words WHERE en % $1
  UNION SELECT id FROM words WHERE $1 <% ru
), ranked AS (
  SELECT w.id, w.en, w.ru, w.level, w.pos, w.rank,
         CASE WHEN lower(w.en) = $1 THEN 4
              WHEN $1 = ANY (regexp_split_to_array(lower(coalesce(w.ru, '')), '\\s*[;,]\\s*')) THEN 3
              WHEN w.en ILIKE $2 THEN 2
              WHEN w.ru ILIKE $2 OR w.ru ILIKE $3 OR w.ru ILIKE $4 THEN 1
              ELSE 0 END AS tier,
         GREATEST(similarity(w.en, $1), word_similarity($1, coalesce(w.ru, ''))) AS sim
    FROM words w JOIN candidates c USING (id)
)
SELECT id, en, ru, level, pos FROM ranked
 ORDER BY tier DESC, CASE WHEN tier > 0 THEN rank END ASC NULLS LAST, sim DESC, rank ASC NULLS LAST, length(en), en
 LIMIT $5`;

// Same ranking without pg_trgm (hosting without contrib extensions): prefix and substring matches only.
const PLAIN_SEARCH_SQL = `
WITH candidates AS (
  SELECT id FROM words WHERE en ILIKE $2
  UNION SELECT id FROM words WHERE ru ILIKE $2 OR ru ILIKE $3 OR ru ILIKE $4
  UNION (SELECT id FROM words WHERE en ILIKE '%' || $2 OR ru ILIKE '%' || $2 ORDER BY rank ASC NULLS LAST LIMIT 200)
), ranked AS (
  SELECT w.id, w.en, w.ru, w.level, w.pos, w.rank,
         CASE WHEN lower(w.en) = $1 THEN 4
              WHEN $1 = ANY (regexp_split_to_array(lower(coalesce(w.ru, '')), '\\s*[;,]\\s*')) THEN 3
              WHEN w.en ILIKE $2 THEN 2
              WHEN w.ru ILIKE $2 OR w.ru ILIKE $3 OR w.ru ILIKE $4 THEN 1
              ELSE 0 END AS tier
    FROM words w JOIN candidates c USING (id)
)
SELECT id, en, ru, level, pos FROM ranked
 ORDER BY tier DESC, rank ASC NULLS LAST, length(en), en
 LIMIT $5`;

/** @param {import('fastify').FastifyInstance} app */
export default async function wordRoutes(app) {
  let trigrams = null; // Promise<boolean>, resolved once per process
  app.get(
    '/api/words/search',
    {
      schema: {
        querystring: {
          type: 'object',
          required: ['q'],
          properties: {
            q: { type: 'string', maxLength: 100 },
            limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
          },
        },
        response: { 200: { type: 'object', properties: { rows: { type: 'array', items: rowSchema } } } },
      },
    },
    async (request, reply) => {
      const q = request.query.q.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
      if (!q) return { rows: [] };
      const prefix = `${escapeLike(q)}%`;
      trigrams ??= hasTrigrams(app.pg).catch((err) => { trigrams = null; throw err; });
      const sql = (await trigrams) ? SEARCH_SQL : PLAIN_SEARCH_SQL;
      const { rows } = await app.pg.query(sql, [
        q,
        prefix, // en / ru starts with q
        `%; ${prefix}`, // a later Russian alternative starts with q ("улучшать; улучшаться")
        `%, ${prefix}`,
        request.query.limit ?? 20,
      ]);
      reply.header('cache-control', PUBLIC_CACHE); // only on success: an error must not be cached
      return { rows };
    },
  );

  app.get(
    '/api/words/:id',
    {
      schema: {
        params: { type: 'object', required: ['id'], properties: { id: { type: 'string', minLength: 1, maxLength: 300 } } },
      },
    },
    async (request, reply) => {
      const { rows } = await app.pg.query(
        'SELECT id, en, level, pos, ru, ipa, rank, topic, audio, ex, details FROM words WHERE id = $1',
        [request.params.id],
      );
      if (!rows[0]) throw errors.notFound('Слово не найдено.');
      reply.header('cache-control', PUBLIC_CACHE);
      const w = rows[0];
      const out = {};
      for (const [k, v] of Object.entries(w)) if (v !== null) out[k] = v;
      return out;
    },
  );
}
