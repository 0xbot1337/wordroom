// Word page ("/word/:id", optional ?c=custom|phrasal|images for non-dictionary items).
// Full entry (study/WordDetails) with «Учить это слово» (a one-word learning session right here,
// in session mode), «Добавить в повторение», a link to the word map and the word's local graph.
// variant="sheet": rendered inside the shell's word sheet — no page wrapper, no h1.
import { useEffect, useState } from 'preact/hooks';
import { ChevronLeft, GraduationCap, CalendarPlus, Network, CalendarCheck } from 'lucide-preact';
import { Button } from '../../components/index.js';
import { progress } from '../../lib/store.js';
import { setStatus } from '../../lib/study.js';
import { href, useSessionMode, canGoBack, back } from '../../lib/router.js';
import { toastSuccess } from '../../lib/toast.js';
import { pageTitle } from '../../lib/ui.js';
import { WordDetails, SessionPlayer } from '../../study/index.js';
import LocalGraph from '../map/LocalGraph.jsx';
import './word.css';

const COLLECTIONS = ['words', 'phrasal', 'images', 'custom', 'colloc'];

/** Pure: which study actions a progress item allows. */
export function studyActions(p) {
  const status = p?.status ?? 'new';
  const scheduled = Boolean(p?.card) && (status === 'learning' || status === 'review');
  return {
    scheduled,
    canLearn: !scheduled,
    canReview: !scheduled,
  };
}

export default function Word({ params = {}, query = {}, variant = 'page' }) {
  const id = params.id;
  const c = COLLECTIONS.includes(query.c) ? query.c : 'words';
  const [learning, setLearning] = useState(0); // >0: session key
  useSessionMode(learning > 0);
  useEffect(() => {
    if (variant === 'sheet' || c !== 'words' || !id) return undefined;
    pageTitle.value = String(id).slice(String(id).indexOf(':') + 1);
    return () => { if (pageTitle.peek()) pageTitle.value = null; };
  }, [id, c, variant]);

  if (variant === 'sheet') return <WordDetails collection={c} id={id} variant="sheet" />;

  if (learning > 0) {
    return (
      <SessionPlayer
        key={learning}
        queue={{ reviews: [], fresh: [{ c, id }] }}
        title="Новое слово"
        mode="learn"
        goal={false}
        onExit={() => setLearning(0)}
      />
    );
  }

  const p = progress.value.get(`${c}:${id}`) ?? null;
  const actions = studyActions(p);

  const addToReview = () => {
    setStatus(c, id, 'review');
    toastSuccess('Слово добавлено в повторение на сегодня');
  };

  const backLink = canGoBack()
    ? <button type="button" class="btn btn--ghost btn--m word-back" onClick={() => back('/library')}><ChevronLeft class="btn__icon" aria-hidden="true" /><span class="btn__label">Назад</span></button>
    : <a class="btn btn--ghost btn--m word-back" href={href('/library')}><ChevronLeft class="btn__icon" aria-hidden="true" /><span class="btn__label">Словарь</span></a>;

  return (
    <div class="page word-page">
      <div class="word-toolbar" role="toolbar" aria-label="Действия со словом">
        {backLink}
        <div class="word-toolbar__actions">
          {actions.canLearn && <Button icon={GraduationCap} onClick={() => setLearning((n) => n + 1)}>Учить это слово</Button>}
          {actions.canReview && <Button variant="secondary" icon={CalendarPlus} onClick={addToReview}>Добавить в повторение</Button>}
          {actions.scheduled && (
            <span class="word-scheduled"><CalendarCheck aria-hidden="true" />Слово в повторении</span>
          )}
          {c === 'words' && <Button variant="ghost" icon={Network} href={href(`/map/${encodeURIComponent(id)}`)}>Показать на карте</Button>}
        </div>
      </div>

      <WordDetails collection={c} id={id} variant="page" />

      {c === 'words' && (
        <div class="word-graph">
          {/* LocalGraph has its own «Связи» heading and «На карте» link. */}
          <LocalGraph id={id} />
        </div>
      )}
    </div>
  );
}
