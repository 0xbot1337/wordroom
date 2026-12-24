// A short list of the learner's words by their keys. Words lead to their pages, translations stay hidden like
// everywhere else until they are asked for.
import { Skeleton, Translation, WordLink } from '../../components/index.js';
import { useAsync } from '../../lib/hooks.js';
import { resolveItems } from '../../study/adapters.js';

export function WordList({ keys }) {
  const found = useAsync(() => (keys.length ? resolveItems(keys) : new Map()), [keys.join('|')]);
  if (found.error) return <p class="muted">Слова не загрузились. Проверь соединение и открой страницу ещё раз.</p>;
  if (!found.data) return found.slow ? <Skeleton lines={Math.min(4, keys.length)} /> : null;
  return (
    <ul class="cab-words">
      {keys.map((key) => found.data.get(key)).filter(Boolean).map((it) => (
        <li key={it.key}>
          {it.collection === 'words'
            ? <WordLink id={it.id} lang="en">{it.en}</WordLink>
            : <span class="word" lang="en">{it.en}</span>}
          <Translation text={it.ru} />
        </li>
      ))}
    </ul>
  );
}
