// Lesson block renderers (spec §2.1), shared by the grammar reader and the speaking topics.
// Text from data is rendered through parseMarkup → elements, never as HTML.
import Report from '../../components/Report.jsx';
import { useState } from 'preact/hooks';
import { Info, TriangleAlert, Lightbulb, Plus, Minus, CircleQuestionMark, Check, X, RotateCcw } from 'lucide-preact';
import { AudioButton, GlossText, Translation, cx } from '../../components/index.js';
import { parseMarkup, optionLetter } from './model.js';

/** Text with **bold**, *italic*, `code`; every English word stays hoverable through GlossText. */
export function Md({ text, as: Tag = 'span', class: className }) {
  if (text == null || text === '') return null;
  const parts = parseMarkup(text);
  return (
    <Tag class={className} data-phrase-context="">
      {parts.map((p, i) => {
        const g = <GlossText text={p.s} />;
        if (p.k === 'b') return <strong key={i}>{g}</strong>;
        if (p.k === 'i') return <em key={i}>{g}</em>;
        if (p.k === 'c') return <code key={i} class="lx-code">{p.s}</code>;
        return <span key={i}>{g}</span>;
      })}
    </Tag>
  );
}

/** Russian that is a translation: hidden by default. */
function Tr({ text, block = true }) {
  if (!text) return null;
  return <Translation block={block} text={<Md text={text} />} />;
}

const hasLatin = (s) => /[A-Za-z]/.test(String(s ?? ''));
const words = (s) => String(s ?? '').trim().split(/\s+/).filter(Boolean).length;
/** A Russian line next to an English one is a translation when it is about as long; short hints stay visible. */
const isTranslation = (en, ru) => Boolean(en && ru) && words(ru) >= 3 && words(ru) / Math.max(1, words(en)) >= 0.6;

