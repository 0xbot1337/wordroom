// One workbook item on its own: options or typed gaps, then the answer with the author's note.
import { useEffect, useRef, useState } from 'preact/hooks';
import { ArrowRight, Check, Lightbulb, X } from 'lucide-preact';
import { Button, cx } from '../../components/index.js';
import { useHotkeys } from '../../lib/hotkeys.js';
import { Md } from './blocks.jsx';
import { keyText } from './GrammarPractice.jsx';
import { inputCount, isCorrectOption, itemLayout, optionText } from './model.js';
import { isChoice, isRight } from './route-model.js';

const bulbless = (s) => String(s ?? '').replace(/^\s*\u{1F4A1}️?\s*/u, '');

/** `quiet`: the level test, where the answer is not discussed and «Не знаю» is allowed. */
export function RouteItem({ x, quiet = false, onAnswer, onNext }) {
  const { ex, item } = x;
  const [picked, setPicked] = useState(null);
  const [vals, setVals] = useState(() => Array(inputCount(item)).fill(''));
  const [result, setResult] = useState(null);
  const root = useRef(null);
  useEffect(() => { root.current?.querySelector('input')?.focus({ preventScroll: true }); }, []);
  const submit = (answer) => {
    if (result !== null) return;
    const right = answer !== null && isRight(x, answer);
    setResult(right);
    if (quiet) { onAnswer(right); onNext(); }
  };
  // The answer counts when the learner moves on: a typed one can still be corrected with «Я ответил верно».
  const leave = () => { onAnswer(result); onNext(); };
  const choice = isChoice(x);
  const filled = vals.every((v) => v.trim());
  const choose = (i) => { if (result === null && i < item.options.length) { setPicked(i); submit(i); } };
  useHotkeys({
    1: () => choice && choose(0), 2: () => choice && choose(1), 3: () => choice && choose(2), 4: () => choice && choose(3),
    Enter: () => { if (result !== null && !quiet) leave(); },
  });
  const onKey = (e) => {
    if (e.key !== 'Enter' || e.isComposing || result !== null) return;
    e.preventDefault();
    e.stopPropagation();
    const inputs = [...root.current.querySelectorAll('input')];
    const at = inputs.indexOf(e.target);
    if (at >= 0 && at < inputs.length - 1) inputs[at + 1].focus(); else if (filled) submit(vals);
  };
  const lay = itemLayout(item);
  const input = (g, wide) => (
    <input class={cx('input', 'gp-input', wide ? 'gp-input--wide' : 'gp-input--inline', result !== null && (result ? 'is-ok' : 'is-bad'))} style={wide ? undefined : { width: '14ch' }}
      value={vals[g]} disabled={result !== null} aria-label={`Пропуск ${g + 1}`} lang="en" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellcheck={false}
      onInput={(e) => { const v = e.currentTarget.value; setVals((list) => list.map((old, i) => (i === g ? v : old))); }} />
  );
  return (
    <div class="rt-item" ref={root} onKeyDown={onKey}>
      {ex.instruction && <Md as="p" class="muted" text={ex.instruction} />}
      {ex.example && <p class="gp-example"><span class="gp-example__label">Пример</span> <Md text={ex.example} /></p>}
      {ex.words?.length > 0 && <p class="gp-example" lang="en">{Array.isArray(ex.words) ? ex.words.join(' · ') : ex.words}</p>}
      {!choice && lay.inline
        ? <p class="gp-q gp-q--inline rt-item__q">{lay.parts.map((p, i) => <span key={i}>{p && <Md text={p} />}{i < lay.gaps && input(i, false)}</span>)}</p>
        : item.q && <Md as="p" class="gp-q rt-item__q" text={item.q} />}
      {!choice && !lay.inline && input(0, true)}
      {choice && (
        <div class="gp-opts" role="group" aria-label="Варианты ответа">
          {item.options.map((o, i) => (
            <button type="button" key={i} disabled={result !== null} aria-pressed={picked === i} onClick={() => choose(i)}
              class={cx('gp-opt', !quiet && result !== null && isCorrectOption(item, i) && 'is-right', !quiet && picked === i && result === false && 'is-wrong')}>
              <span class="gp-opt__l" aria-hidden="true">{i + 1}</span><Md text={optionText(o)} />
            </button>
          ))}
        </div>
      )}
      {result === null && (
        <div class="row">
          {!choice && <Button disabled={!filled} onClick={() => submit(vals)}>Проверить</Button>}
          <Button variant="ghost" onClick={() => submit(null)}>Не знаю</Button>
        </div>
      )}
      {!quiet && result !== null && (
        <div class="rt-item__after" role="status">
          {result ? <p class="gp-fb__ok"><Check aria-hidden="true" /> Верно</p> : <p><span class="gp-fb__bad"><X aria-hidden="true" /> Правильно:</span> <b lang="en">{keyText(item)}</b></p>}
          {item.note && <p class="gp-note"><Lightbulb aria-hidden="true" /> <Md text={bulbless(item.note)} /></p>}
          <div class="row">
            <Button iconRight={ArrowRight} onClick={leave}>Дальше</Button>
            {!choice && !result && filled && <Button variant="ghost" onClick={() => setResult(true)}>Я ответил верно</Button>}
          </div>
        </div>
      )}
    </div>
  );
}
