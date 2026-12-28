// What went wrong, right after a mistake: the meaning, an example, why, and what to do about it.
import { useState } from 'preact/hooks';
import { Flag, RotateCcw, GitCompare } from 'lucide-preact';
import { progress } from '../lib/store.js';
import { toggleHard } from '../lib/study.js';
import { Button, GlossText } from '../components/index.js';
import { examplesFor } from './IntroCard.jsx';
import { mainRu } from './text.js';
import { explain } from './why.js';
import { senseOfSample } from './cloze.js';

/**
 * Props: item, details · chosen: { en, ru } the wrong option as a word (optional) · onRetry (optional) ·
 *   returns: the lesson brings the word back by itself in a few tasks · example: false when the sentence is on the screen
 */
export function Mistake({ item, details, chosen = null, onRetry, returns = false, example = true }) {
  const [compared, compare] = useState(false);
  const hard = Boolean(progress.value.get(item.key)?.hard);
  const note = explain(item, details);
  // The example must show the meaning that was asked.
  const list = examplesFor(item, details, 4);
  const ex = example ? list.find((x) => senseOfSample(item, details, x)?.main) ?? list[0] : null;
  return (
    <aside class="ex-mistake" aria-label="Разбор ошибки">
      {chosen?.en && chosen?.ru && <p>Ты выбираешь <span class="word" lang="en">{chosen.en}</span>, это {mainRu(chosen.ru)}.</p>}
      {ex && <div><GlossText as="p" class="example" lang="en" text={ex.en} />{ex.ru && <p class="muted">{ex.ru}</p>}</div>}
      {note?.why && <p>{note.why}</p>}
      {compared && note?.vs && <p role="status"><span class="word" lang="en">{note.vs.en}</span>: {note.vs.text}</p>}
      <div class="ex-mistake__actions">
        {onRetry && <Button variant="secondary" icon={RotateCcw} onClick={onRetry}>Попробовать ещё раз</Button>}
        {note?.vs && !compared && <Button variant="secondary" icon={GitCompare} onClick={() => compare(true)}>Разница с {note.vs.en}</Button>}
        <Button variant={hard ? 'soft' : 'secondary'} icon={Flag} aria-pressed={hard} onClick={() => toggleHard(item.collection, item.id)}>{hard ? 'В трудных' : 'В трудные'}</Button>
      </div>
      {returns && <p class="muted">Слово вернётся через несколько заданий.</p>}
    </aside>
  );
}
