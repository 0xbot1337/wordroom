// «Слова из текста» after the questions: the words worth keeping, each with its sentence, one tap to the lesson.
import { findLemma } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { VocabBlock } from '../speaking/SpeakBlocks.jsx';
import '../speaking/speaking.css';
import { sentenceWith } from './library.js';

export function TextWords({ item }) {
  const rows = useAsync(async () => {
    const found = await Promise.all((item.words ?? []).map((w) => findLemma(w).catch(() => null)));
    return found.filter(Boolean).map((r) => ({ en: r.en, ru: r.ru, ex: sentenceWith(item.paragraphs, r.en) }));
  }, [item.id]);
  if (!rows.data?.length) return null;
  return <section class="reader-words"><VocabBlock block={{ title: 'Слова из текста', items: rows.data }} /></section>;
}
