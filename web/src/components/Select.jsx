import { createPortal } from 'preact';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Check, ChevronDown } from 'lucide-preact';
import { cx } from './cx.js';

/** Plain text of a vnode child tree. */
function textOf(node) {
  if (node == null || node === false || node === true) return '';
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'object') return textOf(node.props?.children);
  return String(node);
}

/** Flattens <option>/<optgroup> children into rows: { kind: 'group'|'option', … }. */
export function parseChildren(children, out = []) {
  if (children == null || children === false || children === true) return out;
  if (Array.isArray(children)) {
    for (const c of children) parseChildren(c, out);
    return out;
  }
  const t = children.type;
  if (t === 'optgroup') {
    out.push({ kind: 'group', label: children.props.label });
    parseChildren(children.props.children, out);
  } else if (t === 'option') {
    const label = textOf(children.props.children);
    out.push({ kind: 'option', value: String(children.props.value ?? label), label, disabled: Boolean(children.props.disabled) });
  }
  return out;
}

export function buildRows(options, children) {
  if (options) {
    return options.map((o) => ({ kind: 'option', value: String(o.value), label: String(o.label ?? o.value), disabled: Boolean(o.disabled) }));
  }
  return parseChildren(children);
}

/** Next enabled option index from `from` in direction `dir` (no wrap); `from` itself when none. */
export function stepIndex(rows, from, dir) {
  let i = from + dir;
  while (i >= 0 && i < rows.length) {
    if (rows[i].kind === 'option' && !rows[i].disabled) return i;
    i += dir;
  }
  return from;
}

/** First (dir 1) or last (dir -1) enabled option index. */
export const edgeIndex = (rows, dir) => stepIndex(rows, dir > 0 ? -1 : rows.length, dir);

/** Typeahead: first enabled option whose label starts with `prefix`, searching from `from` (wraps). */
export function typeaheadIndex(rows, prefix, from) {
  const p = prefix.toLocaleLowerCase();
  const n = rows.length;
  const start = prefix.length > 1 ? Math.max(from, 0) : from + 1;
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n;
    const r = rows[i];
    if (r.kind === 'option' && !r.disabled && r.label.toLocaleLowerCase().startsWith(p)) return i;
  }
  return -1;
}

/**
 * Accessible select: a button (combobox) that opens a listbox popover (a bottom sheet on phones).
 * options: [{ value, label, disabled }] or children <option>/<optgroup>. onChange receives the
 * string value. Extra props (id, aria-*, title) go to the button, so <Field> labels work.
 * Keys: ↑ ↓ Home End, Enter/Space choose, Esc close, letters jump (typeahead).
 */
