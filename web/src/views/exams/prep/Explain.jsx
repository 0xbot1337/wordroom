// The long explanation of a task, opened on demand: the whole sentence, how the word is made, the proof in the text,
// the rule with a link, other sentences on the same rule and a training of it at once. The short one stays in parts.jsx.
import { useMemo, useState } from 'preact/hooks';
import { BookOpen, ChevronDown, Dumbbell } from 'lucide-preact';
import { Button, GlossText, cx } from '../../../components/index.js';
import { getLessonFile } from '../../../lib/data.js';
import { useAsync } from '../../../lib/hooks.js';
import { href } from '../../../lib/router.js';
import { answerText, isAnswered, letter } from '../model.js';
import { Txt } from '../text.jsx';
import { REASONS } from './log.js';
import { PART, baseOf, familyOf, plainOf, proofOf, sentenceOf, wordParts } from './explain.js';
import { poolOf } from './pick.js';
import { skillOf, skillTitle } from './skills.js';
import { recordMark } from './state.js';
import './prep.css';

/** A sentence with what was put in and what was taken out; the signs are readable without colour. */
export function Marked({ bits }) {
  return <span lang="en" data-phrase-context="">{bits.map((b, i) => (b.mark === 'new' ? <ins key={i} class="prep-ins"><GlossText text={b.s} /></ins> : b.mark === 'gone' ? <del key={i} class="prep-del">{b.s}</del> : <GlossText key={i} text={b.s} />))}</span>;
}

function WordBuild({ item, pool }) {
  const base = baseOf(item), w = wordParts(base, item.answers?.[0]);
  const family = useMemo(() => (base && pool ? familyOf(pool, base, item.answers?.[0]) : []), [pool, base]);
  if (!w) return family.length ? <p>Семья слова: <span lang="en">{family.join(', ')}</span>.</p> : null;
  return (
    <div class="prep-word">
      <p class="prep-word__row" lang="en">
        <span>{w.base}</span><span aria-hidden="true">→</span>
        <strong>{w.prefix && <mark class="prep-affix">{w.prefix}</mark>}{w.stem}{w.suffix && <mark class="prep-affix">{w.suffix}</mark>}</strong>
      </p>
      <ul class="lx-list">
        {w.part && <li>Часть речи: {PART[w.part]}{w.suffix && <>, её даёт суффикс <b lang="en">-{w.suffix}</b></>}.</li>}
        {w.prefix && <li>Приставка <b lang="en">{w.prefix}-</b>{w.negative ? ': по смыслу нужно отрицание' : ''}.</li>}
        {!w.prefix && w.negative && <li>Суффикс <b lang="en">-less</b> значит «без»: смысл отрицательный.</li>}
        {w.changes.map((c) => <li key={c}><Txt text={c} gloss={false} /></li>)}
        {family.length > 0 && <li>Семья слова: <span lang="en">{family.join(', ')}</span>.</li>}
      </ul>
    </div>
  );
}

/** Two other sentences on the same rule from the same kind of task, already solved. */
function examplesOf(pool, q, topic) {
  const skill = q.item.sk?.[0], out = [], said = new Set([answerText(q.item).toLowerCase()]);
  for (const x of pool) {
    if (x.id === q.id || x.item.sk?.[0] !== skill || x.passage || said.has(answerText(x.item).toLowerCase())) continue;
    const bits = sentenceOf(x.item, null, topic);
    if (!bits) continue;
    said.add(answerText(x.item).toLowerCase()); out.push(bits);
    if (out.length === 2) break;
  }
  return out;
}

/** Skill with the way to its theory and to a training of it. */
function Rule({ exam, topic, skill, children }) {
  const s = skillOf(skill);
  return (
    <div class="prep-rule">
      <p>Навык: <strong>{skillTitle(skill)}</strong></p>
      <div class="exm-buttons">
        {s?.lesson && <Button size="s" variant="secondary" icon={BookOpen} href={href(`/grammar/${s.lesson}`)}>Открыть правило</Button>}
        {!s?.lesson && topic && <Button size="s" variant="secondary" icon={BookOpen} href={href(`/exams/${exam.id}/${topic.id}`)}>Теория к заданию</Button>}
        {children}
      </div>
    </div>
  );
}

/**
 * `q`: the question, `value`: the answer given. `train`: show the button of the training at once (not inside another
 * training, where it would throw the round away).
 */
