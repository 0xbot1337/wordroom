// «Занятие дня» (/learn) and «Повторение» (/review) — session mode (meta.session).
//   /learn                         the daily lesson: due reviews + new words, collocations and phrasal verbs,
//                                  planned by lib/daily-plan.js for settings.dailyMinutes / dailyContent
//   ?more=5                        «Ещё 5 минут» after the lesson
//   /review                        due reviews only
//   ?level=B1&n=20                 new words of one level (plus its due reviews on /learn)
//   ?collection=phrasal|images|custom&scope=<group|deck|list>   one collection / group / deck / list
//   ?n=10 (no scope)               «Ещё 10 слов» after the daily plan
// The queue is built here (plan.js → lib/session.js) and run by study/SessionPlayer.
import { draftForToday } from '../../study/checkpoint.js';
import { CalendarCheck, Plus } from 'lucide-preact';
import { useMemo } from 'preact/hooks';
import { schedule, duration } from '../path/plan.js';
import { theory, progress, settings, daily, reviews } from '../../lib/store.js';
import { useAsync } from '../../lib/hooks.js';
import { back, navigate } from '../../lib/router.js';
import { useHotkeys } from '../../lib/hotkeys.js';
import { toast } from '../../lib/toast.js';
import { COLLECTIONS, REVIEW_FORMS, countLabel } from '../../lib/labels.js';
import { isDue } from '../../lib/srs.js';
import { SessionBar, Skeleton, EmptyState, ErrorState, Button } from '../../components/index.js';
import { SessionPlayer } from '../../study/index.js';
import { parseLearnQuery, buildLearnPlan, learnQuery, MORE_N, EXTRA_MINUTES } from './plan.js';

/** Session heading: «Занятие дня», «Повторение», «Новые слова: B1», «Фразовые глаголы: UP». */
export function sessionTitle(review, q) {
  const base = review ? 'Повторение' : q.scoped || q.n ? 'Новые слова' : 'Занятие дня';
  if (q.level) return `${base}: ${q.level}`;
  if (q.collection !== 'words') {
    const name = COLLECTIONS[q.collection] ?? q.collection;
    return review ? `${base}: ${name.toLowerCase()}` : name;
  }
  return base;
}

export default function Learn({ route, query = {} }) {
  const review = route?.name === 'review';
  const q = parseLearnQuery(query);
  const sig = `${review ? 'r' : 'l'}|${learnQuery(q)}`;
  const title = sessionTitle(review, q);
  const restored = useMemo(()=>!review&&!q.scoped&&!q.n&&!q.more ? draftForToday() : null,[sig]);
  const tasks=useMemo(()=>review||q.scoped||q.n||q.more||settings.peek().usePath===false?[]:
    schedule(theory.peek().path,settings.peek()).tasks,[sig]);

  const plan = useAsync(
    () => restored ? Promise.resolve({queue:restored.session,sessionMode:'daily',goal:true}) : buildLearnPlan({
      mode: review ? 'review' : 'learn',
      query: q,
      items: progress.peek(),
      settings: {...settings.peek(),pathMinutes:tasks.reduce((n,k)=>n+duration[k],0)},
      daily: daily.peek(),
      reviewLog: reviews.peek(),
    }),
    [sig],
  );

  const lesson = !review && !q.scoped && !q.n; // the daily lesson (and «Ещё 5 минут»)
  const onMore = async () => {
    try {
      const next = await buildLearnPlan({
        mode: 'learn',
        query: lesson ? { ...q, more: EXTRA_MINUTES } : { ...q, n: MORE_N },
        items: progress.peek(),
        settings: settings.peek(),
        daily: daily.peek(),
        reviewLog: reviews.peek(),
        extra: true,
      });
      if (next.empty) {
        toast(q.scoped ? 'Новых слов в этом наборе больше нет.' : 'На сегодня всё: новых слов и повторений больше нет. Загляни завтра.');
        return null;
      }
      return next.queue;
    } catch (err) {
      toast(err?.message || 'Не получилось подобрать слова. Попробуй ещё раз.', { tone: 'error' });
      return null;
    }
  };

  if (plan.loading || plan.error || plan.data?.empty) {
    return (
      <SessionShell title={title}>
        {plan.loading && (
          <div class="study-stage__wait" aria-busy="true">
            <Skeleton variant="card" height={320} label="Готовим занятие…" />
          </div>
        )}
        {plan.error && <ErrorState error={plan.error} onRetry={plan.reload} />}
        {!plan.loading && !plan.error && plan.data?.empty && <Nothing review={review} q={q} />}
      </SessionShell>
    );
  }

  const { queue, collection, sessionMode, goal } = plan.data;
  return (
    <SessionPlayer
      key={sig}
      queue={queue}
      collection={collection}
      title={title}
      mode={sessionMode}
      goal={goal}
      resumeDaily={sessionMode==='daily'}
      restored={restored}
      activities={restored?.activities??tasks}
      onMore={onMore}
      moreLabel={lesson ? `Ещё ${EXTRA_MINUTES} минут` : `Ещё ${MORE_N} слов`}
      onExit={() => back('/')}
    />
  );
}

