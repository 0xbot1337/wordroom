// Request input hygiene that JSON Schema cannot express.
//
// PostgreSQL rejects U+0000 in text and jsonb, and jsonb rejects lone UTF-16 surrogates ("\ud800"), so such
// strings used to reach the database and fail with a 500 — and a client with such a value in its store would
// retry the same failing sync forever. Very deep nesting is refused too: nothing the app stores is deeper than
// a few levels, and PostgreSQL's jsonb parser has a stack-depth limit.
import { ApiError } from './errors.js';

export const MAX_JSON_DEPTH = 32;

/**
 * Walks a parsed JSON value (iteratively, so hostile nesting cannot overflow the stack).
 * @returns {null | 'nul' | 'surrogate' | 'depth'}
 */
export function inputProblem(value, maxDepth = MAX_JSON_DEPTH) {
  const stack = [value];
  const depths = [0];
  while (stack.length) {
    const v = stack.pop();
    const depth = depths.pop();
    if (typeof v === 'string') {
      const p = stringProblem(v);
      if (p) return p;
      continue;
    }
    if (v === null || typeof v !== 'object') continue;
    if (depth >= maxDepth) return 'depth';
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) {
        stack.push(v[i]);
        depths.push(depth + 1);
      }
    } else {
      for (const k of Object.keys(v)) {
        const p = stringProblem(k);
        if (p) return p;
        stack.push(v[k]);
        depths.push(depth + 1);
      }
    }
  }
  return null;
}

function stringProblem(s) {
  if (s.includes('\u0000')) return 'nul';
  if (!s.isWellFormed()) return 'surrogate';
  return null;
}

const MESSAGES = {
  nul: 'В запросе есть недопустимый символ (U+0000). Убери его из текста и попробуй снова.',
  surrogate: 'В запросе есть повреждённый символ Юникода. Перепечатай текст и попробуй снова.',
  depth: 'Слишком глубокая вложенность данных в запросе.',
};

/** preValidation hook: rejects bad strings in params, query and body with 400 invalid_request. */
export async function rejectBadInput(request) {
  for (const part of [request.params, request.query, request.body]) {
    if (part === undefined || part === null) continue;
    const problem = inputProblem(part);
    if (problem) throw new ApiError(400, 'invalid_request', MESSAGES[problem]);
  }
}