export function Select({
  options, value, onChange, children, class: className, size = 'm', disabled = false, placeholder = '',
  renderValue, renderOption, popupClass, minPopupWidth = 180, ...rest
}) {
  const uid = useId();
  const listId = `sel-${uid}`;
  const rows = useMemo(() => buildRows(options, children), [options, children]);
  const current = String(value ?? '');
  const selIndex = rows.findIndex((r) => r.kind === 'option' && r.value === current);
  const selected = selIndex >= 0 ? rows[selIndex] : null;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [pos, setPos] = useState(null);
  const btnRef = useRef(null);
  const popRef = useRef(null);
  const typed = useRef({ text: '', at: 0 });
  const phone = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width: 767px)').matches);

  const openList = () => {
    if (disabled) return;
    setActive(selIndex >= 0 ? selIndex : edgeIndex(rows, 1));
    setOpen(true);
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) btnRef.current?.focus({ preventScroll: true });
  };
  const choose = (i) => {
    const r = rows[i];
    if (!r || r.kind !== 'option' || r.disabled) return;
    setOpen(false);
    btnRef.current?.focus({ preventScroll: true });
    if (r.value !== current) onChange?.(r.value);
  };

  // Place under (or above) the button; a bottom sheet on phones.
  useLayoutEffect(() => {
    if (!open) { setPos(null); return; }
    if (!btnRef.current) return;
    if (phone()) { setPos({ sheet: true }); return; }
    const rect = btnRef.current.getBoundingClientRect();
    const vh = window.innerHeight;
    const below = vh - rect.bottom - 12;
    const above = rect.top - 12;
    const up = below < 200 && above > below;
    const width = Math.min(window.innerWidth - 16, Math.max(rect.width, minPopupWidth));
    setPos({
      left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
      width,
      maxHeight: Math.max(120, Math.min(320, up ? above : below)),
      ...(up ? { bottom: vh - rect.top + 4 } : { top: rect.bottom + 4 }),
    });
  }, [open, minPopupWidth]);

  // Dismiss on outside press, resize, or scrolling of the page behind.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (popRef.current?.contains(e.target) || btnRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onScroll = (e) => { if (!popRef.current?.contains(e.target)) setOpen(false); };
    const onResize = () => setOpen(false);
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  useEffect(() => {
    if (open && active >= 0) popRef.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [open, active, pos]);

  function typeahead(ch) {
    const now = Date.now();
    const t = typed.current;
    t.text = now - t.at > 700 ? ch : t.text + ch;
    t.at = now;
    const i = typeaheadIndex(rows, t.text, active >= 0 ? active : selIndex);
    if (i >= 0) setActive(i);
  }

  const onKeyDown = (e) => {
    if (disabled || e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key;
    if (!open) {
      if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'Enter' || k === ' ') { e.preventDefault(); openList(); }
      else if (k.length === 1) { e.preventDefault(); openList(); typeahead(k); }
      return;
    }
    if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (k === 'Tab') setOpen(false);
    else if (k === 'ArrowDown') { e.preventDefault(); setActive((a) => stepIndex(rows, a, 1)); }
    else if (k === 'ArrowUp') { e.preventDefault(); setActive((a) => stepIndex(rows, a, -1)); }
    else if (k === 'Home') { e.preventDefault(); setActive(edgeIndex(rows, 1)); }
    else if (k === 'End') { e.preventDefault(); setActive(edgeIndex(rows, -1)); }
    else if (k === 'Enter' || k === ' ') { e.preventDefault(); if (active >= 0) choose(active); }
    else if (k.length === 1) { e.preventDefault(); typeahead(k); }
  };

  const { 'aria-label': ariaLabel, 'aria-labelledby': labelledBy, ...btnRest } = rest;
  const popover = open && pos && typeof document !== 'undefined'
    ? createPortal(
        <div class={cx('select-layer', pos.sheet && 'select-layer--sheet')}>
          {pos.sheet && <div class="select-layer__scrim" aria-hidden="true" onPointerDown={() => setOpen(false)} />}
          <div
            ref={popRef}
            id={listId}
            role="listbox"
            aria-label={ariaLabel}
            aria-labelledby={labelledBy}
            class={cx('select-pop', pos.sheet && 'select-pop--sheet', popupClass)}
            style={pos.sheet ? undefined : {
              left: `${pos.left}px`,
              width: `${pos.width}px`,
              maxHeight: `${pos.maxHeight}px`,
              top: pos.top != null ? `${pos.top}px` : undefined,
              bottom: pos.bottom != null ? `${pos.bottom}px` : undefined,
            }}
            onMouseDown={(e) => e.preventDefault()}
          >
            {rows.map((r, i) => (r.kind === 'group' ? (
              <div key={`g${i}`} role="presentation" class="select-pop__group">{r.label}</div>
            ) : (
              <div
                key={`o${i}`}
                id={`${listId}-${i}`}
                role="option"
                aria-label={renderOption ? r.label : undefined}
                data-i={i}
                data-value={r.value}
                aria-selected={i === selIndex}
                aria-disabled={r.disabled || undefined}
                class={cx('select-pop__option', i === active && 'is-active', i === selIndex && 'is-selected', r.disabled && 'is-disabled')}
                onMouseMove={() => { if (!r.disabled && active !== i) setActive(i); }}
                onClick={() => choose(i)}
              >
                <span class="select-pop__label">{renderOption ? renderOption(r) : r.label}</span>
                {i === selIndex && <Check class="select-pop__check" aria-hidden="true" />}
              </div>
            )))}
          </div>
        </div>,
        document.body,
      )
    : null;

  return (
    <div class={cx('select', `select--${size}`, open && 'is-open', className)}>
      <button
        type="button"
        ref={btnRef}
        role="combobox"
        class="select__control"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        aria-label={ariaLabel}
        aria-labelledby={labelledBy}
        data-value={current}
        disabled={disabled}
        onClick={() => (open ? close(false) : openList())}
        onKeyDown={onKeyDown}
        {...btnRest}
      >
        <span class={cx('select__value', !selected && 'select__value--empty')}>
          {selected ? (renderValue ? renderValue(selected) : selected.label) : (placeholder || ' ')}
        </span>
      </button>
      <ChevronDown class="select__chevron" aria-hidden="true" />
      {popover}
    </div>
  );
}
