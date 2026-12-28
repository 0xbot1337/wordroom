// «История языка»: how English became English, in English, with the translation of every paragraph; under it the
// origins of interesting words. #/history and #/history/:chapter.
import { useState } from 'preact/hooks';
import { ArrowLeft, ArrowRight } from 'lucide-preact';
import { AudioButton, Button, Card, GlossText, SearchField, TextSize, Translation, sizeStyle } from '../../components/index.js';
import { useDocumentTitle } from '../../lib/hooks.js';
import { settings, updateSettings } from '../../lib/store.js';
import { href, navigate } from '../../lib/router.js';
import { CHAPTERS } from './chapters.js';
import { ORIGINS } from './origins.js';
import './history.css';

const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

function Question({ q }) {
  const [text, right, ...wrong] = q;
  const [picked, pick] = useState(null);
  const options = [right, ...wrong].sort((a, b) => hash(text + a) - hash(text + b));
  return (
    <div class="hist-q">
      <p lang="en"><strong>{text}</strong></p>
      <div class="hist-options" role="group" aria-label={text}>
        {options.map((o) => (
          <Button key={o} variant={picked && o === right ? 'soft' : 'secondary'} disabled={picked != null} onClick={() => pick(o)}><span lang="en">{o}</span></Button>
        ))}
      </div>
      {picked && <p role="status">{picked === right ? 'Верно.' : <>Пока нет. Правильно: <span lang="en">{right}</span></>}</p>}
    </div>
  );
}

function Chapter({ index }) {
  const c = CHAPTERS[index], next = CHAPTERS[index + 1];
  const done = settings.value.historyDone ?? [];
  useDocumentTitle(c.title);
  const finish = () => {
    if (!done.includes(c.id)) updateSettings({ historyDone: [...done, c.id] });
    navigate(next ? `/history/${next.id}` : '/history');
  };
  return (
    <article class="page stack hist sized" style={sizeStyle(settings.value.reader)}>
      <a class="hist-back" href={href('/history')}><ArrowLeft aria-hidden="true" /> История языка</a>
      <header><p class="muted">{c.years}</p><h1 lang="en">{c.title}</h1><p class="muted">{c.ru}</p></header>
      <TextSize />
      {c.p.map(([en, ru]) => (
        <section key={en} class="hist-p">
          <GlossText as="p" text={en} lang="en" focusable />
          <div class="hist-tools"><AudioButton kind="sentence" text={en} size="s" /><Translation block text={ru} /></div>
        </section>
      ))}
      <Card><h2>Проверь себя</h2>{c.check.map((q) => <Question key={q[0]} q={q} />)}</Card>
      <div class="row"><Button icon={ArrowRight} onClick={finish}>{next ? 'Следующая глава' : 'К списку глав'}</Button></div>
    </article>
  );
}

function Origins() {
  const [query, search] = useState(''), [all, showAll] = useState(false);
  const q = query.trim().toLowerCase();
  const rows = Object.entries(ORIGINS).filter(([w, [en, ru]]) => !q || w.includes(q) || en.toLowerCase().includes(q) || ru.toLowerCase().includes(q));
  return (
    <section class="section" aria-labelledby="hist-words" data-feature="origins">
      <h2 id="hist-words" class="section__title">Откуда взялись слова</h2>
      <SearchField value={query} onInput={(v) => search(typeof v === 'string' ? v : v.currentTarget.value)} placeholder="Слово или язык: arabic, викинги" label="Найти слово" />
      <div class="hist-grid">
        {rows.slice(0, q || all ? undefined : 12).map(([w, [en, ru]]) => (
          <Card key={w}>
            <p class="hist-word"><strong lang="en">{w}</strong> <AudioButton text={w} size="s" /></p>
            <GlossText as="p" text={en} lang="en" />
            <Translation block text={ru} />
          </Card>
        ))}
      </div>
      {!rows.length && <p class="muted">Такого слова здесь пока нет.</p>}
      {!q && !all && <div class="row"><Button variant="secondary" onClick={() => showAll(true)}>Показать все</Button></div>}
    </section>
  );
}

export default function History({ params = {} }) {
  const index = CHAPTERS.findIndex((c) => c.id === params.chapter);
  useDocumentTitle('История английского языка');
  if (index >= 0) return <Chapter key={params.chapter} index={index} />;
  const done = settings.value.historyDone ?? [];
  return (
    <div class="page stack hist">
      <header><h1>История английского языка</h1><p class="muted">Восемь коротких глав на английском. Перевод открывается под каждым абзацем, а любое слово можно нажать.</p></header>
      <ol class="hist-chapters">
        {CHAPTERS.map((c) => (
          <li key={c.id}><a href={href(`/history/${c.id}`)}><small>{c.years}</small><strong lang="en">{c.title}</strong><span class="muted">{c.ru}{done.includes(c.id) ? ' · прочитано' : ''}</span></a></li>
        ))}
      </ol>
      <Origins />
    </div>
  );
}
