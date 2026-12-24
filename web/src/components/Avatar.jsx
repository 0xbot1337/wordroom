// Learner's avatar: a built-in picture ('set:<id>'), an uploaded photo ('photo:<version>') or the first letter
// of the name. The value comes with the user object (server: routes/profile.js).
//   <Avatar user={user} />                 size: 's' (navigation) | 'm' | 'l' (cabinet)
//   <Avatar value="set:fox" size="m" />
// Decorative: the name stands next to it, so it is hidden from screen readers.
import { useEffect } from 'preact/hooks';
import { signal } from '@preact/signals';
import { auth } from '../lib/store.js';
import { apiUrl } from '../lib/api.js';
import { cx } from './cx.js';
import './avatar.css';

// ---------------------------------------------------------------- built-in pictures
// Drawn on a 48 × 48 disc. Fills are classes of avatar.css, so every colour is a token.
const eyes = (x1, x2, y, r = 1.7) => (
  <>
    <circle class="av-night" cx={x1} cy={y} r={r} />
    <circle class="av-night" cx={x2} cy={y} r={r} />
  </>
);

const ART = {
  fox: ['av-soft', <>
    <path class="av-orange" d="M10 11 19 17h10l9-6-1 16c-1 8-7 11-13 14-6-3-12-6-13-14Z" />
    <path class="av-light" d="M11 27c5-1 10 3 13 14-6-3-12-6-13-14Zm26 0c-5-1-10 3-13 14 6-3 12-6 13-14Z" />
    {eyes(18.5, 29.5, 25)}
    <circle class="av-night" cx="24" cy="38.6" r="2.4" />
  </>],
  owl: ['av-night', <>
    <path class="av-brown" d="M12 12c4 0 7 1 9 3h6c2-2 5-3 9-3v16c0 8-5 13-12 13s-12-5-12-13Z" />
    <circle class="av-light" cx="18.5" cy="23" r="5.6" />
    <circle class="av-light" cx="29.5" cy="23" r="5.6" />
    {eyes(18.5, 29.5, 23, 2.6)}
    <path class="av-gold" d="m21.6 27.5 2.4 5 2.4-5Z" />
    <path class="av-line-light" d="M19 35.5c1.6 1.4 3.4 1.4 5 0 1.6 1.4 3.4 1.4 5 0" />
  </>],
  cat: ['av-teal', <>
    <path class="av-light" d="M12 10l8 6.5h8L36 10l1.5 16.5C37.5 34 31.5 39 24 39s-13.5-5-13.5-12.5Z" />
    {eyes(18.6, 29.4, 25.5)}
    <path class="av-orange" d="M22 30h4l-2 2.4Z" />
    <path class="av-line-dark" d="M24 32.4c-.8 2-3 2.2-4.2 1.2M24 32.4c.8 2 3 2.2 4.2 1.2M8.5 28l5.5.8M8.8 32.5l5.4-1M39.5 28l-5.5.8M39.2 32.5l-5.4-1" />
  </>],
  bear: ['av-gold', <>
    <circle class="av-brown" cx="14" cy="15" r="5" />
    <circle class="av-brown" cx="34" cy="15" r="5" />
    <circle class="av-brown" cx="24" cy="26" r="14" />
    <ellipse class="av-light" cx="24" cy="31" rx="6.5" ry="5.2" />
    {eyes(18.5, 29.5, 23.5)}
    <ellipse class="av-night" cx="24" cy="29" rx="2.5" ry="1.8" />
    <path class="av-line-dark" d="M24 30.8v2.2M21.5 33.8c1.5 1 3.5 1 5 0" />
  </>],
  whale: ['av-soft', <>
    <path class="av-blue" d="M7 28c0-8 7-12 15-12 9 0 14 5 15 11 2-1 3-3 3-6 3 1 4 5 2 9-2 5-8 8-17 8-11 0-18-3-18-10Z" />
    <path class="av-light" d="M8.5 32C15 34 23 34 29 32.5c-2 3.5-5 5-10 5-5.5 0-9-2-10.5-5.5Z" />
    <circle class="av-night" cx="14" cy="26.5" r="1.6" />
    <path class="av-line-blue" d="M20 13c0-3-2-4-4-4M20 13c0-3 2-4 4-4M20 13v2" />
  </>],
  rabbit: ['av-green', <>
    <path class="av-light" d="M15.5 20C13 13 13.5 6 17 6s5.5 6 5 13Zm17 0C35 13 34.5 6 31 6s-5.5 6-5 13Z" />
    <circle class="av-light" cx="24" cy="28.5" r="12" />
    <path class="av-line-orange" d="M17.3 10c-.6 2.6-.2 5 .6 7.5M30.7 10c.6 2.6.2 5-.6 7.5" />
    {eyes(19, 29, 27)}
    <path class="av-orange" d="M22.2 31h3.6L24 33.2Z" />
    <path class="av-line-dark" d="M24 33.2v2.3" />
  </>],
  penguin: ['av-sky', <>
    <path class="av-night" d="M24 8c8 0 12 6 12 15v13c0 5-4 8-12 8s-12-3-12-8V23c0-9 4-15 12-15Z" />
    <path class="av-light" d="M24 21c-2-4-8-4-8 2 0 4 1 6 1 10s2 8 7 8 7-4 7-8 1-6 1-10c0-6-6-6-8-2Z" />
    {eyes(20, 28, 23)}
    <path class="av-gold" d="M21 26.5h6L24 30.5Z" />
  </>],
  hedgehog: ['av-soft', <>
    <path class="av-brown" d="m8 33 2-4-2.5-3.5 4-1.5-1-4.5 4.5.5 1-4.5 4 2.5 2.5-4 3 3.5 4-2.5.5 4.5 4.5.5c2 3 3 7 2 13Z" />
    <path class="av-gold" d="M27 23c5 0 8 2 10 5l5 3.5c0 2-1 2.5-3 2.5H26c-3-3-3-8 1-11Z" />
    <circle class="av-night" cx="33" cy="28" r="1.6" />
    <circle class="av-night" cx="41.5" cy="31" r="1.7" />
    <path class="av-line-dark" d="M15 35.5h4M27 35.5h4" />
  </>],
  mountain: ['av-sky', <>
    <circle class="av-gold" cx="34" cy="14" r="4.5" />
    <path class="av-navy" d="M2 40 19 15l17 25v8H2Z" />
    <path class="av-blue" d="m22 40 11-15 14 17v6H22Z" />
    <path class="av-light" d="m19 15 5.5 8-3 2.5-2.5-2-3 2.5-2.7-2.5Z" />
  </>],
  boat: ['av-soft', <>
    <path class="av-orange" d="M23 9v20H10c1-9 6-17 13-20Z" />
    <path class="av-gold" d="M26 14c6 3 10 9 11 15H26Z" />
    <path class="av-navy" d="M9 32h30c-1 5-4 8-8 8H17c-4 0-7-3-8-8Z" />
    <path class="av-blue" d="M0 38c4 0 4 2 8 2s4-2 8-2 4 2 8 2 4-2 8-2 4 2 8 2 4-2 8-2v10H0Z" />
  </>],
  moon: ['av-night', <>
    <path class="av-gold" d="M29 9a16 16 0 1 0 10 23A14 14 0 0 1 29 9Z" />
    <path class="av-light" d="m35 13 1.2 2.8L39 17l-2.8 1.2L35 21l-1.2-2.8L31 17l2.8-1.2Zm5 9 .8 1.7 1.7.8-1.7.8-.8 1.7-.8-1.7-1.7-.8 1.7-.8Z" />
  </>],
  sun: ['av-sky', <>
    <path class="av-line-gold" d="M24 7v4M24 37v4M7 24h4M37 24h4M12 12l2.8 2.8M33.2 33.2 36 36M12 36l2.8-2.8M33.2 14.8 36 12" />
    <circle class="av-gold" cx="24" cy="24" r="9.5" />
    {eyes(20.8, 27.2, 23, 1.3)}
    <path class="av-line-dark" d="M20.5 26.5c1.8 2.2 5.2 2.2 7 0" />
  </>],
  leaf: ['av-green', <>
    <path class="av-light" d="M37 10c2 14-4 25-16 25-6 0-9-4-9-9 0-10 11-15 25-16Z" />
    <path class="av-line-green" d="M10 40c3-9 10-17 20-22M19 27v-6M19 27h7" />
  </>],
  cactus: ['av-soft', <>
    <path class="av-green" d="M20 34V14a4 4 0 0 1 8 0v9h2.5v-4a2.8 2.8 0 0 1 5.6 0v5.5c0 2.5-1.5 4-4 4H28V34Zm0-3h-4c-2.6 0-4-1.5-4-4v-4.5a2.7 2.7 0 0 1 5.4 0V25H20Z" />
    <path class="av-orange" d="M14 33h20l-2 9H16Z" />
    <path class="av-line-light" d="M24 14v3M24 21v3M24 28v2.5" />
  </>],
  book: ['av-navy', <>
    <path class="av-light" d="M24 16c-4-3-9-4-14-3v20c5-1 10 0 14 3 4-3 9-4 14-3V13c-5-1-10 0-14 3Z" />
    <path class="av-line-blue" d="M14 19c2.3-.2 4.3.2 6 1M14 24c2.3-.2 4.3.2 6 1M34 19c-2.3-.2-4.3.2-6 1M34 24c-2.3-.2-4.3.2-6 1" />
    <path class="av-line-dark" d="M24 16v20" />
  </>],
  rocket: ['av-night', <>
    <path class="av-orange" d="M18 27c-5 1-7 5-7 10l7-3Zm12 0c5 1 7 5 7 10l-7-3Z" />
    <path class="av-gold" d="M20.5 35h7c0 3-1.5 6-3.5 8-2-2-3.5-5-3.5-8Z" />
    <path class="av-light" d="M24 6c6 5 8 11 8 18 0 4-1 8-2.5 11h-11C17 32 16 28 16 24c0-7 2-13 8-18Z" />
    <circle class="av-blue" cx="24" cy="21" r="4" />
  </>],
};