export function Explain({ exam, topic, q, value, right, train = true, open: opened = false }) {
  const [open, setOpen] = useState(opened);
  const { item } = q, skill = item.sk?.[0];
  if (!skill) return null;
  return (
    <div class={cx('prep-more', open && 'is-open')}>
      <button type="button" class="prep-more__toggle" aria-expanded={open} onClick={() => setOpen(!open)}><span>{open ? 'Свернуть разбор' : 'Подробный разбор'}</span><ChevronDown class="exm-chev" aria-hidden="true" /></button>
      {open && <Body exam={exam} topic={topic} q={q} value={value} right={right} train={train} />}
    </div>
  );
}

function Body({ exam, topic, q, value, right, train }) {
  const { item, passage } = q, answered = isAnswered(item, value), skill = item.sk[0];
  const file = useAsync(() => (topic ? getLessonFile(topic.file).catch(() => null) : null), [topic?.file]);
  const pool = useMemo(() => (file.data ? poolOf([file.data]) : null), [file.data]);
  const bits = sentenceOf(item, passage, topic?.id), proof = topic?.id === 'a15-a18' ? proofOf(item, passage) : null;
  const more = useMemo(() => (pool && item.type !== 'essay' ? examplesOf(pool, q, topic?.id) : []), [pool, q]);
  const wrong = item.options?.map((o, i) => ({ o, i, why: item.whyNot?.[i] })).filter((x) => x.i !== item.answer && x.why) ?? [];
  return (
    <div class="prep-more__body">
      {bits && <section><h3>{item.type === 'error' || topic?.id === 'b9-b18' ? 'Как было и как правильно' : 'Предложение целиком'}</h3><p class="prep-sentence"><Marked bits={bits} /></p>{(item.type === 'error' || topic?.id === 'b9-b18') && <p class="muted" lang="en"><GlossText text={plainOf(bits)} /></p>}</section>}
      {proof && <section><h3>Где это в тексте</h3><p class="muted">{proof.paragraphs > 1 ? `Абзац ${proof.paragraph} из ${proof.paragraphs}` : 'В тексте'}</p><blockquote class="prep-quote" lang="en">{proof.before}<mark class="prep-proof">{proof.quote}</mark>{proof.after}</blockquote><p>В ответе та же мысль сказана другими словами: <Txt as="strong" text={item.options?.[item.answer] ?? answerText(item)} />.</p></section>}
      {answered && !right && item.type !== 'choice' && item.type !== 'error' && <section><h3>Твой ответ</h3><p><Txt text={String(value)} gloss={false} /> не подходит. Сравни с верным: <Txt as="strong" text={answerText(item)} />.</p></section>}
      {baseOf(item) && <section><h3>Как образовано слово</h3><WordBuild item={item} pool={pool} /></section>}
      {wrong.length > 0 && <section><h3>Почему не другие варианты</h3><ul class="prep-wrong">{wrong.map((x) => <li key={x.i}><span class="exm-opt__l" aria-hidden="true">{letter(x.i)}</span><span><Txt text={x.o} gloss={false} /><Txt as="span" class="muted" text={x.why} gloss={false} /></span></li>)}</ul></section>}
      {more.length > 0 && <section><h3>Ещё предложения на это правило</h3><ul class="lx-list">{more.map((b, i) => <li key={i}><Marked bits={b} /></li>)}</ul></section>}
      <Rule exam={exam} topic={topic} skill={skill}>
        {train && <Button size="s" icon={Dumbbell} href={href(`/exams/${exam.id}/train?mode=weak&skills=${skill}&n=10`)}>Потренировать сейчас</Button>}
      </Rule>
    </div>
  );
}

/** «Почему ошибся»: the learner's own mark, and «Я угадал» after a right answer. */
export function SelfMark({ exam, topic, id, right, marked = null }) {
  const [said, say] = useState(marked);
  const mark = (reason) => { recordMark(exam, topic, id, reason); say(reason); };
  if (right) {
    return said === 'guess' ? <p class="muted" role="status">Отмечено: угадал. Такое задание ещё вернётся.</p>
      : <button type="button" class="link-btn" onClick={() => mark('guess')}>Я угадал</button>;
  }
  return (
    <div class="prep-mark" role="group" aria-label="Почему ошибся">
      <span class="muted">Почему ошибся?</span>
      {Object.entries(REASONS).filter(([k]) => k !== 'guess').map(([k, title]) => (
        <button type="button" key={k} class={cx('chip', 'chip--interactive', said === k && 'is-active')} aria-pressed={said === k} onClick={() => mark(k)}>{title}</button>
      ))}
    </div>
  );
}
