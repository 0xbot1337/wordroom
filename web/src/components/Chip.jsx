import { cx } from './cx.js';
import { levelText, levelHint } from '../lib/labels.js';

/**
 * Chip / badge.
 * - static badge: <Chip tone="good">Знаю</Chip>
 * - toggle filter: <Chip selected={on} onClick={toggle}>B1</Chip> (aria-pressed)
 * - link: <Chip href="#/library">…</Chip>
 * tone: 'neutral' | 'accent' | 'good' | 'warn' | 'bad'
 */
export function Chip({ children, selected, onClick, href, tone = 'neutral', icon: Icon, size = 'm', class: className, ...rest }) {
  const cls = cx('chip', `chip--${tone}`, `chip--${size}`, (onClick || href) && 'chip--interactive', selected && 'is-selected', className);
  const inner = (
    <>
      {Icon && <Icon class="chip__icon" aria-hidden="true" />}
      <span class="chip__text">{children}</span>
    </>
  );
  if (href) return <a class={cls} href={href} {...rest}>{inner}</a>;
  if (onClick || selected !== undefined) {
    return (
      <button type="button" class={cls} aria-pressed={selected === undefined ? undefined : Boolean(selected)} onClick={onClick} {...rest}>
        {inner}
      </button>
    );
  }
  return <span class={cls} {...rest}>{inner}</span>;
}

/**
 * CEFR level chip: colour dot + text, never colour alone.
 * lsrc 'freq' shows «≈B2» with the tooltip «уровень оценён по частоте».
 */
export function LevelChip({ level, lsrc, fine = null, size = 'm', class: className, ...rest }) {
  if (!level) return null;
  const key = /^[ABC][12]$/.test(level) ? level.toLowerCase() : 'x';
  const hint = levelHint(level, lsrc, fine);
  return (
    <span class={cx('chip', 'chip--level', `chip--${size}`, lsrc === 'freq' && 'chip--estimated', className)} style={{ '--chip-level': `var(--level-${key})` }} title={hint || undefined} {...rest}>
      <span class="chip__dot" aria-hidden="true" />
      <span class="chip__text">{levelText(level, lsrc, fine)}</span>
      {lsrc === 'freq' && <span class="visually-hidden">, {hint}</span>}
    </span>
  );
}