/** Built-in avatars in display order: [{ id, label }]. */
export const AVATARS = [
  ['fox', 'Лиса'], ['owl', 'Сова'], ['cat', 'Кот'], ['bear', 'Медведь'], ['rabbit', 'Заяц'], ['penguin', 'Пингвин'],
  ['hedgehog', 'Ёж'], ['whale', 'Кит'], ['book', 'Книга'], ['rocket', 'Ракета'], ['mountain', 'Горы'], ['boat', 'Парусник'],
  ['sun', 'Солнце'], ['moon', 'Луна'], ['leaf', 'Лист'], ['cactus', 'Кактус'],
].map(([id, label]) => ({ id, label }));

// ---------------------------------------------------------------- uploaded picture
// Loaded with the session (Bearer or cookie) instead of <img src>, which cannot send a token; one picture is
// kept for the whole page. The server answers with a private cache, so a reload costs nothing.
const held = signal({ key: null, url: null });
const photoKey = (user) => `${user.id}:${user.avatar}`;

/** Shows `blob` as the user's picture (also right after an upload, without asking the server). */
export function showPhoto(user, blob) {
  if (held.peek().url) URL.revokeObjectURL(held.peek().url);
  held.value = { key: photoKey(user), url: blob ? URL.createObjectURL(blob) : null };
}

