// Shared pieces of the exam pages: text, passage, question, feedback, page states.
import { useId, useState } from 'preact/hooks';
import { Check, ChevronDown, ChevronLeft, CircleDashed, FileText, GraduationCap, X } from 'lucide-preact';
import { Button, EmptyState, ErrorState, GlossText, Skeleton, Toggle, cx } from '../../components/index.js';
import Report from '../../components/Report.jsx';
import { getExamsIndex } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { href } from '../../lib/router.js';
import { settings, updateSettings } from '../../lib/store.js';
import { itemLayout } from '../grammar/model.js';
import { GAP_JOIN, address, answerText, bankPlace, fixedParts, gapNumber, hasAddress, isAnswered, isOpen, langOf, letter } from './model.js';
import { ExamChart } from './ExamChart.jsx';
import { Listen } from './listen.jsx';
import { Txt } from './text.jsx';
import { Essay, Order, Say, Speak } from './open.jsx';
import '../grammar/grammar.css';
import './exams.css';

export { Txt };

// ---------------------------------------------------------------- «ты» / «вы»
export const useAddress = () => (settings.value.examAddress === 'vy' ? 'vy' : 'ty');

/** Switch between «Выбери» and «Выберите». Shown only when it changes something on this page. */
export function AddressToggle({ texts }) {
  const form = useAddress();
  if (!hasAddress(texts)) return null;
  return (
    <Toggle
      class="exm-address"
      checked={form === 'ty'}
      onChange={(on) => updateSettings({ examAddress: on ? 'ty' : 'vy' })}
      label="Инструкции на «ты»"
      hint="Выключи, если хочешь привыкнуть к обращению на «вы»: «Выберите», «Впишите»."
    />
  );
}

// ---------------------------------------------------------------- passage
// «(3) ___» in a form, «(3) wat___» where the first letters are given
const NUMBERED = /(\((\d{1,2})\)\s*(\p{L}*)_{2,})/gu;

function PassageText({ text, gloss, current }) {
  return String(text).split(/\n{2,}/).map((para, i) => {
    const bits = para.split(NUMBERED); // [text, whole match, number, first letters, text, …]
    const out = [];
    for (let k = 0; k < bits.length; k += 4) {
      if (bits[k]) out.push(<Txt key={k} text={bits[k]} gloss={gloss} />);
      if (bits[k + 1]) {
        const n = Number(bits[k + 2]);
        out.push(
          <span key={`g${k}`} class={cx('exm-pgap', n === current && 'is-current')} aria-current={n === current ? 'true' : undefined}>
            <span class="visually-hidden"> пропуск </span>({n}){bits[k + 3] && ` ${bits[k + 3]}`}<span class="exm-gap" aria-hidden="true" />
          </span>,
        );
      }
    }
    return <p key={i} lang={langOf(para)}>{out}</p>;
  });
}

const kindOf = (p) => (p.audio && !p.text ? 'запись' : p.chart && !p.text ? 'диаграмму' : 'текст');
const NAME = { текст: 'Текст', запись: 'Запись', диаграмму: 'Диаграмма' };

