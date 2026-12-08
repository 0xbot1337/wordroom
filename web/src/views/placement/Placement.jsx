// Тест уровня (/placement, also /placement?from=onboarding).
// intro (regular page) → stage 1 «Знаешь это слово?» → stage 2 «Выбери перевод» (both in session
// mode, useSessionMode) → result (regular page). Scoring lives in ./scoring.js.
import { useEffect, useRef, useState } from 'preact/hooks';
import { TriangleAlert, Check, RotateCcw } from 'lucide-preact';
import {
  Button, Card, ConfirmDialog, ErrorState, Skeleton, Kbd, LevelChip, ProgressBar, SessionBar, OptionButton,
} from '../../components/index.js';
import { getManifest, getPlacement } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { useHotkeys } from '../../lib/hotkeys.js';
import { navigate, useSessionMode } from '../../lib/router.js';
import { settings, updateSettings, updateItems, getItem } from '../../lib/store.js';
import { LEVEL_NAMES, countLabel, formatNumber, plural, WORD_FORMS } from '../../lib/labels.js';
import { dayKey, formatDay } from '../../lib/date.js';
import { toastSuccess } from '../../lib/toast.js';
import {
  createTest, currentItem, answerItem, stageProgress, buildVerification, scoreTest, knownBelow, toSettingsPlacement,
} from './scoring.js';
import './placement.css';

export const LEVEL_MEANING = {
  A1: 'Ты знаешь самые частые слова: приветствия, числа, семью, еду. Начни с основы — она даёт больше всего пользы в речи и текстах.',
  A2: 'Слов хватает на простые бытовые разговоры и короткие тексты на знакомые темы: покупки, дорога, работа, свободное время.',
  B1: 'Ты понимаешь главное в ясной речи об учёбе, работе и отдыхе и можешь рассказать о своих планах и опыте. Дальше — слова для мнений и подробностей.',
  B2: 'Ты читаешь статьи и обсуждаешь отвлечённые темы. Дальше — слова, которые делают речь точнее и разнообразнее.',
  C1: 'Ты понимаешь сложные тексты и неявный смысл. Осталась более редкая, книжная и профессиональная лексика.',
  C2: 'Твой словарный запас близок к запасу образованного носителя. Дальше — редкие слова, термины и идиомы.',
};

const FEEDBACK_MS = 220;

export default function Placement({ query = {}, rng }) {
  const fromOnboarding = query.from === 'onboarding';
  const loaded = useAsync(() => Promise.all([getPlacement(), getManifest()]), []);
  const [phase, setPhase] = useState('intro'); // intro | words | verify | result
  const [test, setTest] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [checks, setChecks] = useState([]);
  const [result, setResult] = useState(null);
  const [confirmExit, setConfirmExit] = useState(false);
  const running = phase === 'words' || phase === 'verify';
  useSessionMode(running);

  const [data, manifest] = loaded.data ?? [];
  const random = rng ?? Math.random;

  const start = () => {
    setTest(createTest(data, { rng: random }));
    setQuestions([]);
    setChecks([]);
    setResult(null);
    setPhase('words');
  };

  const finish = (state, done) => {
    const r = scoreTest(state, done, manifest?.counts ?? {});
    setResult(r);
    setPhase('result');
    updateSettings({ placement: toSettingsPlacement(r, dayKey()) });
  };

  const onAnswer = (yes) => {
    const next = answerItem(test, yes);
    setTest(next);
    if (!next.done) return;
    const qs = buildVerification(next, data, { rng: random });
    if (!qs.length) {
      finish(next, []);
      return;
    }
    setQuestions(qs);
    setChecks([]);
    setPhase('verify');
  };

  const onPick = (correct) => {
    const q = questions[checks.length];
    const done = [...checks, { id: q.id, level: q.level, correct }];
    setChecks(done);
    if (done.length >= questions.length) finish(test, done);
  };

  const leave = () => {
    setConfirmExit(false);
    setPhase('intro');
    setTest(null);
  };

  if (phase === 'words' && test) {
    return (
      <>
        <WordsStage test={test} onAnswer={onAnswer} onClose={() => setConfirmExit(true)} paused={confirmExit} />
        <ExitDialog open={confirmExit} onClose={() => setConfirmExit(false)} onConfirm={leave} />
      </>
    );
  }
  if (phase === 'verify' && questions.length) {
    return (
      <>
        <VerifyStage
          key={checks.length}
          question={questions[checks.length]}
          index={checks.length}
          total={questions.length}
          onPick={onPick}
          onClose={() => setConfirmExit(true)}
          paused={confirmExit}
        />
        <ExitDialog open={confirmExit} onClose={() => setConfirmExit(false)} onConfirm={leave} />
      </>
    );
  }
  if (phase === 'result' && result) {
    return <ResultView result={result} manifest={manifest} fromOnboarding={fromOnboarding} onRetry={start} />;
  }
  return <Intro loaded={loaded} onStart={start} fromOnboarding={fromOnboarding} />;
}

