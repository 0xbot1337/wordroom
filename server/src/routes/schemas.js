// Shared JSON schemas.

// One character of an address: no spaces, no control characters and none of the characters that mean
// something in mail headers or SMTP commands (<>()[]\,;:"), so an address cannot inject into
// `To: <...>` / `RCPT TO:<...>`.
const EMAIL_CHAR = String.raw`[^\s@<>()\[\]\\,;:"\u0000-\u001f\u007f]`;
export const emailSchema = {
  type: 'string',
  minLength: 3,
  maxLength: 254,
  pattern: String.raw`^\s*${EMAIL_CHAR}+@${EMAIL_CHAR}+\.${EMAIL_CHAR}+\s*$`,
};
// Length policy is checked in the handler (passwordProblem) to give a precise Russian message.
export const passwordSchema = { type: 'string', minLength: 1, maxLength: 256 };
export const nameSchema = { type: 'string', maxLength: 80 };

export const userSchema = {
  type: 'object',
  properties: {
    id: { type: 'integer' },
    email: { type: ['string', 'null'] },
    emailVerified: { type: 'boolean' },
    admin: { type: 'boolean' },
    name: { type: 'string' },
    telegram: {
      type: ['object', 'null'],
      properties: { id: { type: 'integer' }, username: { type: ['string', 'null'] } },
    },
    google: { type: 'boolean' },
    hasPassword: { type: 'boolean' },
    avatar: { type: ['string', 'null'] },
    createdAt: { type: 'string' },
  },
};

export const okSchema = { type: 'object', properties: { ok: { type: 'boolean' } } };
export const userResponse = { type: 'object', properties: { user: userSchema } };
export const sessionResponse = { type: 'object', properties: { user: userSchema, token: { type: 'string' } } };

export const normalizeEmail = (email) => String(email).trim().toLowerCase();
export const cleanName = (name) => {
  const clean = String(name ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Cut by code point, so an emoji at the limit is not split into a lone surrogate.
  return Array.from(clean).slice(0, 80).join('').trim();
};
