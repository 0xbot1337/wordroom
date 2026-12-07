// WordDetails in a Sheet (bottom sheet on phones, side panel on wider screens).
// Related words open inside the same sheet with a «Назад» step, so a running session is never left.
import { useEffect, useState } from 'preact/hooks';
import { ChevronLeft } from 'lucide-preact';
import { Sheet } from '../components/index.js';
import { WordDetails } from './WordDetails.jsx';
import { keyOf, parseKey } from './adapters.js';

/**
 * Props:
 *   open, onClose
 *   item?: StudyItem — or collection + id
 *   pageLink: show «Открыть страницу слова» (false inside sessions)
 */
export function WordSheet({ open, onClose, item = null, collection = 'words', id = null, pageLink = true }) {
  const rootKey = item?.key ?? (id ? keyOf(collection, id) : null);
  const [stack, setStack] = useState([]); // keys opened from links, on top of the root
  useEffect(() => { setStack([]); }, [rootKey, open]);
  const topKey = stack[stack.length - 1] ?? rootKey;
  const top = topKey ? parseKey(topKey) : null;
  const isRoot = stack.length === 0;
  const push = (key) => setStack((s) => (s[s.length - 1] === key || key === rootKey ? s : [...s, key]));
  const title = isRoot && item ? item.en : 'Слово';
  return (
    <Sheet open={open && Boolean(rootKey)} onClose={onClose} title={title} side="auto" class="word-sheet">
      {!isRoot && (
        <button type="button" class="btn btn--ghost btn--m word-sheet__back" onClick={() => setStack((s) => s.slice(0, -1))}>
          <ChevronLeft class="btn__icon" aria-hidden="true" />
          <span class="btn__label">Назад</span>
        </button>
      )}
      {top && (
        <WordDetails
          key={topKey}
          item={isRoot ? item : null}
          collection={top.c}
          id={top.id}
          variant="sheet"
          pageLink={pageLink}
          onOpenWord={(wid) => push(keyOf('words', wid))}
          onOpenItem={(key) => push(key)}
        />
      )}
    </Sheet>
  );
}
