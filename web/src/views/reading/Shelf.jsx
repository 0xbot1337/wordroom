// The list of texts: a level, unread texts first, what has been read with its result.
import { BookOpenText, Check } from 'lucide-preact';
import { Chip, EmptyState, ErrorState, Skeleton, cx } from '../../components/index.js';
import { LEVELS, countLabel } from '../../lib/labels.js';
import { useAsync } from '../../lib/hooks.js';
import { progress, settings, theory } from '../../lib/store.js';
import { TextCover } from './TextCover.jsx';
import { fitOf, knownShare, shelfWords } from './known.js';
import { KINDS, TOPICS, minutesOf } from './library.js';
import { resultOf } from './results.js';

const TEXTS = ['текст', 'текста', 'текстов'];
const MINUTES = ['минута', 'минуты', 'минут'];
const QUESTIONS = ['вопрос', 'вопроса', 'вопросов'];

export function Shelf({ shelf, level, onLevel, onOpen, listen }) {
  const texts = (shelf.data?.texts ?? []).filter((t) => !level || t.level === level);
  const seen = (t) => (resultOf(theory.value, t.id) ? 1 : 0);
  const list = texts.map((t, i) => [t, i]).sort((a, b) => seen(a[0]) - seen(b[0]) || a[1] - b[1]).map(([t]) => t);
  const read = texts.filter(seen).length;
  // The words of the texts come with the files of the levels shown; the shelf does not wait for them.
  const files = shelf.data?.files ?? {};
  const wanted = (level ? [files[level]] : Object.values(files)).filter(Boolean);
  const words = useAsync(() => shelfWords(wanted).catch(() => null), [wanted.join()]);
  const shareOf = (t) => { const rows = words.data?.get(t.id); return rows ? knownShare(rows, progress.value, settings.value.level) : null; };
  return (
    <>
      <div class="desk-row reader-levels" role="group" aria-label="Уровень текста">
        {[...LEVELS, ''].map((l) => <button type="button" key={l} aria-pressed={level === l} onClick={() => onLevel(l)}>{l || 'Все'}</button>)}
      </div>
      {shelf.error && <ErrorState error={shelf.error} onRetry={shelf.reload} />}
      {shelf.loading && !shelf.data && <Skeleton lines={6} />}
      {shelf.data && !list.length && <EmptyState icon={BookOpenText} title="Текстов этого уровня пока нет" text="Выбери соседний уровень." />}
      {list.length > 0 && (
        <p class="shelf__count">{countLabel(list.length, TEXTS)}{read ? `, прочитано ${read}` : ''}.{words.data ? ' Знакомые слова: те, что ты уже учишь или знаешь, и слова уровней ниже твоего.' : ''}</p>
      )}
      <ul class="shelf" role="list">
        {list.map((t) => {
          const r = resultOf(theory.value, t.id);
          const share = shareOf(t);
          return (
            <li key={t.id}>
              <button type="button" class={cx('shelf__card', r && 'is-read')} onClick={() => onOpen(t.id)}>
                <TextCover topic={t.topic} />
                <span class="shelf__meta">
                  {!level && <Chip size="s">{t.level}</Chip>}
                  <span>{[KINDS[t.kind], TOPICS[t.topic]].filter(Boolean).join(' · ') || 'Короткий текст'}</span>
                </span>
                <strong lang="en">{t.title}</strong>
                {t.about && <span class="shelf__about">{t.about}</span>}
                {share != null && <span class="shelf__known">Знакомых слов около {share}%, {fitOf(share)}</span>}
                <span class="shelf__foot">
                  {r ? <span class="shelf__done"><Check aria-hidden="true" /> {listen ? 'Пройдено' : 'Прочитано'}, верно {r[0]} из {r[1]}</span>
                    : <span>{countLabel(minutesOf(t), MINUTES)} · {countLabel(t.questions, QUESTIONS)}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
