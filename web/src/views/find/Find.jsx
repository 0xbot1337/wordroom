// Search over the features of the site (Ctrl+K, the magnifier in the menu). A result shows the way to the feature in
// the menu step by step; «Открыть» goes there at once. English words can be looked up in the dictionary from here too.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ArrowRight, BookOpen, Route as RouteIcon, Search } from 'lucide-preact';
import { Button, Dialog, cx } from '../../components/index.js';
import { navigate, route } from '../../lib/router.js';
import { settings } from '../../lib/store.js';
import { courseOf } from '../../lib/courses.js';
import { FEATURES, GERMAN_FEATURES, openFeature, placeOf, searchFeatures, showFeature, soonFeatures } from '../../lib/features.js';
import { currentHubs } from '../../shell/Chrome.jsx';
import './find.css';

const START = ['lesson-size', 'look', 'ct', 'ielts', 'search-word', 'mistakes', 'stats', 'placement'];

export default function Find({ open, onClose }) {
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const input = useRef(null);
  const list = useRef(null);
  useEffect(() => { if (open) { setQuery(''); setAt(0); } }, [open]);
  const hubs = currentHubs();
  const course = courseOf(route.value, settings.value);
  const german = course === 'de';
  const features = useMemo(() => (german ? GERMAN_FEATURES : course === 'en' ? FEATURES : soonFeatures(hubs)), [course]);
  const q = query.trim();
  const found = useMemo(() => (q ? searchFeatures(q, features).slice(0, 12) : START.map((id) => features.find((f) => f.id === id)).filter(Boolean)), [q, features]);
  const word = /^[a-zäöüß][a-zäöüß' -]{1,40}$/i.test(q) && (german || course === 'en') ? q : null;
  const count = found.length + (word ? 1 : 0);
  const active = Math.min(at, count - 1);

  const leave = (fn) => () => { onClose(); fn(); };
  const openWord = leave(() => navigate(`${german ? '/de/dictionary' : '/library'}?q=${encodeURIComponent(word)}`));
  const show = (f) => leave(() => showFeature(f, hubs));
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!count) return;
      const next = (active + (e.key === 'ArrowDown' ? 1 : -1) + count) % count;
      setAt(next);
      list.current?.children[next]?.scrollIntoView?.({ block: 'nearest' });
    } else if (e.key === 'Enter' && count) {
      e.preventDefault();
      if (active < found.length) show(found[active])(); else openWord();
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title="Поиск по сайту" hideTitle size="m" class="find" initialFocus=".find__input">
      <div class="find__box">
        <Search aria-hidden="true" />
        <input
          ref={input}
          class="find__input"
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls="find-list"
          aria-activedescendant={count ? `find-${active}` : undefined}
          aria-label="Что найти"
          placeholder="Что найти?"
          autoComplete="off"
          value={query}
          onInput={(e) => { setQuery(e.currentTarget.value); setAt(0); }}
          onKeyDown={onKeyDown}
        />
      </div>
      <ul id="find-list" ref={list} class="find__list" role="listbox" aria-label="Функции">
        {found.map((f, i) => {
          const place = placeOf(f, hubs);
          const Icon = place.section?.icon ?? place.hub?.icon ?? Search;
          return (
            <li key={f.id} id={`find-${i}`} role="option" aria-selected={i === active} class={cx('find__item', i === active && 'is-active')} onMouseMove={() => setAt(i)}>
              <button type="button" class="find__main" tabIndex={-1} onClick={show(f)}>
                <span class="find__icon" aria-hidden="true"><Icon /></span>
                <span class="find__text">
                  <strong>{f.title}</strong>
                  <span class="find__crumbs">{place.crumbs.join(' → ')}</span>
                  <span class="muted">{f.text}</span>
                </span>
              </button>
              <span class="find__actions">
                <Button variant="soft" icon={RouteIcon} onClick={show(f)}>Показать путь</Button>
                {place.path && <Button variant="ghost" iconRight={ArrowRight} onClick={leave(() => openFeature(f, hubs))}>Открыть</Button>}
              </span>
            </li>
          );
        })}
        {word && (
          <li id={`find-${found.length}`} role="option" aria-selected={active === found.length} class={cx('find__item', active === found.length && 'is-active')} onMouseMove={() => setAt(found.length)}>
            <button type="button" class="find__main" tabIndex={-1} onClick={openWord}>
              <span class="find__icon" aria-hidden="true"><BookOpen /></span>
              <span class="find__text"><strong>Найти «{word}» в словаре</strong></span>
            </button>
          </li>
        )}
      </ul>
      {!count && <p class="muted find__none" role="status">Такой функции не нашлось. Попробуй другое слово, например «озвучка» или «уровень».</p>}
    </Dialog>
  );
}
