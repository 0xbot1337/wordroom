// Pure form rules for the account forms. Messages say what is wrong and how to fix it
// (DESIGN.md §8). The server checks the same rules again (server/src/auth/password.js).

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 256;
export const NAME_MAX = 80;

// Same idea as the server's emailSchema: something@something.something, no spaces.
const EMAIL_RE = /^[^\s@<>()[\]\,;:"]+@[^\s@<>()[\]\,;:"]+\.[^\s@<>()[\]\,;:"]+$/;

export function emailError(email) {
  const v = String(email ?? '').trim();
  if (!v) return 'Введи почту.';
  if (v.length > 254 || !EMAIL_RE.test(v)) return 'Похоже, в адресе опечатка. Пример: name@example.com';
  return '';
}

/** mode 'login' only checks that something was typed; 'new' checks the length policy. */
export function passwordError(password, mode = 'new') {
  const v = String(password ?? '');
  if (!v) return 'Введи пароль.';
  if (mode === 'login') return '';
  if (v.length < PASSWORD_MIN) return `Пароль слишком короткий: нужно хотя бы ${PASSWORD_MIN} символов.`;
  if (v.length > PASSWORD_MAX) return `Пароль слишком длинный: не больше ${PASSWORD_MAX} символов.`;
  return '';
}

export function codeError(code) {
  const v = String(code ?? '').replace(/\s+/g, '');
  if (!v) return 'Введи код из 6 цифр.';
  if (!/^\d{6}$/.test(v)) return 'Код — это 6 цифр.';
  return '';
}

export function nameError(name) {
  return Array.from(String(name ?? '').trim()).length > NAME_MAX ? `Имя длиннее ${NAME_MAX} символов. Сократи его.` : '';
}

/** { field: message } for a form; empty object when valid. */
export function validate(kind, values) {
  const e = {};
  const set = (k, msg) => { if (msg) e[k] = msg; };
  if (kind === 'login') {
    set('email', emailError(values.email));
    set('password', passwordError(values.password, 'login'));
  } else if (kind === 'register') {
    set('name', nameError(values.name));
    set('email', emailError(values.email));
    set('password', passwordError(values.password, 'new'));
  } else if (kind === 'code') {
    set('code', codeError(values.code));
  } else if (kind === 'forgot') {
    set('email', emailError(values.email));
  } else if (kind === 'reset') {
    set('password', passwordError(values.password, 'new'));
  } else if (kind === 'change') {
    if (values.needCurrent) set('currentPassword', passwordError(values.currentPassword, 'login'));
    set('newPassword', passwordError(values.newPassword, 'new'));
    if (!e.newPassword && values.needCurrent && values.newPassword === values.currentPassword) {
      e.newPassword = 'Новый пароль совпадает с текущим. Придумай другой.';
    }
  }
  return e;
}

/**
 * Maps an ApiError to { field, message } so the message can sit next to the right input.
 * Unknown errors go to the form-level message (field null).
 */
export function apiFieldError(err) {
  const message = err?.message || 'Не получилось. Попробуй ещё раз.';
  switch (err?.code) {
    case 'email_taken': return { field: 'email', message };
    case 'weak_password': return { field: 'password', message };
    case 'wrong_password': return { field: 'currentPassword', message };
    case 'code_wrong':
    case 'code_invalid':
    case 'code_pending': return { field: 'code', message };
    default: return { field: null, message };
  }
}
