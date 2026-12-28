// First look at a new word (ARCHITECTURE §4: introduce → «Уже знаю» or learn).
import { useEffect, useRef, useState } from 'preact/hooks';
import { useHotkeys } from '../lib/hotkeys.js';
import { settings } from '../lib/store.js';
import { play } from '../lib/speech.js';
import { AudioButton, GlossText, Kbd, Translation } from '../components/index.js';
import { FitText, ExerciseFrame, Headword, Ipa, ItemMeta, WordAudio, useStepClock, useStepFocus } from './parts.jsx';
import { mainRu, otherRu } from './text.js';

/** First sense definition in English (≤ 160 chars by the data contract). */
export function definitionOf(item, details) {
  const senses = details?.senses ?? [];
  const same = senses.find((s) => s.def && (!item?.pos || s.pos === item.pos));
  return (same ?? senses.find((s) => s.def))?.def ?? '';
}

/** Up to `n` examples: the item's own first, then the dictionary's (deduplicated). */
export function examplesFor(item, details, n = 2) {
  const out = [];
  const seen = new Set();
  const push = (en, ru) => {
    if (!en || seen.has(en) || out.length >= n) return;
    seen.add(en);
    out.push({ en, ru: ru ?? '' });
  };
  const list = details?.examples ?? item?.examples ?? [];
  // Sentences for another meaning than the definition on the card would teach the wrong link.
  const other = new Set(list.filter((e) => e.s > 0).map((e) => e.en));
  if (!other.has(item?.ex)) push(item?.ex, item?.exRu);
  for (const e of list) if (!other.has(e.en)) push(e.en, e.ru);
  for (const e of details?.senses?.[0]?.ex ?? []) push(e.en, e.ru);
  if (!out.length) push(item?.ex, item?.exRu);
  return out;
}

/** Plays the word once when the card appears, if the learner keeps autoplay on. */
export function useAutoplay(item, enabled = true) {
  useEffect(() => {
    if (!enabled || !item?.en || !settings.peek().autoplay) return;
    play({ id: item.collection === 'custom' ? null : item.id, text: item.en, clip: item.audio }).catch?.(() => {});
  }, [item?.key]);
}

/**
 * Props:
 *   item: StudyItem · details: Details | null
 *   onAnswer({ known: true } | { correct: true, ms }) · onNext() — called right after onAnswer
 *   onDetails?: () => void  — opens the full entry (WordSheet)
 *   autoplay: boolean (default: settings.autoplay)
 * Keys: Space replays the word, Enter = «Учить», K = «Уже знаю».
 */
export function IntroCard({ item, details, onAnswer, onNext, onDetails, autoplay = true }) {
  const frame = useRef(null);
  const elapsed = useStepClock(item?.key);
  useStepFocus(frame, item?.key);
  useAutoplay(item, autoplay);
  const answer = (result) => {
    onAnswer?.({ ...result, ms: elapsed() });
    onNext?.();
  };
  const learn = () => answer({ correct: true });
  const known = () => answer({ known: true });
  const replay = () => play({ id: item.collection === 'custom' ? null : item.id, text: item.en, clip: item.audio });
  useHotkeys({ Space: replay, Enter: learn, k: known, 'л': known });

  const def = definitionOf(item, details);
  const examples = examplesFor(item, details, 2);
  const synonyms = (details?.synonyms ?? []).slice(0, 4);
  const [reading, read] = useState(false);
  const hardDef = details?.senses?.[0]?.hard && !reading;
  const others = otherRu(item.ru).slice(0, 3);
  const titleId = `intro-${item.key.replace(/[^\w-]/g, '_')}`;

  return (
    <ExerciseFrame
      frameRef={frame}
      label="Новое слово"
      class="ex--intro"
      actions={
        <div class="ex-pair">
          <button type="button" class="btn btn--secondary btn--l" onClick={known}>
            <span class="btn__label">Уже знаю</span>
            <Kbd class="btn__kbd">K</Kbd>
          </button>
          <button type="button" class="btn btn--primary btn--l" onClick={learn}>
            <span class="btn__label">Учить</span>
            <Kbd class="btn__kbd">Enter</Kbd>
          </button>
        </div>
      }
    >
      <article class="ex-card ex-card--intro" aria-labelledby={titleId}>
        <ItemMeta item={item} />
        <div class="ex-card__word">
          <Headword item={item} as="h2" id={titleId} focus />
          <WordAudio item={item} />
        </div>
        <Ipa item={item} details={details} />
        {item.ru && (
          <Translation key={item.key} block>
            <FitText class="ex-card__ru" text={mainRu(item.ru)} />
            {others.length > 0 && <p class="ex-card__more">{others.join('; ')}</p>}
          </Translation>
        )}
        {def && hardDef && <button type="button" class="ex-link" onClick={() => read(true)}>Определение на английском, сложнее твоего уровня</button>}
        {def && !hardDef && <GlossText as="p" class="ex-card__def" lang="en" text={def} />}
        {examples.length > 0 && (
          <ul class="ex-examples" role="list">
            {examples.map((e) => (
              <li key={e.en} class="ex-examples__item">
                <div class="ex-examples__row">
                  <GlossText as="p" class="example" lang="en" text={e.en} />
                  <AudioButton kind="sentence" text={e.en} size="s" />
                </div>
                {e.ru && <Translation key={item.key} block class="ex-examples__ru" text={e.ru} />}
              </li>
            ))}
          </ul>
        )}
        {synonyms.length > 0 && (
          <p class="ex-card__syn">
            <span class="muted">Синонимы: </span>
            <span lang="en">{synonyms.join(', ')}</span>
          </p>
        )}
        {onDetails && (
          <button type="button" class="ex-link" onClick={onDetails}>Подробнее о слове</button>
        )}
      </article>
    </ExerciseFrame>
  );
}
