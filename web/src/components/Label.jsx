import { label } from '../lib/immersion.js';

/** A short label in the language of immersion; the Russian text is in the hint. Anything but a known string is left as it is. */
export function Label({ children }) {
  const l = label(children);
  return l.lang ? <span lang={l.lang} title={l.title}>{l.text}</span> : l.text;
}