// ---------------------------------------------------------------- intro
function Intro({ loaded, onStart, fromOnboarding }) {
  const prev = settings.value.placement;
  const ready = Boolean(loaded.data);
  return (
    <div class="page pl">
      <header class="page-head">
        <div class="page-head__text">
          <h1>Тест уровня</h1>
          <p class="page-head__lead">Около 5 минут. Узнаешь свой уровень от A1 до C2 и примерный словарный запас.</p>
        </div>
      </header>

      {loaded.error ? (
        <ErrorState error={loaded.error} onRetry={loaded.reload} />
      ) : (
        <div class="stack stack--l pl-intro">
          <Card padding="l" class="pl-intro__card">
            <ol class="pl-steps">
              <li>
                <span class="pl-steps__n" aria-hidden="true">1</span>
                <div>
                  <h2 class="pl-steps__title">Отметь слова, которые знаешь</h2>
                  <p class="muted">Около 70 слов, от простых к сложным. Если станет совсем трудно, тест закончится раньше.</p>
                </div>
              </li>
              <li>
                <span class="pl-steps__n" aria-hidden="true">2</span>
                <div>
                  <h2 class="pl-steps__title">Выбери перевод нескольких из них</h2>
                  <p class="muted">Так проверим, что отмеченные слова правда знакомы.</p>
                </div>
              </li>
              <li>
                <span class="pl-steps__n" aria-hidden="true">3</span>
                <div>
                  <h2 class="pl-steps__title">Получи уровень и совет, с чего начать</h2>
                  <p class="muted">Уровень можно сменить в любой момент в настройках.</p>
                </div>
              </li>
            </ol>
            <p class="pl-note">
              <TriangleAlert class="pl-note__icon" aria-hidden="true" />
              <span>Среди слов есть выдуманные. «Знаю» — значит можешь вспомнить, что слово значит.</span>
            </p>
          </Card>

          {prev && prev.level && (
            <p class="muted">
              Прошлый результат: {prev.level}, {LEVEL_NAMES[prev.level]?.toLowerCase()}, около {countLabel(prev.vocab ?? 0, WORD_FORMS)}
              {prev.date ? ` (${formatDay(prev.date)})` : ''}.
            </p>
          )}

          <div class="pl-actions">
            {ready ? (
              <Button size="l" onClick={onStart}>{prev ? 'Пройти тест ещё раз' : 'Начать тест'}</Button>
            ) : loaded.slow ? (
              <Skeleton class="pl-actions__skeleton" />
            ) : (
              <Button size="l" loading>Начать тест</Button>
            )}
            {fromOnboarding && (
              <Button variant="ghost" size="l" href="#/onboarding?step=2">Назад к знакомству</Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- stage 1
function WordsStage({ test, onAnswer, onClose, paused }) {
  const item = currentItem(test);
  const { done, total } = stageProgress(test);
  const [flash, setFlash] = useState(null);

  const answer = (yes) => {
    if (!item || paused) return;
    setFlash(yes ? 'yes' : 'no');
    onAnswer(yes);
  };
  useEffect(() => {
    if (!flash) return undefined;
    const t = setTimeout(() => setFlash(null), FEEDBACK_MS);
    return () => clearTimeout(t);
  }, [flash, done]);

  useHotkeys({
    1: () => answer(false),
    ArrowLeft: () => answer(false),
    n: () => answer(false),
    2: () => answer(true),
    ArrowRight: () => answer(true),
    y: () => answer(true),
    Escape: onClose,
  }, { enabled: !paused });

  if (!item) return null;
  return (
    <div class="session pl-session">
      <SessionBar done={done} total={total} onClose={onClose} closeLabel="Прервать тест" label="Прогресс теста" />
      <div class="session__body pl-body">
        <h1 class="visually-hidden">Тест уровня, шаг 1 из 2</h1>
        <p class="pl-stage">Шаг 1 из 2. Отметь знакомые слова</p>
        <div class="pl-word" aria-live="polite" aria-atomic="true">
          <p class="headword pl-word__text" lang="en">{item.en}</p>
          <p class="pl-word__question">Знаешь это слово?</p>
        </div>
      </div>
      <div class="session__actions">
        <div class="pl-yesno">
          <button type="button" class={`btn btn--secondary btn--l pl-yesno__btn${flash === 'no' ? ' is-flash' : ''}`} onClick={() => answer(false)}>
            <span class="btn__label">Не знаю</span>
            <Kbd class="pl-yesno__kbd">1</Kbd>
          </button>
          <button type="button" class={`btn btn--primary btn--l pl-yesno__btn${flash === 'yes' ? ' is-flash' : ''}`} onClick={() => answer(true)}>
            <span class="btn__label">Знаю</span>
            <Kbd class="pl-yesno__kbd">2</Kbd>
          </button>
        </div>
        <p class="pl-hint muted">Не угадывай: выдуманные слова тоже встречаются.</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- stage 2
function VerifyStage({ question, index, total, onPick, onClose, paused }) {
  const [picked, setPicked] = useState(null);
  const timer = useRef(null);
  const headRef = useRef(null);
  useEffect(() => {
    requestAnimationFrame(() => headRef.current?.focus({ preventScroll: true }));
    return () => clearTimeout(timer.current);
  }, []);

  const pick = (i) => {
    if (picked != null || paused) return;
    setPicked(i);
    timer.current = setTimeout(() => onPick(i === question.answer), FEEDBACK_MS);
  };

  const keys = { Escape: onClose, 0: () => pick(-1) };
  question.options.forEach((_, i) => { keys[String(i + 1)] = () => pick(i); });
  useHotkeys(keys, { enabled: !paused });

  return (
    <div class="session pl-session">
      <SessionBar done={index} total={total} onClose={onClose} closeLabel="Прервать тест" label="Прогресс проверки" />
      <div class="session__body pl-body">
        <h1 class="visually-hidden">Тест уровня, шаг 2 из 2</h1>
        <p class="pl-stage">Шаг 2 из 2. Выбери перевод</p>
        <p ref={headRef} tabIndex={-1} class="headword pl-word__text" lang="en">{question.en}</p>
        <div class="pl-options" role="group" aria-label={`Перевод слова ${question.en}`}>
          {question.options.map((opt, i) => (
            <OptionButton key={opt} index={i} lang="ru" state={picked === i ? 'selected' : picked != null ? 'disabled' : 'idle'} onClick={() => pick(i)}>
              {opt}
            </OptionButton>
          ))}
        </div>
      </div>
      <div class="session__actions">
        <Button variant="ghost" size="l" block onClick={() => pick(-1)} disabled={picked != null}>
          Не знаю <Kbd class="pl-yesno__kbd">0</Kbd>
        </Button>
      </div>
    </div>
  );
}

function ExitDialog({ open, onClose, onConfirm }) {
  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      onConfirm={onConfirm}
      title="Прервать тест?"
      text="Ответы не сохранятся, тест можно будет пройти заново."
      confirmLabel="Прервать"
      cancelLabel="Продолжить тест"
      tone="danger"
    />
  );
}

// ---------------------------------------------------------------- result
function ResultView({ result, manifest, fromOnboarding, onRetry }) {
  const names = { ...LEVEL_NAMES, ...(manifest?.levelNames ?? {}) };
  const level = result.level;
  const below = knownBelow(result, level);
  const [marked, setMarked] = useState(null);
  const headRef = useRef(null);
  useEffect(() => {
    requestAnimationFrame(() => headRef.current?.focus({ preventScroll: true }));
  }, []);

  const startLevel = () => {
    updateSettings({ level, placement: toSettingsPlacement(result, dayKey()) });
    if (fromOnboarding || !settings.value.onboardingDone) {
      navigate('/onboarding?step=3');
      return;
    }
    toastSuccess(`Уровень ${level} сохранён. Новые слова будут с этого уровня.`);
    navigate('/');
  };

  const markKnown = () => {
    const fresh = below.filter((k) => {
      const it = getItem('words', k.id);
      return !it || it.status === 'new';
    });
    if (fresh.length) {
      updateItems(fresh.map((k) => ['words', k.id, (prev) => (prev.status === 'new' ? { status: 'known' } : null)]));
    }
    setMarked(fresh.length);
    toastSuccess(fresh.length ? `Отмечено как знакомые: ${countLabel(fresh.length, WORD_FORMS)}` : 'Эти слова уже есть в твоём прогрессе');
  };

  const verified = result.levels.reduce((n, r) => n + r.verified, 0);
  const shown = result.levels.reduce((n, r) => n + r.n, 0) + result.pseudoShown;

  return (
    <div class="page pl pl-result">
      <header class="page-head">
        <div class="page-head__text">
          <h1 ref={headRef} tabIndex={-1}>Твой уровень — {level}</h1>
          <p class="page-head__lead">
            {result.placed ? names[level] : `Пока рано говорить даже об уровне A1. Начни с самых частых слов — это быстро даст результат.`}
          </p>
        </div>
      </header>

      {result.warn && (
        <div class="pl-warn" role="note">
          <TriangleAlert class="pl-warn__icon" aria-hidden="true" />
          <div>
            <p class="pl-warn__title">Ты отметил несуществующие слова — результат может быть завышен</p>
            <p>Пройди тест ещё раз и отмечай только слова, значение которых можешь вспомнить.</p>
          </div>
        </div>
      )}

      <div class="pl-summary">
        <Card padding="l" class="pl-summary__card">
          <p class="pl-summary__label">Уровень</p>
          <p class="pl-summary__value">
            <LevelChip level={level} />
            <span class="pl-summary__name">{names[level]}</span>
          </p>
        </Card>
        <Card padding="l" class="pl-summary__card">
          <p class="pl-summary__label">Словарный запас</p>
          <p class="pl-summary__value pl-summary__big tabular">≈ {formatNumber(result.vocabRounded)} <span class="pl-summary__unit">{plural(result.vocabRounded, WORD_FORMS)}</span></p>
        </Card>
      </div>

      <section class="section" aria-labelledby="pl-levels-title">
        <h2 class="section__title" id="pl-levels-title">По уровням</h2>
        <ul class="pl-bars">
          {result.levels.map((r) => {
            const pct = Math.round(r.score * 100);
            return (
              <li key={r.level} class="pl-bars__row">
                <span class="pl-bars__level">
                  <LevelChip level={r.level} size="s" />
                  <span class="pl-bars__name">{names[r.level]}</span>
                </span>
                <ProgressBar
                  class="pl-bars__bar"
                  value={r.skipped ? 0 : pct}
                  max={100}
                  tone={r.score >= 0.6 ? 'good' : r.score >= 0.3 ? 'warn' : 'accent'}
                  label={`${r.level}, ${names[r.level]}`}
                  valueText={r.skipped ? 'не проверяли' : `${pct}% слов знакомы`}
                />
                <span class="pl-bars__pct tabular" aria-hidden="true">{r.skipped ? 'не проверяли' : `${pct}%`}</span>
              </li>
            );
          })}
        </ul>
        {result.stoppedAfter && (
          <p class="muted pl-measure">
            Уровни после {result.stoppedAfter} не проверяли: два уровня подряд дались трудно, поэтому тест закончился раньше.
          </p>
        )}
      </section>

      <section class="section" aria-labelledby="pl-meaning-title">
        <h2 class="section__title" id="pl-meaning-title">Что это значит</h2>
        <div class="stack pl-measure">
          <p>{LEVEL_MEANING[level]}</p>
          <p class="muted">
            Оценка примерная. Слов в тесте: {formatNumber(shown)}, с проверкой перевода: {formatNumber(verified)}.
            Процент — доля слов уровня, которые ты, скорее всего, знаешь. Словарный запас посчитан по размеру каждого уровня в словаре Wordroom.
          </p>
        </div>
      </section>

      <div class="pl-actions pl-actions--result">
        <Button size="l" onClick={startLevel}>Начать с уровня {level}</Button>
        {below.length > 0 && (
          <Button variant="secondary" size="l" icon={marked != null ? Check : undefined} disabled={marked != null} onClick={markKnown}>
            {marked != null ? `Отмечено: ${countLabel(marked, WORD_FORMS)}` : 'Отметить слова ниже уровня как знакомые'}
          </Button>
        )}
        <Button variant="ghost" size="l" icon={RotateCcw} onClick={onRetry}>Пройти ещё раз</Button>
      </div>
      {below.length > 0 && marked == null && (
        <p class="muted pl-measure pl-small">
          Отметим только {countLabel(below.length, WORD_FORMS)}, перевод которых ты выбрал верно на уровнях ниже {level}. Остальные слова уровней останутся в плане.
        </p>
      )}
    </div>
  );
}
