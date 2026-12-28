// The kit serves two courses: English (word help, rules of lib/writing-hints.js) and German (its own short list of rules).
import { createContext } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import { GlossText } from '../../components/index.js';
import { deviceVoices } from '../../lib/speech.js';
import { writingHints } from '../../lib/writing-hints.js';
import { germanHints } from '../../lib/writing-hints-de.js';

export const KitLang = createContext('en');
export const useLang = () => useContext(KitLang);
export const hintsFor = (lang, text, max) => (lang === 'de' ? germanHints(text, max) : writingHints(text, max));

/** A line of the language being learnt: words of English open their help. */
export function Line({ text, as: Tag = 'span', ...rest }) {
  const lang = useLang();
  return lang === 'en' ? <GlossText as={Tag} lang="en" text={text} focusable {...rest} /> : <Tag lang={lang} {...rest}>{text}</Tag>;
}

/** Voices of the device for the language: [{ lang, voice }], fresh after the browser has loaded them. */
export function useVoices() {
  const lang = useLang(), english = deviceVoices.value;
  const [list, set] = useState([]);
  useEffect(() => {
    if (lang === 'en' || !globalThis.speechSynthesis) return undefined;
    const read = () => set(speechSynthesis.getVoices().filter((v) => v.lang.replace('_', '-').toLowerCase().startsWith(lang)).map((voice) => ({ key: voice.voiceURI, name: voice.name, lang: voice.lang, voice })));
    read();
    speechSynthesis.addEventListener?.('voiceschanged', read);
    return () => speechSynthesis.removeEventListener?.('voiceschanged', read);
  }, [lang]);
  return lang === 'en' ? english : list;
}
