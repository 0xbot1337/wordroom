// «Гайд» (/guide): how to study, every feature of the site by hub (lib/features.js) with the way to it, how
// repetition works and keyboard shortcuts. The tour of the site starts from here.
import { useId, useState } from 'preact/hooks';
import { ArrowRight, Keyboard, Lightbulb, MapPin, Menu, Play, Repeat, Languages } from 'lucide-preact';
import { Button, Card, Kbd, SearchField } from '../../components/index.js';
import { settings } from '../../lib/store.js';
import { useDocumentTitle } from '../../lib/hooks.js';
import { material } from '../../lib/content.js';
import { FEATURES, GERMAN_FEATURES, openFeature, placeOf, searchFeatures, showFeature, soonFeatures } from '../../lib/features.js';
import { soonCourses } from '../../lib/courses.js';
import { currentHubs } from '../../shell/Chrome.jsx';
import { GERMAN_TOUR, TOUR_STEPS, startTour } from './tour.js';
import { ROUTINE as baseRoutine, SHORTCUTS, REPETITION as baseRepetition, HINTS as baseHints } from './guide-data.js';
import './guide.css';

function Block({ icon: Icon, title, children, lead }) {
  const id = useId();
  return (
    <section class="guide-block" aria-labelledby={`g-${id}`}>
      <h2 id={`g-${id}`} class="guide-block__title">
        {Icon && <Icon aria-hidden="true" />}
        {title}
      </h2>
      {lead && <p class="muted guide-block__lead">{lead}</p>}
      {children}
    </section>
  );
}

function Feature({ feature, hubs }) {
  const place = placeOf(feature, hubs);
  return (
    <li class="guide-feature">
      <div class="guide-feature__text">
        <h4>{feature.title}</h4>
        <p class="muted">{feature.text}</p>
      </div>
      <div class="guide-feature__actions">
        <Button variant="soft" onClick={() => showFeature(feature, hubs)} aria-label={`Показать, где «${feature.title}»`}>Показать</Button>
        {place.path && <Button variant="ghost" iconRight={ArrowRight} onClick={() => openFeature(feature, hubs)} aria-label={`Открыть «${feature.title}»`}>Открыть</Button>}
      </div>
    </li>
  );
}

function FeatureGroup({ icon: Icon, title, features, hubs, open }) {
  if (!features.length) return null;
  return (
    <details class="guide-group card" open={open}>
      <summary><Icon aria-hidden="true" /><h3>{title}</h3><span class="muted tabular">{features.length}</span></summary>
      <ul role="list">{features.map((f) => <Feature key={f.id} feature={f} hubs={hubs} />)}</ul>
    </details>
  );
}

export default function Guide() {
  useDocumentTitle('Гайд');
  const [query, setQuery] = useState('');
  const { routine, paragraphs, items } = material('lesson:guide', { routine: baseRoutine, paragraphs: baseRepetition, items: baseHints });
  const hubs = currentHubs();
  const german = settings.value.course === 'de';
  const soon = soonCourses.some((c) => c.id === settings.value.course);
  const all = german ? GERMAN_FEATURES : soon ? soonFeatures(hubs) : FEATURES;
  const found = query.trim() ? searchFeatures(query, all) : null;
  return (
    <div class="page guide">
      <header class="page-head">
        <div class="page-head__text">
          <h1>Гайд</h1>
          <p class="page-head__lead">Все функции сайта. Кнопка «Показать» проведёт тебя к нужному месту шаг за шагом.</p>
        </div>
        <div class="page-head__actions">
          {!soon && <Button variant="secondary" icon={Play} onClick={() => startTour(german ? GERMAN_TOUR : TOUR_STEPS)}>Тур по сайту</Button>}
        </div>
      </header>

      <Block icon={MapPin} title="Функции по разделам">
        <SearchField value={query} onInput={setQuery} label="Поиск по гайду" placeholder="Например, озвучка" hotkey={null} />
        {found
          ? <ul role="list" class="guide-found card">{found.length ? found.map((f) => <Feature key={f.id} feature={f} hubs={hubs} />) : <li class="muted">Ничего не нашлось. Попробуй другое слово.</li>}</ul>
          : (
            <div class="guide-groups">
              {hubs.map((h, i) => <FeatureGroup key={h.id} icon={h.icon} title={h.label} hubs={hubs} features={all.filter((f) => f.hub === h.id)} open={i === 0} />)}
              <FeatureGroup icon={Menu} title="На любой странице" hubs={hubs} features={all.filter((f) => f.tool)} />
            </div>
          )}
      </Block>

      <Block icon={Lightbulb} title="Как заниматься" lead="Регулярность важнее длины.">
        {german ? <p>Начни с десяти слов. Сохраняй трудные слова вместе с артиклем и придумывай фразу с каждым. Завтра начни с повторения.</p> : (
          <ol class="guide-routine">
            {routine.map((r, i) => (
              <li key={r.title} class="guide-routine__item">
                <span class="guide-routine__n" aria-hidden="true">{i + 1}</span>
                <div><h3>{r.title}</h3><p class="muted">{r.text}</p></div>
              </li>
            ))}
          </ol>
        )}
      </Block>

      <Block icon={Repeat} title="Интервальные повторения">
        <Card padding="l" class="guide-prose">{paragraphs.map((p) => <p key={p}>{p}</p>)}</Card>
      </Block>

      <Block icon={Languages} title="Переводы и подсказки">
        <Card padding="l" class="guide-prose">{items.map((p) => <p key={p}>{p}</p>)}</Card>
      </Block>

      <Block icon={Keyboard} title="Горячие клавиши" lead="Работают на компьютере, пока ты не печатаешь в поле.">
        <Card padding="l">
          <dl class="guide-keys">
            {SHORTCUTS.map((g) => (
              <div key={g.group} class="guide-keys__group">
                <dt>{g.group}</dt>
                {g.items.map((it) => (
                  <dd key={it.text}>
                    <span class="guide-keys__keys">{it.keys.map((k) => <Kbd key={k}>{k}</Kbd>)}</span>
                    <span>{it.text}</span>
                  </dd>
                ))}
              </div>
            ))}
          </dl>
        </Card>
      </Block>
    </div>
  );
}