/** Session-mode frame for the waiting / empty / error states (same bar as the player). */
function SessionShell({ title, children }) {
  useHotkeys({ Escape: () => back('/') });
  return (
    <div class="session study-session">
      <SessionBar done={0} total={0} onClose={() => back('/')} closeLabel="Закрыть" />
      <div class="study-stage">
        <h1 class="visually-hidden">{title}</h1>
        {children}
      </div>
    </div>
  );
}

function Nothing({ review, q }) {
  const more = `/learn?${learnQuery(q.scoped || q.n || review ? { ...q, n: MORE_N } : { more: EXTRA_MINUTES })}`;
  if (review) {
    return (
      <EmptyState
        icon={CalendarCheck}
        title="Повторять пока нечего"
        text="Все слова повторены вовремя. Следующие повторения появятся на странице «Сегодня»."
        action={(
          <div class="row">
            <Button icon={Plus} onClick={() => navigate(more, { replace: true })}>Учить новые слова</Button>
            <Button variant="secondary" onClick={() => back('/')}>К плану на сегодня</Button>
          </div>
        )}
      />
    );
  }
  if (q.scoped || q.n) {
    return (
      <EmptyState
        icon={CalendarCheck}
        title="В этом наборе новых слов нет"
        text="Все слова отсюда уже изучены или отмечены как знакомые. Выбери другой набор или повтори изученное."
        action={(
          <div class="row">
            <Button onClick={() => back('/')}>К плану на сегодня</Button>
            <Button variant="secondary" onClick={() => navigate('/library', { replace: true })}>Открыть словарь</Button>
          </div>
        )}
      />
    );
  }
  const due = [...progress.value.values()].filter((it) => isDue(it, new Date())).length;
  return (
    <EmptyState
      icon={CalendarCheck}
      title="План на сегодня выполнен"
      text={due
        ? `Новое на сегодня изучено. Ждут повторения ещё ${countLabel(due, REVIEW_FORMS)}: они разойдутся по следующим занятиям, а часть можно повторить сейчас.`
        : 'Повторений больше нет, новое на сегодня изучено. Если есть время, можно позаниматься ещё.'}
      action={(
        <div class="row">
          {due > 0 && <Button onClick={() => navigate(`/review?n=${Math.min(20, due)}`, { replace: true })}>Повторить {Math.min(20, due)}</Button>}
          <Button icon={Plus} variant={due ? 'secondary' : 'primary'} onClick={() => navigate(more, { replace: true })}>Ещё {EXTRA_MINUTES} минут</Button>
          <Button variant="secondary" onClick={() => back('/')}>К плану на сегодня</Button>
        </div>
      )}
    />
  );
}