/** Text or table of a question. On wide screens it stands beside the question, on narrow ones it folds. */
export function Passage({ passage, gloss = true, current = null, open = true, onToggle, reveal = false }) {
  const id = useId();
  const what = kindOf(passage);
  const label = `${NAME[what]}${passage.title ? `: ${passage.title}` : ' к заданию'}`;
  return (
    <div class={cx('exm-passage', !open && 'is-closed')}>
      {onToggle && (
        <button type="button" class="exm-passage__toggle" aria-expanded={open} aria-controls={id} onClick={() => onToggle(!open)}>
          <FileText aria-hidden="true" /> <span>{open ? 'Скрыть' : 'Показать'} {what}</span> <ChevronDown class="exm-chev" aria-hidden="true" />
        </button>
      )}
      <div class="exm-passage__body" id={id} role="region" aria-label={label} tabIndex={0}>
        {passage.title && <Txt as="p" class="exm-passage__title" text={passage.title} gloss={gloss} />}
        {passage.audio && <Listen lines={passage.audio} reveal={reveal} hint />}
        {passage.text && <PassageText text={passage.text} gloss={gloss} current={current} />}
        {[].concat(passage.chart ?? []).map((c, i) => <ExamChart key={i} chart={c} gloss={gloss} heading={passage.title} />)}
        {passage.table && (
          <div class="lx-table-wrap">
            <table class="lx-table exm-passage__table">
              {passage.table.head?.length > 0 && <thead><tr>{passage.table.head.map((h, i) => <th scope="col" key={i}><Txt text={h} gloss={gloss} /></th>)}</tr></thead>}
              <tbody>{(passage.table.rows ?? []).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}><Txt text={String(c)} gloss={gloss} /></td>)}</tr>)}</tbody>
            </table>
          </div>
        )}
        {passage.source && (
          <p class="exm-source">Источник: <a href={passage.source.url} target="_blank" rel="noopener noreferrer">{passage.source.title}</a>{(passage.source.more ?? []).map((l) => <span key={l.url}>, <a href={l.url} target="_blank" rel="noopener noreferrer">{l.title}</a></span>)}{passage.source.licence ? `, ${passage.source.licence}` : ''}</p>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- answers
function Mark({ right, mine }) {
  const text = right ? (mine ? 'верно, твой ответ' : 'верный ответ') : mine ? 'неверно, твой ответ' : null;
  return text ? <span class="visually-hidden"> ({text})</span> : null;
}

function Choice({ item, value, onChange, checked, gloss }) {
  return (
    <div class="exm-opts" role="group" aria-label="Варианты ответа">
      {item.options.map((o, i) => {
        const mine = value === i;
        if (!checked) {
          return (
            <button type="button" key={i} class={cx('exm-opt', mine && 'is-picked')} aria-pressed={mine} onClick={() => onChange(i)}>
              <span class="exm-opt__l" aria-hidden="true">{letter(i)}</span>
              <Txt text={o} gloss={false} />
            </button>
          );
        }
        const right = i === item.answer;
        const Icon = right ? Check : mine ? X : null;
        return (
          <div key={i} class={cx('exm-opt', 'is-static', right && 'is-right', mine && !right && 'is-wrong')}>
            <span class="exm-opt__l">{letter(i)}</span>
            <span class="exm-opt__main">
              <span><Txt text={o} gloss={gloss} /><Mark right={right} mine={mine} /></span>
              {!right && item.whyNot?.[i] && <Txt class="exm-opt__why" text={item.whyNot[i]} gloss={gloss} />}
            </span>
            {Icon && <Icon class="exm-opt__sign" aria-hidden="true" />}
          </div>
        );
      })}
    </div>
  );
}

function ErrorParts({ item, value, onChange, checked, gloss }) {
  return (
    <div class="exm-parts" role="group" aria-label="Части предложения">
      {item.parts.map((p, i) => {
        const mine = value === i;
        if (!checked) {
          return (
            <button type="button" key={i} class={cx('exm-part', mine && 'is-picked')} aria-pressed={mine} onClick={() => onChange(i)}>
              <span class="exm-part__n" aria-hidden="true">{i + 1}</span>
              <Txt text={p} gloss={false} />
            </button>
          );
        }
        const here = i === item.answer;
        const Icon = here ? Check : X;
        return (
          <div key={i} class={cx('exm-part', 'is-static', here && 'is-right', mine && !here && 'is-wrong')}>
            <span class="exm-part__n">{i + 1}</span>
            <span>
              <Txt text={p} gloss={gloss} />
              {(here || mine) && <span class="visually-hidden"> ({here ? 'ошибка здесь' : 'здесь ошибки нет'}{mine ? ', твой ответ' : ''})</span>}
            </span>
            {(here || mine) && <Icon class="exm-opt__sign" aria-hidden="true" />}
          </div>
        );
      })}
    </div>
  );
}

const LONG = 32; // an answer longer than this is a sentence: it gets a field of two lines

function Bank({ words, onPick }) {
  return (
    <div class="exm-bank" role="group" aria-label={onPick ? 'Слова из рамки: нажми, чтобы вписать' : 'Слова из рамки'}>
      {words.map((w) => (onPick
        ? <button type="button" key={w} class="chip chip--interactive" lang="en" onClick={() => onPick(w)}>{w}</button>
        : <span key={w} class="chip" lang="en">{w}</span>))}
    </div>
  );
}

function Write({ q, value, onChange, onSubmit, checked, right, gloss, context, inputRef }) {
  const { item } = q;
  const lay = itemLayout(item);
  const several = lay.inline && lay.gaps > 1;
  const vals = several ? String(value ?? '').split(GAP_JOIN) : [String(value ?? '')];
  const [gap, setGap] = useState(0); // the gap a word from the bank goes into
  const set = (g, v) => {
    if (!several) { onChange(v); return; }
    const all = Array.from({ length: lay.gaps }, (_, i) => (i === g ? v : vals[i] ?? ''));
    onChange(all.some((x) => x.trim()) ? all.join(GAP_JOIN) : '');
  };
  const longest = Math.max(...item.answers.map((a) => a.length));
  const width = Math.min(24, Math.max(8, several ? longest / lay.gaps : longest) + 3);
  const submit = () => { if (!checked) onSubmit?.(); };
  // Enter in one of several gaps goes to the next empty one: half an answer is never meant.
  const enter = (e) => {
    e.preventDefault();
    const empty = several && !checked && [...e.currentTarget.querySelectorAll('.exm-input')].find((el) => !el.value.trim() && el !== document.activeElement);
    if (empty) empty.focus(); else submit();
  };
  const Field = !lay.inline && longest > LONG ? 'textarea' : 'input';
  const input = (g, label) => (
    <Field
      ref={g ? undefined : inputRef}
      class={cx('input', 'exm-input', lay.inline && 'exm-input--inline', checked && (right ? 'is-right' : 'is-wrong'))}
      style={lay.inline ? { width: `${width}ch` } : undefined}
      rows={Field === 'textarea' ? 2 : undefined}
      value={vals[g] ?? ''}
      onInput={(e) => set(g, e.currentTarget.value)}
      onFocus={() => setGap(g)}
      onKeyDown={Field === 'textarea' ? (e) => { if (e.key === 'Enter' && !e.isComposing && !checked) { e.preventDefault(); submit(); } } : undefined}
      readOnly={checked}
      aria-label={label}
      aria-invalid={checked && !right ? 'true' : undefined}
      lang="en"
      autoComplete="off"
      autoCapitalize="off"
      autoCorrect="off"
      spellcheck={false}
      enterKeyHint="done"
    />
  );
  return (
    <form class="exm-write" onSubmit={enter}>
      {context && q.bank?.length > 0 && (
        <Bank words={q.bank} onPick={checked ? undefined : (w) => { set(several ? gap : 0, w); setGap(Math.min(gap + 1, Math.max(1, lay.gaps) - 1)); }} />
      )}
      {lay.inline ? (
        <p class="exm-q exm-q--inline" lang={langOf(item.q)}>
          {lay.parts.map((p, i) => (
            <span key={i}>
              <Txt text={p} gloss={gloss} />
              {i < lay.gaps && input(i, lay.gaps > 1 ? `Пропуск ${i + 1}` : 'Твой ответ: слово вместо пропуска')}
            </span>
          ))}
        </p>
      ) : (
        <>
          <QText item={item} gloss={gloss} />
          {input(0, 'Твой ответ')}
        </>
      )}
      <button type="submit" hidden>Ответить</button>
      {several && !checked && <p class="muted exm-write__note">У каждого пропуска своё поле, знаки между ответами не нужны.</p>}
      {item.base && <p class="exm-base">Слово для изменения: <b lang="en">{item.base}</b></p>}
    </form>
  );
}

/** Question text; a Russian one is an instruction («Выбери вариант для пропуска (1)») and follows the «ты / вы» switch. */
function QText({ item, gloss }) {
  const form = useAddress();
  return <Txt as="p" class="exm-q" text={langOf(item.q) === 'ru' ? address(item.q, form) : item.q} gloss={gloss} />;
}

/**
 * One question with its controls. `checked` shows which answer is right; the explanation is <Feedback>.
 * `gloss` is false while a test runs. `context` = false leaves out the instruction and the word bank (reviews).
 */
export function Question({ q, value, onChange, onSubmit, checked = false, right = false, gloss = true, context = true, inputRef }) {
  const form = useAddress();
  const { item } = q;
  const Body = { choice: Choice, order: Order, essay: Essay, speak: Speak }[item.type] ?? ErrorParts;
  return (
    <div class="exm-question">
      {context && q.instruction && <Txt as="p" class="exm-instr" text={address(q.instruction, form)} gloss={gloss} />}
      {item.say && <Say item={item} reveal={checked} />}
      {item.type === 'write'
        ? <Write q={q} value={value} onChange={onChange} onSubmit={onSubmit} checked={checked} right={right} gloss={gloss} context={context} inputRef={inputRef} />
        : (
          <>
            {context && q.bank?.length > 0 && <Bank words={q.bank} />}
            {item.q && (isOpen(item) ? item.q.split(/\n{2,}/).map((p, i) => <Txt key={i} as="p" class="exm-task" text={langOf(p) === 'ru' ? address(p, form) : p} gloss={gloss} />) : <QText item={item} gloss={gloss} />)}
            <Body item={item} value={value} onChange={onChange} checked={checked} right={right} gloss={gloss} />
          </>
        )}
    </div>
  );
}

/** Verdict, the right answer and the explanation. */
export function Feedback({ item, value, right }) {
  const answered = isAnswered(item, value);
  const Icon = right ? Check : answered ? X : CircleDashed;
  const text = answerText(item);
  // The main answer first; the other accepted ones stand apart, four at most, so that the key stays readable.
  const main = item.type === 'write' ? answerText({ ...item, answers: item.answers.slice(0, 1) }) : text, plain = (s) => s.toLowerCase().replace(/[;,/…\s]+/g, ' ').trim(), others = item.type === 'write' ? item.answers.slice(1).filter((a) => plain(a) !== plain(main)).slice(0, 4) : [];
  return (
    <div class={cx('exm-fb', right ? 'is-right' : answered ? 'is-wrong' : 'is-empty')}>
      <p class="exm-fb__head"><Icon aria-hidden="true" /> {!answered ? 'Без ответа' : isOpen(item) ? `Отмечено ${value.checks?.length ?? 0} из ${item.checks.length}` : right ? 'Верно' : 'Неверно'}</p>
      {item.type === 'error' && (
        <p>Без ошибки: <span lang="en" data-phrase-context="">{fixedParts(item).map((p, i) => (
          <span key={i}>{i ? ' ' : ''}{p.fixed ? <strong><GlossText text={p.s} /></strong> : <GlossText text={p.s} />}</span>
        ))}</span></p>
      )}
      {item.type !== 'error' && !isOpen(item) && !right && <p>Верный ответ: <Txt as="strong" text={main} /></p>}
      {answered && others.length > 0 && <p class="muted">{right ? 'Засчитываются' : 'Засчитываются и'}: {right ? <Txt as="span" text={`${main} / ${others.join(' / ')}`} /> : <Txt as="span" text={others.join(' / ')} />}</p>}
      <Txt as="p" class="exm-fb__why" text={item.why} />
    </div>
  );
}

/** A question with the given answer, the right one and the explanation: results of a set or a test. */
function ReviewItem({ q, value, right, source, label, more }) {
  const id = useId();
  return (
    <li class={cx('exm-review', right ? 'is-right' : 'is-wrong')} aria-labelledby={id}>
      <p class="exm-review__no" id={id}>{label}</p>
      <Question q={q} value={value} checked right={right} context={false} />
      <Feedback item={q.item} value={value} right={right} />
      {more?.(q, value, right)}
      <Report exam={q.item.sk ? { exam: source.split('/')[0], ...bankPlace(q.topic && !source.includes(q.topic) && !/test/.test(source) ? q.topic : source.split('/')[1], q.id), version: q.item.v } : null} target={`Экзамен · ${source} · ${q.id} · ${q.item.q || q.item.parts?.join(' ') || q.title}`} />
    </li>
  );
}

/** Review list: every passage comes once, folded, before its first question. */
export function ReviewList({ questions, answers, marks, source, more, label = (q) => `Задание ${q.no}` }) {
  const shown = new Set();
  return (
    <ol class="exm-reviews">
      {questions.flatMap((q) => {
        const first = q.passage && !shown.has(q.passageKey);
        if (first) shown.add(q.passageKey);
        return [
          first && (
            <li key={`p:${q.passageKey}`} class="exm-reviews__passage">
              <details>
                <summary><span>{q.passage.title ? <>{NAME[kindOf(q.passage)]}: <Txt text={q.passage.title} gloss={false} /></> : `${NAME[kindOf(q.passage)]} к заданиям`}</span></summary>
                <Passage passage={q.passage} reveal />
              </details>
            </li>
          ),
          <ReviewItem key={q.key ?? q.id} q={q} value={answers[q.key ?? q.id]} right={marks[q.key ?? q.id]} source={source} more={more} label={label(q)} />,
        ];
      })}
    </ol>
  );
}

// ---------------------------------------------------------------- layout and page states
/** Passage beside the question when the column is wide enough, above it otherwise. */
export function Beside({ q, gloss, open, onToggle, reveal = false, children }) {
  return (
    <div class="exm-beside">
      <div class={cx('exm-beside__in', q.passage && 'has-passage')}>
        {q.passage && <Passage key={q.passageKey} passage={q.passage} gloss={gloss} current={gapNumber(q.item.q)} open={open} onToggle={onToggle} reveal={reveal} />}
        <div class="exm-beside__main">{children}</div>
      </div>
    </div>
  );
}

export const Back = ({ to, children }) => (
  <a class="gl-back" href={href(to)}><ChevronLeft aria-hidden="true" /> {children}</a>
);

/** Exam from the index: { exam, exams, loading, error, reload }. */
export function useExam(id) {
  const idx = useAsync(() => getExamsIndex(), []);
  const exams = idx.data?.exams ?? [];
  return { ...idx, exams, exam: exams.find((e) => e.id === id) ?? null };
}

/** Loading, error and «no such page» states; null when the page can be shown. */
export function pageState({ back, idx, file, found, title, text, to, action }) {
  if (idx.error) return <div class="page">{back}<ErrorState error={idx.error} onRetry={idx.reload} /></div>;
  if (idx.loading) return <div class="page" aria-busy="true">{back}<Skeleton lines={6} /></div>;
  if (!found) {
    return <div class="page">{back}<EmptyState icon={GraduationCap} title={title} text={text} action={<Button href={href(to)}>{action}</Button>} /></div>;
  }
  if (file?.error) return <div class="page">{back}<ErrorState error={file.error} onRetry={file.reload} /></div>;
  if (file && !file.data) return <div class="page" aria-busy="true">{back}<Skeleton lines={8} /></div>;
  return null;
}
