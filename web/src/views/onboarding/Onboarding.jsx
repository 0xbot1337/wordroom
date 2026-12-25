// Знакомство (/onboarding?step=1|2|3): what Wordroom is → level (test or own choice) → daily goal.
// The step lives in the query, so Back works and every step can be opened directly.
// «Готово» writes settings { onboardingDone, level, dailyNew } in one update.
import { InviteNote } from '../partner/InviteNote.jsx';
import { useEffect, useRef, useState } from 'preact/hooks';
import { BookOpen, Blocks, Image, Waypoints, WifiOff, Gauge, ListChecks, ArrowLeft } from 'lucide-preact';
import { Button, Card, ErrorState, Logo, ProgressBar, Skeleton, LegalLinks } from '../../components/index.js';
import { getManifest, getPlacement } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { navigate, href, useBareMode } from '../../lib/router.js';
import { settings, progress, updateSettings } from '../../lib/store.js';
import { LEVELS, LEVEL_NAMES, countLabel, plural, MINUTE_FORMS, WORD_FORMS } from '../../lib/labels.js';
import { cx } from '../../components/cx.js';
import {planHelp} from '../../study/checkpoint.js';
import { sampleWords, GOALS, goalMinutes, lessonMinutes } from './samples.js';
import './onboarding.css';

const TOTAL = 3;

