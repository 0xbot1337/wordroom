import { useRef } from 'preact/hooks';
import { cx } from './cx.js';

/**
 * Tabs (WAI-ARIA tabs pattern, automatic activation, arrow keys / Home / End).
 *   <Tabs id="lib" label="Списки" value={tab} onChange={setTab}
 *     tabs={[{ id: 'all', label: 'Все' }, { id: 'fav', label: 'Избранное', count: 4 }]} />
 *   <TabPanel tabsId="lib" id="all" active={tab === 'all'}>…</TabPanel>
 * For tabs that are links (route-driven), pass `href` per tab instead of onChange.
 */
export function Tabs({ id, tabs = [], value, onChange, label, class: className }) {
  const ref = useRef(null);
  const focusTab = (tabId) => requestAnimationFrame(() => ref.current?.querySelector(`[data-tab="${CSS.escape(tabId)}"]`)?.focus());
  const onKeyDown = (e) => {
    const i = tabs.findIndex((t) => t.id === value);
    let next = null;
    if (e.key === 'ArrowRight') next = tabs[(i + 1) % tabs.length];
    else if (e.key === 'ArrowLeft') next = tabs[(i - 1 + tabs.length) % tabs.length];
    else if (e.key === 'Home') next = tabs[0];
    else if (e.key === 'End') next = tabs[tabs.length - 1];
    if (!next) return;
    e.preventDefault();
    if (next.href) location.hash = next.href.replace(/^#/, '');
    else onChange?.(next.id);
    focusTab(next.id);
  };
  return (
    <div ref={ref} role="tablist" aria-label={label} class={cx('tabs', className)} onKeyDown={onKeyDown}>
      {tabs.map((t) => {
        const selected = t.id === value;
        const Tag = t.href ? 'a' : 'button';
        return (
          <Tag
            key={t.id}
            role="tab"
            id={`${id}-tab-${t.id}`}
            data-tab={t.id}
            aria-selected={selected}
            aria-controls={`${id}-panel-${t.id}`}
            tabIndex={selected ? 0 : -1}
            class={cx('tabs__tab', selected && 'is-selected')}
            type={t.href ? undefined : 'button'}
            href={t.href}
            onClick={t.href ? undefined : () => onChange?.(t.id)}
          >
            <span>{t.label}</span>
            {t.count != null && <span class="tabs__count">{t.count}</span>}
          </Tag>
        );
      })}
    </div>
  );
}

export function TabPanel({ tabsId, id, active, children, class: className }) {
  return (
    <div role="tabpanel" id={`${tabsId}-panel-${id}`} aria-labelledby={`${tabsId}-tab-${id}`} hidden={!active} tabIndex={0} class={cx('tabs__panel', className)}>
      {active ? children : null}
    </div>
  );
}