/** One English example: text with GlossText, speak button, hidden translation, optional note. */
export function Example({ en, ru, note, speak = true }) {
  return (
    <div class="lx-ex">
      <div class="lx-ex__line">
        <Md as="span" class="lx-ex__en" text={en} />
        {speak && hasLatin(en) && <AudioButton kind="sentence" text={String(en).replace(/[*`]/g, '')} size="s" />}
      </div>
      <Tr text={ru} />
      <Report target={'Пример · '+en}/>
      {note && <Md as="div" class="lx-ex__note" text={note} />}
    </div>
  );
}

const TONES = {
  info: { icon: Info, label: 'Важно' },
  warn: { icon: TriangleAlert, label: 'Осторожно' },
  tip: { icon: Lightbulb, label: 'Совет' },
};

const SIGNS = {
  '+': { icon: Plus, cls: 'plus', label: 'Утверждение' },
  '-': { icon: Minus, cls: 'minus', label: 'Отрицание' },
  '−': { icon: Minus, cls: 'minus', label: 'Отрицание' },
  '?': { icon: CircleQuestionMark, cls: 'q', label: 'Вопрос' },
};

function Quiz({ items }) {
  const [picked, setPicked] = useState({});
  const done = Object.keys(picked).length;
  const right = items.reduce((n, it, i) => n + (picked[i] === it.answer ? 1 : 0), 0);
  return (
    <div class="lx-quiz">
      <p class="lx-quiz__head">Проверь себя{done ? ` · ${right} из ${items.length}` : ''}</p>
      {items.map((it, qi) => {
        const chosen = picked[qi];
        const answered = chosen != null;
        return (
          <fieldset class="lx-quiz__item" key={qi}>
            <legend class="lx-quiz__q"><span class="lx-quiz__n">{qi + 1}</span> <Md text={it.q} /></legend>
            <Report target={'Тест · '+it.q}/>
            <div class="lx-quiz__opts">
              {(it.options ?? []).map((o, oi) => {
                const isRight = oi === it.answer;
                return (
                  <button
                    type="button"
                    key={oi}
                    class={cx('lx-opt', answered && isRight && 'is-right', answered && chosen === oi && !isRight && 'is-wrong')}
                    disabled={answered}
                    aria-pressed={chosen === oi}
                    onClick={() => setPicked((p) => ({ ...p, [qi]: oi }))}
                  >
                    <span class="lx-opt__mark" aria-hidden="true">{answered && isRight ? <Check /> : answered && chosen === oi ? <X /> : optionLetter(o, oi).toUpperCase()}</span>
                    <Md text={String(o).replace(/^\s*[A-Za-z]\s*[)\].:]\s*/, '')} />
                    {answered && isRight && <span class="visually-hidden"> — верно</span>}
                    {answered && chosen === oi && !isRight && <span class="visually-hidden"> — неверно</span>}
                  </button>
                );
              })}
            </div>
            {answered && (
              <div class={cx('lx-quiz__explain', chosen === it.answer ? 'is-right' : 'is-wrong')} role="status">
                <strong>{chosen === it.answer ? 'Верно.' : 'Не совсем.'}</strong> <Md text={it.explain} />
              </div>
            )}
          </fieldset>
        );
      })}
      {done > 0 && (
        <button type="button" class="lx-link" onClick={() => setPicked({})}><RotateCcw aria-hidden="true" /> Пройти ещё раз</button>
      )}
    </div>
  );
}

/** Renderers per block type. `extra` lets a view add or override types (speaking). */
export const BLOCKS = {
  p: (b) => <Md as="p" class="lx-p" text={b.text} />,

  list: (b) => {
    const Tag = b.ordered ? 'ol' : 'ul';
    return <Tag class="lx-list">{(b.items ?? []).map((it, i) => <li key={i}><Md text={it} /></li>)}</Tag>;
  },

  usage: (b) => (
    <ol class="lx-usage">
      {(b.items ?? []).map((it, i) => (
        <li class="lx-usage__card" key={i}>
          <div class="lx-usage__head">
            <span class="lx-usage__n" aria-hidden="true">{i + 1}</span>
            <h4 class="lx-usage__title"><Md text={it.title} /></h4>
            {it.level && <span class="chip chip--s chip--neutral"><span class="chip__text">{it.level}</span></span>}
          </div>
          {it.text && <Md as="p" class="lx-usage__text" text={it.text} />}
          {(it.examples ?? []).map((e, j) => <Example key={j} en={e.en} ru={e.ru} note={e.note} />)}
        </li>
      ))}
    </ol>
  ),

  forms: (b) => (
    <div class="lx-forms">
      {(b.items ?? []).map((it, i) => {
        const s = SIGNS[String(it.sign ?? '').trim()];
        const Icon = s?.icon;
        return (
          <section class={cx('lx-form', s && `lx-form--${s.cls}`)} key={i} aria-label={it.label}>
            <header class="lx-form__head">
              {Icon && <span class="lx-form__sign" aria-hidden="true"><Icon /></span>}
              <h4><Md text={it.label} /></h4>
            </header>
            {(it.lines ?? []).map((l, j) => <Md as="div" class="lx-form__line" key={j} text={l} />)}
            {(it.examples ?? []).map((e, j) => <Example key={j} en={e.en} ru={e.ru} />)}
          </section>
        );
      })}
    </div>
  ),

  examples: (b) => (
    <div class="lx-examples">{(b.items ?? []).map((e, i) => <Example key={i} en={e.en} ru={e.ru} note={e.note} />)}</div>
  ),

  table: (b) => (
    <div class="lx-table-wrap" tabIndex={0} role="region" aria-label="Таблица">
      <table class="lx-table">
        {b.head?.length > 0 && <thead><tr>{b.head.map((h, i) => <th scope="col" key={i}><Md text={h} /></th>)}</tr></thead>}
        <tbody>
          {(b.rows ?? []).map((r, i) => (
            <tr key={i}>{r.map((c, j) => <td key={j}><Md text={c} /></td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  ),

  compare: (b) => (
    <div class="lx-compare" style={{ '--cols': Math.max(1, (b.columns ?? []).length) }}>
      {(b.columns ?? []).map((c, i) => (
        <section class="lx-compare__col" key={i}>
          <h4><Md text={c.title} /></h4>
          <ul class="lx-list">{(c.items ?? []).map((it, j) => <li key={j}><Md text={it} /></li>)}</ul>
        </section>
      ))}
    </div>
  ),

  note: (b) => {
    const tone = TONES[b.tone] ? b.tone : 'info';
    const { icon: Icon, label } = TONES[tone];
    return (
      <aside class={cx('lx-note', `lx-note--${tone}`)} aria-label={b.title || label}>
        <span class="lx-note__icon" aria-hidden="true"><Icon /></span>
        <div class="lx-note__body">
          <p class="lx-note__title"><Md text={b.title || label} /></p>
          {b.text && <Md as="p" class="lx-note__text" text={b.text} />}
          {b.items?.length > 0 && <ul class="lx-list">{b.items.map((it, i) => <li key={i}><Md text={it} /></li>)}</ul>}
        </div>
      </aside>
    );
  },

  timeline: (b) => (
    <ol class="lx-timeline">
      {(b.points ?? []).map((p, i) => (
        <li class="lx-timeline__pt" key={i}>
          <span class="lx-timeline__label">{p.label}</span>
          <h4 class="lx-timeline__title"><Md text={p.title} /></h4>
          {p.en && <Example en={p.en} ru={isTranslation(p.en, p.ru) ? p.ru : null} />}
          {p.ru && !isTranslation(p.en, p.ru) && <Md as="p" class="lx-timeline__ru" text={p.ru} />}
        </li>
      ))}
    </ol>
  ),

  quiz: (b) => <Quiz items={b.items ?? []} />,
};

/** Renders a list of blocks. `extra`: { type: (block) => node } to add or override renderers. */
export function Blocks({ blocks, extra }) {
  return (
    <div class="lx-blocks">
      {(blocks ?? []).map((b, i) => {
        const r = extra?.[b.t] ?? BLOCKS[b.t];
        return r ? <div class={`lx-block lx-block--${b.t}`} key={i}>{r(b, i)}</div> : null;
      })}
    </div>
  );
}
