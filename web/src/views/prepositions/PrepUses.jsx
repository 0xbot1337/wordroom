// The uses of one word with different prepositions, side by side. Shared by the list page and the word page.
import { AudioButton, GlossText, Translation, cx } from '../../components/index.js';
import { prepLabel, splitExample } from './model.js';
import './prepositions.css';

export function PrepUses({ word, compact = false }) {
  return (
    <div class="prep-uses">
      <ul class="prep-uses__list" role="list">
        {word.uses.map((u) => {
          const parts = splitExample(u, word.en);
          return (
            <li key={u.form} class="prep-use">
              <span class={cx('prep-use__prep', u.prep === '-' && 'prep-use__prep--none')} lang={u.prep === '-' ? undefined : 'en'}>{prepLabel(u.prep)}</span>
              <div class="prep-use__body">
                <p class="prep-use__form"><strong lang="en">{u.form}</strong> <Translation text={u.ru} /></p>
                <div class="prep-use__ex">
                  {!compact && <AudioButton text={u.ex} size="s" />}
                  <p>
                    {parts
                      ? <span lang="en"><GlossText text={parts[0]} lang="en" /><mark class="prep-mark">{parts[1]}</mark><GlossText text={parts[2]} lang="en" /></span>
                      : <GlossText text={u.ex} lang="en" />}
                    {' '}<Translation text={u.exRu} />
                  </p>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {word.mistakes.map((m) => (
        <p key={m.wrong} class="prep-miss">
          <span class="prep-miss__pair"><s lang="en">{m.wrong}</s> <strong lang="en">{m.right}</strong></span>
          <span class="prep-miss__why">{m.why}</span>
        </p>
      ))}
    </div>
  );
}
