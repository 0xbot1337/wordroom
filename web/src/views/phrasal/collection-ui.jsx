// UI pieces shared by «Фразовые глаголы» and «С картинок»: status chip, progress summary,
// study action bar, status filter + search, item rows, template text with gaps.
import './collection.css';
import { Options } from '../../say/Options.jsx';
import { BookOpen, GraduationCap, Layers, ListChecks, PenLine, RotateCcw, ChevronLeft } from 'lucide-preact';
import { Button, Chip, ProgressBar, Segmented, SearchField, AudioButton, cx } from '../../components/index.js';
import { countLabel, formatNumber } from '../../lib/labels.js';
import { STATUS_FILTERS, displayStatus, isDueItem, templateParts } from './model.js';

const STATUS_VIEW = {
  new: { label: 'Новое', tone: 'neutral' },
  learning: { label: 'Учу', tone: 'warn' },
  review: { label: 'Повторяю', tone: 'accent' },
  known: { label: 'Знаю', tone: 'good' },
  paused: { label: 'Отложено', tone: 'neutral' },
};

/** Status chip of one item (text + tone, never colour alone) plus «пора повторить» when due. */
export function StatusChip({ p, now }) {
  const d = displayStatus(p);
  const v = STATUS_VIEW[d];
  return (
    <span class="coll-status">
      <Chip size="s" tone={v.tone}>{v.label}</Chip>
      {isDueItem(p, now) && <Chip size="s" tone="warn">Пора повторить</Chip>}
    </span>
  );
}

/** «Выучено 12 из 40» + bar + the small print (учу, пора повторить). */
export function ProgressSummary({ stats, unit = ['слово', 'слова', 'слов'], size = 'm', class: className }) {
  const { total, learned, learning, due } = stats;
  const text = `Выучено ${formatNumber(learned)} из ${formatNumber(total)}`;
  const extra = [];
  if (learning) extra.push(`учу ${formatNumber(learning)}`);
  if (due) extra.push(`пора повторить ${formatNumber(due)}`);
  return (
    <div class={cx('coll-progress', `coll-progress--${size}`, className)}>
      <div class="coll-progress__line">
        <span class="coll-progress__main">{text}</span>
        {extra.length > 0 && <span class="coll-progress__extra">{extra.join(', ')}</span>}
      </div>
      <ProgressBar value={learned} max={Math.max(total, 1)} tone="good" size="s" label={`Прогресс: ${countLabel(total, unit)}`} valueText={text} />
    </div>
  );
}

/**
 * Study actions of a group / deck: «Учить новые», «Повторить N», Карточки, Тест, Предложения
 * (+ extra buttons, e.g. «Грамматика»).
 */
export function StudyActions({ links, stats, extra = null, sentences = true, label = 'Занятия' }) {
  const nothingNew = stats.fresh === 0;
  return (
    <div class="coll-actions" role="group" aria-label={label}>
      <div class="coll-actions__main">
        {nothingNew ? (
          <Button size="l" variant="secondary" disabled icon={GraduationCap}>Новых не осталось</Button>
        ) : (
          <Button size="l" href={links.learn} icon={GraduationCap}>
            Учить новые
          </Button>
        )}
        {stats.due > 0 && (
          <Button size="l" variant="secondary" href={links.review} icon={RotateCcw}>
            Повторить {formatNumber(stats.due)}
          </Button>
        )}
      </div>
      <Options title="Выбрать упражнение" expanded={nothingNew && !stats.due}>
        <div class="coll-actions__more">
          <Button variant="soft" href={links.cards} icon={Layers}>Карточки</Button>
          <Button variant="soft" href={links.quiz} icon={ListChecks}>Тест</Button>
          {sentences && <Button variant="soft" href={links.sentences} icon={PenLine}>Предложения</Button>}
          {extra}
        </div>
      </Options>
    </div>
  );
}

/** Status filter (segmented) + search over the list. */
export function ListControls({ status, onStatus, q, onQ, counts = null, searchLabel, placeholder }) {
  const options = STATUS_FILTERS.map((o) => ({ ...o, label: counts && counts[o.value] != null ? `${o.label} ${formatNumber(counts[o.value])}` : o.label }));
  return (
    <div class="coll-controls">
      <SearchField value={q} onInput={onQ} label={searchLabel} placeholder={placeholder} hotkey="/" class="coll-controls__search" />
      <div class="coll-controls__filter">
        <Segmented label="Показать" options={options} value={status} onChange={onStatus} size="m" />
      </div>
    </div>
  );
}

/** English text where "..." / "…" become visible gaps («I prefer ___ to ___»). */
export function TemplateText({ en, class: className }) {
  const parts = templateParts(en);
  if (parts.length === 1 && parts[0].text != null) return <span class={className} lang="en">{en}</span>;
  return (
    <span class={className} lang="en">
      {parts.map((p, i) => (p.gap ? <span key={i} class="tpl-gap" role="img" aria-label="пропуск">…</span> : <span key={i}>{p.text}</span>))}
    </span>
  );
}

/**
 * One list row: headword (serif), translation, status, audio, «Подробнее»; `children` go into
 * the expandable notes area (rendered only when `open`).
 */
export function ItemRow({ item, p, now, meta = null, notes = null, open = false, onToggle = null, toggleLabel = 'Грамматика и сочетания', onDetails, sub = null }) {
  const notesId = `notes-${item.key.replace(/[^\w-]/g, '_')}`;
  return (
    <li class={cx('coll-row', open && 'is-open')}>
      <div class="coll-row__main">
        <div class="coll-row__text">
          <p class="coll-row__head">
            <TemplateText en={item.en} class="coll-row__en word" />
            {meta}
          </p>
          <p class="coll-row__ru">{item.ru}</p>
          {sub}
        </div>
        <div class="coll-row__side">
          <StatusChip p={p} now={now} />
          <div class="coll-row__buttons">
            <AudioButton id={item.id} text={item.en.replace(/\.\.\.|…/g, ' ')} size="m" />
            {onToggle && (
              <button type="button" class="btn btn--ghost btn--m coll-row__toggle" aria-expanded={open} aria-controls={notesId} onClick={onToggle}>
                <span class="btn__label">{open ? 'Скрыть' : toggleLabel}</span>
              </button>
            )}
            <button type="button" class="btn btn--ghost btn--m" onClick={onDetails} aria-label={`Подробнее: ${item.en}`}>
              <BookOpen class="btn__icon" aria-hidden="true" />
              <span class="btn__label coll-row__more-label">Подробнее</span>
            </button>
          </div>
        </div>
      </div>
      {onToggle && (
        <div id={notesId} class="coll-row__notes" hidden={!open}>
          {open ? notes : null}
        </div>
      )}
    </li>
  );
}

/** «← Все группы» link above a page heading. */
export function BackLink({ href, children }) {
  return (
    <a class="coll-back" href={href}>
      <ChevronLeft aria-hidden="true" />
      <span>{children}</span>
    </a>
  );
}

/** «Показаны 40 из 120» line with «Показать ещё» for long lists. */
export function MoreButton({ shown, total, onMore, unit }) {
  if (shown >= total) return null;
  return (
    <div class="coll-more">
      <p class="muted">Показано {formatNumber(shown)} из {formatNumber(total)}</p>
      <Button variant="secondary" onClick={onMore}>Показать ещё</Button>
    </div>
  );
}

