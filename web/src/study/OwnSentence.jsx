// The last step of learning a word: a sentence of one's own. The Russian meaning is given, the word has to be recalled;
// nobody can check the sentence by machine, so typical slips are underlined and the learner rates the result.
import { useRef, useState } from 'preact/hooks';
import { Button, GlossText, Textarea, WritingHints } from '../components/index.js';
import { sentenceCheck } from '../lib/training.js';
import { ExerciseFrame, FitText, ItemMeta, useStepClock, useStepFocus } from './parts.jsx';
import { examplesFor } from './IntroCard.jsx';
import { mainRu } from './text.js';

/** onAnswer({ correct: true, rating, skill: 'own', value }) · onSkip(): the usual typing task instead. */
export function OwnSentence({ item, details, onAnswer, onNext, onSkip }) {
  const frame = useRef(null);
  const elapsed = useStepClock(item.key);
  const [text, write] = useState('');
  const [state, set] = useState('write'); // write | missing | short | compare
  useStepFocus(frame, item.key);
  const check = (e) => { e.preventDefault(); const r = sentenceCheck(text, item.en); set(r === 'matched' || r === 'manual' ? 'compare' : r); };
  const rate = (rating) => { onAnswer?.({ correct: true, rating, skill: 'own', ms: elapsed(), value: text.trim() }); onNext?.(); };
  return (
    <ExerciseFrame frameRef={frame} label="Своё предложение" class="ex--own">
      <div class="ex-card ex-card--prompt">
        <ItemMeta item={item} />
        <FitText as="h2" class="ex-card__prompt-ru" text={mainRu(item.ru)} />
        <p class="ex__task">Вспомни слово и составь с ним предложение по-английски о себе или своих делах.</p>
      </div>
      {state !== 'compare' ? (
        <form class="stack" onSubmit={check}>
          <Textarea aria-label="Твоё предложение" lang="en" rows={3} value={text} onChange={(v) => { write(v); if (state !== 'write') set('write'); }} data-step-focus />
          {state === 'missing' && <p role="status">Здесь пока нет нужного слова. Оно начинается на «{item.en[0]}», букв: {item.en.replace(/[^a-z]/gi, '').length}.</p>}
          {state === 'short' && <p role="status">Напиши целое предложение, хотя бы на два слова длиннее.</p>}
          <div class="row"><Button type="submit" disabled={!text.trim()}>Проверить</Button><Button variant="ghost" onClick={onSkip}>Просто написать слово</Button></div>
        </form>
      ) : (
        <div class="stack" role="status">
          <p class="example" lang="en">{text}</p>
          <WritingHints text={text} delay={0} />
          <p class="muted">Сравни с примерами, потом оцени себя.</p>
          <ul class="ex-examples" role="list">{examplesFor(item, details, 2).map((e) => <li key={e.en} class="ex-examples__item"><GlossText as="p" class="example" lang="en" text={e.en} /></li>)}</ul>
          <div class="row"><Button onClick={() => rate(3)}>Получилось</Button><Button variant="secondary" onClick={() => rate(2)}>Было трудно</Button><Button variant="ghost" onClick={() => set('write')}>Исправить</Button></div>
        </div>
      )}
    </ExerciseFrame>
  );
}