export default function Onboarding({ query = {} }) {
  const step = Math.min(TOTAL, Math.max(1, Number.parseInt(query.step, 10) || 1));
  const loaded = useAsync(() => Promise.all([getManifest(), getPlacement().catch(() => null)]), []);
  const [manifest, placement] = loaded.data ?? [];
  const headRef = useRef(null);
  // First visit: the guard keeps every other section closed until onboarding ends, so the main
  // navigation is hidden (it would only bounce back here). Restarting from Settings keeps it.
  const [bare] = useState(() => !settings.peek().onboardingDone && progress.peek().size === 0);
  useBareMode(bare);
  useEffect(() => {
    // New step: move focus to its heading (the shell only does this on path changes).
    if (step > 1 || query.step) requestAnimationFrame(() => headRef.current?.focus({ preventScroll: true }));
  }, [step]);

  const [course,choose]=useState(settings.peek().course==='de'?'de':'en');
  const begin=()=>{
    updateSettings({course});
    if(course==='de')navigate('/de',{replace:true});
    else go(2);
  };
  const go = (n) => navigate(`/onboarding?step=${n}`);
  const skip = () => {
    if(step===1 && course==='de')return begin();
    updateSettings({ onboardingDone: true });
    navigate('/', { replace: true });
  };

  return (
    <div class="page ob">
      {bare && (
        <div class="ob__brand">
          <a class="ob__logo" href={href('/')} aria-label="Wordroom">
            <Logo size={28} />
            <span>Wordroom</span>
          </a>
          <a class="ob__signin" href={href('/account')}>Уже есть аккаунт? Войти</a>
        </div>
      )}
      <InviteNote link />
      <div class="ob__top">
        <p class="ob__count" id="ob-step">Шаг {step} из {course==='de'?1:TOTAL}</p>
        <ProgressBar class="ob__progress" size="s" value={step} max={course==='de'?1:TOTAL} label="Знакомство" valueText={`Шаг ${step} из ${course==='de'?1:TOTAL}`} />
        <Button variant="ghost" class="ob__skip" onClick={skip}>Пропустить</Button>
      </div>

      {step===1 && <div class="palette-pick" role="group" aria-label="Язык курса">
        <strong>Какой язык хочешь учить?</strong>
        {activeCourses.map(c=><button key={c.id} type="button" aria-pressed={course===c.id} onClick={()=>choose(c.id)}>{c.title}</button>)}
      </div>}
      {loaded.error && step === 1 && course==='en' ? (
        <ErrorState error={loaded.error} onRetry={loaded.reload} />
      ) : step === 1 ? (
        <StepIntro headRef={headRef} manifest={manifest} slow={loaded.slow} course={course} onNext={begin} />
      ) : step === 2 ? (
        <StepLevel headRef={headRef} manifest={manifest} placement={placement} onBack={() => go(1)} onNext={() => go(3)} />
      ) : (
        <StepGoal headRef={headRef} onBack={() => go(2)} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- step 1
import { material,welcome } from '../../lib/content.js';
import {activeCourses} from '../../lib/courses.js';
import { THEMES } from '../../lib/labels.js';
import { release } from '../guide/News.jsx';
function StepIntro({ headRef, manifest, slow, onNext, course }) {
  const intro=material('lesson:welcome',welcome);
  const c = manifest?.counts;
  const items = c
    ? [
      { icon: BookOpen, text: `${countLabel(c.total ?? 0, WORD_FORMS)} от A1 до C2 с переводом, примерами и произношением` },
      { icon: Blocks, text: `${countLabel(c.phrasal ?? 0, ['фразовый глагол', 'фразовых глагола', 'фразовых глаголов'])} с объяснением частиц` },
      { icon: Image, text: `${countLabel(c.images ?? 0, ['слово или выражение', 'слова и выражения', 'слов и выражений'])} с картинок` },
      { icon: Waypoints, text: `Карта слов: ${countLabel(c.graphEdges ?? 0, ['связь', 'связи', 'связей'])} между синонимами, антонимами и родственными словами` },
      { icon: WifiOff, text: 'Можно заниматься без регистрации. Для занятий без сети скачай материалы в настройках.' },
    ]
    : null;
  return (
    <section class="ob-step" aria-labelledby="ob-h">
      <h1 id="ob-h" ref={headRef} tabIndex={-1} class="ob-step__title">{course==='de'?'Wordroom · Deutsch':intro.title}</h1>
      <p class="ob-step__lead">
        {course==='de'?'Выбери тему и начни с короткого занятия или проверки словарного запаса.':intro.text}
      </p>
      <details class="ob-more"><summary>Что внутри курса</summary>
      {course==='de'?<p>Немецкие слова с артиклями, озвучка, чтение и отдельная очередь повторений. При желании можно добавить английские подсказки.</p>:<>

      {items ? (
        <ul class="ob-facts">
          {items.map(({ icon: Icon, text }) => (
            <li key={text}>
              <Icon class="ob-facts__icon" aria-hidden="true" />
              <span>{text}</span>
            </li>
          ))}
        </ul>
      ) : slow ? (
        <Skeleton class="ob-facts__skeleton" />
      ) : (
        <div class="ob-facts__skeleton" aria-hidden="true" />
      )}
      </>}
      <p><a href={course==='de'?'/courses/german.html':'/courses/english.html'}>Посмотреть пробный урок</a></p>
      </details>
      <div class="palette-pick" role="group" aria-label="Тема оформления">
        <strong>Выбери тему</strong>
        {Object.entries(THEMES).map(([id,label]) => <button key={id} type="button" data-choice={id}
          aria-pressed={(settings.value.theme || 'system') === id}
          onClick={() => updateSettings({theme:id})}>{label}</button>)}
      </div>
      <div class="ob-actions">
        <Button size="l" onClick={onNext}>Дальше</Button>
      </div>
      <LegalLinks consent class="ob-legal" />
    </section>
  );
}

// ---------------------------------------------------------------- step 2
function StepLevel({ headRef, manifest, placement, onBack, onNext }) {
  const [mode, setMode] = useState(null); // null | 'self'
  const [level, setLevel] = useState(settings.value.level || 'A1');
  const names = { ...LEVEL_NAMES, ...(manifest?.levelNames ?? {}) };
  const samples = sampleWords(placement);
  const done = settings.value.placement;
  const listRef = useRef(null);

  const pickSelf = () => {
    setMode('self');
    requestAnimationFrame(() => listRef.current?.querySelector('[aria-checked="true"]')?.focus());
  };
  const next = () => {
    updateSettings({ level });
    onNext();
  };
  const onKeyDown = (e) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const i = (LEVELS.indexOf(level) + d + LEVELS.length) % LEVELS.length;
    setLevel(LEVELS[i]);
    requestAnimationFrame(() => listRef.current?.querySelector(`[data-level="${LEVELS[i]}"]`)?.focus());
  };

  return (
    <section class="ob-step" aria-labelledby="ob-h">
      <h1 id="ob-h" ref={headRef} tabIndex={-1} class="ob-step__title">С какого уровня начнём?</h1>
      <p class="ob-step__lead">Тест подберёт уровень по словам, которые ты уже знаешь. Если уровень известен, выбери его сам.</p>

      {done?.level && (
        <p class="ob-done">
          Тест пройден: уровень {done.level}, около {countLabel(done.vocab ?? 0, WORD_FORMS)}.
        </p>
      )}

      <div class="ob-paths">
        <Card as="button" padding="l" class="ob-path" onClick={() => navigate('/placement?from=onboarding')}>
          <Gauge class="ob-path__icon" aria-hidden="true" />
          <span class="ob-path__title">{done?.level ? 'Пройти тест уровня ещё раз' : 'Пройти тест уровня (3–15 минут)'}</span>
          <span class="ob-path__text">Быстрый или полный: отметишь знакомые слова и выберешь перевод. Покажет уровень вроде B1+.</span>
        </Card>
        <Card as="button" padding="l" class={cx('ob-path', mode === 'self' && 'is-active')} aria-expanded={mode === 'self'} aria-controls="ob-levels" onClick={pickSelf}>
          <ListChecks class="ob-path__icon" aria-hidden="true" />
          <span class="ob-path__title">Выбрать уровень самому</span>
          <span class="ob-path__text">Шесть уровней от A1 до C2, по три слова из каждого для примера.</span>
        </Card>
      </div>

      <div id="ob-levels" hidden={mode !== 'self'}>
        {mode === 'self' && (
          <>
            <h2 class="ob-sub" id="ob-levels-title">Выбери уровень</h2>
            <div ref={listRef} class="ob-levels" role="radiogroup" aria-labelledby="ob-levels-title" onKeyDown={onKeyDown}>
              {LEVELS.map((l) => {
                const checked = l === level;
                return (
                  <button
                    key={l}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    tabIndex={checked ? 0 : -1}
                    data-level={l}
                    class={cx('ob-level', checked && 'is-checked')}
                    style={{ '--chip-level': `var(--level-${l.toLowerCase()})` }}
                    onClick={() => setLevel(l)}
                  >
                    <span class="ob-level__head">
                      <span class="ob-level__code">{l}</span>
                      <span class="ob-level__name">{names[l]}</span>
                    </span>
                    {samples[l]?.length > 0 && (
                      <span class="ob-level__words" lang="en">
                        {samples[l].map((w) => <span key={w} class="ob-level__word">{w}</span>)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      <div class="ob-actions">
        <Button variant="secondary" size="l" icon={ArrowLeft} onClick={onBack}>Назад</Button>
        {mode === 'self' && <Button size="l" onClick={next}>Дальше: уровень {level}</Button>}
        {mode !== 'self' && done?.level && <Button size="l" onClick={onNext}>Дальше: уровень {settings.value.level}</Button>}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- step 3
function StepGoal({ headRef, onBack }) {
  const current = GOALS.includes(settings.value.dailyNew) ? settings.value.dailyNew : 10;
  const [goal, setGoal] = useState(current);
  const level = settings.value.level || 'A1';
  const groupRef = useRef(null);

  const finish = () => {
    updateSettings({ onboardingDone: true, readNews: release, level, dailyNew: goal, dailyMinutes: Math.min(45,Math.max(5,lessonMinutes(goal))) });
    navigate('/', { replace: true });
  };
  const onKeyDown = (e) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const i = (GOALS.indexOf(goal) + d + GOALS.length) % GOALS.length;
    setGoal(GOALS[i]);
    requestAnimationFrame(() => groupRef.current?.querySelector(`[data-goal="${GOALS[i]}"]`)?.focus());
  };

  return (
    <section class="ob-step" aria-labelledby="ob-h">
      <h1 id="ob-h" ref={headRef} tabIndex={-1} class="ob-step__title">Сколько новых слов в день?</h1>
      <p class="ob-step__lead">
        Начнём с уровня {level} ({LEVEL_NAMES[level]?.toLowerCase()}). Цель можно поменять в настройках; повторения добавятся сами.
      </p>
      <div ref={groupRef} class="ob-goals" role="radiogroup" aria-label="Новых слов в день" onKeyDown={onKeyDown}>
        {GOALS.map((n) => {
          const checked = n === goal;
          const min = goalMinutes(n);
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              data-goal={n}
              class={cx('ob-goal', checked && 'is-checked')}
              onClick={() => setGoal(n)}
            >
              <span class="ob-goal__n tabular">{n}</span>
              <span class="ob-goal__label">{plural(n, ['новое слово', 'новых слова', 'новых слов'])}</span>
              <span class="ob-goal__time">около {countLabel(min, MINUTE_FORMS)}</span>
            </button>
          );
        })}
      </div>
      <p class="ob-goal-note muted">{planHelp}</p>
      <p class="ob-goal-note muted">
        {goal} {plural(goal, ['новое слово', 'новых слова', 'новых слов'])} в день — около {countLabel(goalMinutes(goal), MINUTE_FORMS)} вместе с повторениями.
        {goal >= 20 ? ' Это много: повторений через неделю станет заметно больше.' : ''}
      </p>
      <div class="ob-actions">
        <Button variant="secondary" size="l" icon={ArrowLeft} onClick={onBack}>Назад</Button>
        <Button size="l" onClick={finish}>Начать учиться</Button>
      </div>
    </section>
  );
}