async function loadPhoto(user) {
  const key = photoKey(user);
  if (held.peek().key === key) return;
  held.value = { key, url: null };
  const token = auth.peek()?.token;
  const version = user.avatar.slice('photo:'.length);
  try {
    const res = await fetch(apiUrl(`/api/profile/avatar/${user.id}?v=${version}`), {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const blob = res.ok ? await res.blob() : null;
    if (blob?.type.startsWith('image/') && held.peek().key === key) showPhoto(user, blob);
    else if (!res.ok && res.status !== 404) throw new Error(String(res.status));
  } catch {
    if (held.peek().key === key) held.value = { key: null, url: null }; // offline: the letter now, another try at the next mount
  }
}

function Photo({ user, letter }) {
  const key = photoKey(user);
  useEffect(() => { loadPhoto(user); }, [key]);
  const { key: shown, url } = held.value;
  return shown === key && url ? <img class="avatar__img" src={url} alt="" /> : letter;
}

// ---------------------------------------------------------------- component
/** First letter of the name or of the e-mail. */
export const initialOf = (name, email) => (Array.from(String(name || email || '?').trim())[0] || '?').toUpperCase();

export function Avatar({ user = null, value = user?.avatar ?? null, size = 'm', class: className }) {
  const letter = <span class="avatar__letter">{initialOf(user?.name, user?.email)}</span>;
  const art = typeof value === 'string' && value.startsWith('set:') && Object.hasOwn(ART, value.slice(4)) ? ART[value.slice(4)] : null;
  let content = letter;
  if (art) {
    content = <svg class="avatar__art" viewBox="0 0 48 48" focusable="false"><rect class={art[0]} width="48" height="48" />{art[1]}</svg>;
  } else if (typeof value === 'string' && value.startsWith('photo:') && user?.id && value === user.avatar) {
    content = <Photo user={user} letter={letter} />;
  }
  return <span class={cx('avatar', `avatar--${size}`, className)} aria-hidden="true">{content}</span>;
}
