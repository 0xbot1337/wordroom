// Тест уровня (/placement, also /placement?from=onboarding).
// intro (variant choice, previous results) → runs in session mode (useSessionMode):
//   1 «Знаешь это слово?» (yes/no with pseudowords) → 2 «Выбери перевод» (adaptive meaning checks)
//   → 3 collocations / phrasal verbs (full, B1+, when the data has them) → 4 listening (full, optional)
// → result (regular page). The logic lives in ./scoring.js.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { TriangleAlert, Check, RotateCcw, Zap, Gauge, Volume2, Info } from 'lucide-preact';
import {
  Button, Card, ConfirmDialog, ErrorState, Skeleton, Kbd, LevelChip, ProgressBar, SessionBar, OptionButton, Toggle,
} from '../../components/index.js';
import { getManifest, getPlacement } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { useHotkeys } from '../../lib/hotkeys.js';
import { navigate, useSessionMode } from '../../lib/router.js';
import { settings, updateSettings, updateItems, getItem } from '../../lib/store.js';
import { LEVEL_NAMES, countLabel, formatNumber, plural, WORD_FORMS } from '../../lib/labels.js';
import { formatDay } from '../../lib/date.js';
import { toastSuccess } from '../../lib/toast.js';
import { play, speechAvailable, stop as stopSpeech } from '../../lib/speech.js';
import {
  LEVELS, VARIANTS, buildBank, bandCounts, createYN, ynCurrent, ynAnswer, ynProgress, createMC, mcCurrent, mcAnswer,
  mcProgress, priorFrom, buildListening, buildResult, recommendDaily, toSettingsPlacement,
} from './scoring.js';
import './placement.css';
import './placement-v3.css';

export const LEVEL_MEANING = {
  A1: 'Ты знаешь самые частые слова: приветствия, числа, семью, еду. Начни с основы — она даёт больше всего пользы в речи и текстах.',
  A2: 'Слов хватает на простые бытовые разговоры и короткие тексты на знакомые темы: покупки, дорога, работа, свободное время.',
  B1: 'Ты понимаешь главное в ясной речи об учёбе, работе и отдыхе и можешь рассказать о своих планах и опыте. Дальше — слова для мнений и подробностей.',
  B2: 'Ты читаешь статьи и обсуждаешь отвлечённые темы. Дальше — слова, которые делают речь точнее и разнообразнее.',
  C1: 'Ты понимаешь сложные тексты и неявный смысл. Осталась более редкая, книжная и профессиональная лексика.',
  C2: 'Твой словарный запас близок к запасу образованного носителя. Дальше — редкие слова, термины и идиомы.',
};

export const VARIANT_LABEL = { quick: 'Быстрый', full: 'Полный' };
const CONFIDENCE = {
  high: { label: 'высокая', text: 'Ответов хватило, чтобы определить уровень с точностью до половины уровня.' },
  medium: { label: 'средняя', text: 'Уровень определён с точностью примерно до одного уровня. Полный тест даст больше точности.' },
  low: { label: 'низкая', text: 'Данных мало или ответы были непоследовательными. Пройди полный тест и отмечай только слова, значение которых помнишь.' },
};
const FEEDBACK_MS = 220;
const STAGE = {
  yn: 'Часть 1. Отметь знакомые слова',
  mc: 'Часть 2. Выбери перевод',
  extra: 'Часть 3. Коллокации и фразовые глаголы',
  listen: 'Часть 4. Слушай и выбирай',
};

export default function Placement({ query = {}, rng }) {
  const fromOnboarding = query.from === 'onboarding';
  const loaded = useAsync(() => Promise.all([getPlacement(), getManifest()]), []);
  const [phase, setPhase] = useState('intro'); // intro | yn | mc | extra | listen | result
  const [variant, setVariant] = useState('full');
  const [withListening, setWithListening] = useState(true);
  const [run, setRun] = useState(null); // { bank, yn, mc, extra, listen: { qs, ok, n } }
  const [result, setResult] = useState(null);
  const [confirmExit, setConfirmExit] = useState(false);
  useSessionMode(phase !== 'intro' && phase !== 'result');

  const [data, manifest] = loaded.data ?? [];
  const random = rng ?? Math.random;
  const bank = useMemo(() => (data ? buildBank(data) : null), [data]);
  const counts = useMemo(() => bandCounts(manifest), [manifest]);

  const finish = (r) => {
    const res = buildResult({ yn: r.yn, mc: r.mc, extra: r.extra, listening: r.listen ? { n: r.listen.n, ok: r.listen.ok } : null, counts, variant: r.variant });
    // Words that are safe to mark as known: verified by a meaning check, or «знаю» for words well below
    // the level when the learner did not claim pseudowords.
    const known = new Map();
    for (const a of r.mc?.answers ?? []) if (a.ok && a.kind === 'word') known.set(a.id, { id: a.id, band: a.band });
    if (res.fa <= 0.15) {
      for (const a of r.yn.answers) if (a.kind === 'word' && a.yes && a.band <= res.band - 2) known.set(a.id, { id: a.id, band: a.band });
    }
    setRun(r);
    setResult({ ...res, known: [...known.values()] });
    setPhase('result');
    updateSettings({ placement: toSettingsPlacement(res, Date.now(), settings.value.placement) });
  };

  // After stage 2 (and 3): what comes next.
  const afterMeaning = (r) => {
    const v = VARIANTS[r.variant];
    const theta = (r.extra ?? r.mc)?.theta ?? r.yn.theta;
    if (!r.extra && v.extra.max > 0 && theta >= v.extra.from && r.bank.extra.length >= v.extra.min) {
      const extra = createMC(r.bank.extra, { prior: priorFrom(r.mc, 0.6), min: v.extra.min, max: Math.min(v.extra.max, r.bank.extra.length), seStop: 0.35, rng: random });
      if (mcCurrent(extra)) {
        setRun({ ...r, extra });
        setPhase('extra');
        return;
      }
    }
    if (v.listen && withListening && speechAvailable()) {
      const qs = buildListening(r.bank, theta, v.listen, { rng: random, exclude: r.yn.usedIds });
      if (qs.length >= 3) {
        setRun({ ...r, listen: { qs, ok: 0, n: 0 } });
        setPhase('listen');
        return;
      }
    }
    finish(r);
  };

  const start = (v) => {
    setVariant(v);
    const yn = createYN(bank, { variant: v, rng: random });
    setRun({ variant: v, bank, yn, mc: null, extra: null, listen: null });
    setResult(null);
    setPhase('yn');
  };

  const onYN = (yes) => {
    const yn = ynAnswer(run.yn, run.bank, yes, random);
    const r = { ...run, yn };
    if (!yn.done) { setRun(r); return; }
    const cfg = VARIANTS[r.variant].mc;
    const mc = createMC(r.bank.mcPool, { prior: priorFrom(yn), ...cfg, exclude: yn.usedIds, rng: random });
    if (!mcCurrent(mc)) { finish({ ...r, mc: null }); return; }
    setRun({ ...r, mc });
    setPhase('mc');
  };

  const onMC = (correct) => {
    const mc = mcAnswer(run.mc, correct, random);
    const r = { ...run, mc };
    if (!mc.done) { setRun(r); return; }
    afterMeaning(r);
  };

  const onExtra = (correct) => {
    const extra = mcAnswer(run.extra, correct, random);
    const r = { ...run, extra };
    if (!extra.done) { setRun(r); return; }
    afterMeaning(r);
  };

  const onListen = (correct) => {
    const l = { ...run.listen, n: run.listen.n + 1, ok: run.listen.ok + (correct ? 1 : 0) };
    const r = { ...run, listen: l };
    if (l.n >= l.qs.length) finish(r);
    else setRun(r);
  };

  const leave = () => {
    setConfirmExit(false);
    stopSpeech();
    setPhase('intro');
    setRun(null);
  };
  const exit = <ExitDialog open={confirmExit} onClose={() => setConfirmExit(false)} onConfirm={leave} />;
  const close = () => setConfirmExit(true);

  if (phase === 'yn' && run?.yn) {
    return (<><WordsStage state={run.yn} onAnswer={onYN} onClose={close} paused={confirmExit} />{exit}</>);
  }
  if ((phase === 'mc' || phase === 'extra') && run) {
    const s = phase === 'mc' ? run.mc : run.extra;
    const q = mcCurrent(s);
    if (q) {
      const { done, total } = mcProgress(s);
      return (
        <>
          <MeaningStage key={`${phase}${done}`} stage={STAGE[phase]} step={phase} question={q} done={done} total={total} onPick={phase === 'mc' ? onMC : onExtra} onClose={close} paused={confirmExit} />
          {exit}
        </>
      );
    }
  }
  if (phase === 'listen' && run?.listen) {
    const q = run.listen.qs[run.listen.n];
    if (q) {
      return (
        <>
          <ListenStage key={run.listen.n} question={q} done={run.listen.n} total={run.listen.qs.length} onPick={onListen} onClose={close} paused={confirmExit} />
          {exit}
        </>
      );
    }
  }
  if (phase === 'result' && result) {
    return <ResultView result={result} manifest={manifest} fromOnboarding={fromOnboarding} onRetry={() => { stopSpeech(); setPhase('intro'); }} />;
  }
  return (
    <Intro
      loaded={loaded}
      bank={bank}
      onStart={start}
      fromOnboarding={fromOnboarding}
      withListening={withListening}
      setWithListening={setWithListening}
    />
  );
}

// ---------------------------------------------------------------- intro
function VariantCard({ id, title, time, lead, points, onStart, ready, loading }) {
  return (
    <Card padding="l" class={`pl-variant pl-variant--${id}`}>
      <div class="pl-variant__head">
        {id === 'quick' ? <Zap class="pl-variant__icon" aria-hidden="true" /> : <Gauge class="pl-variant__icon" aria-hidden="true" />}
        <div>
          <h2 class="pl-variant__title">{title}</h2>
          <p class="pl-variant__time">{time}</p>
        </div>
      </div>
      <p>{lead}</p>
      <ul class="pl-variant__points">
        {points.map((p) => <li key={p}>{p}</li>)}
      </ul>
      <Button size="l" variant={id === 'full' ? 'primary' : 'secondary'} block loading={loading} disabled={!ready} onClick={onStart}>
        {`Начать ${id === 'quick' ? 'быстрый' : 'полный'} тест`}
      </Button>
    </Card>
  );
}

function Intro({ loaded, bank, onStart, fromOnboarding, withListening, setWithListening }) {
  const prev = settings.value.placement;
  const history = Array.isArray(prev?.history) ? prev.history : [];
  const ready = Boolean(bank);
  const canListen = speechAvailable();
  return (
    <div class="page pl">
      <header class="page-head">
        <div class="page-head__text">
          <h1>Тест уровня</h1>
          <p class="page-head__lead">Узнаешь свой уровень от A1 до C2+ с точностью до половины уровня и примерный словарный запас.</p>
        </div>
      </header>

      {loaded.error ? (
        <ErrorState error={loaded.error} onRetry={loaded.reload} />
      ) : (
        <div class="stack stack--l pl-intro">
          <div class="pl-variants">
            <VariantCard
              id="quick"
              title="Быстрый · ≈3 мин"
              time="около 40 вопросов"
              lead="Короткая версия: показывает уровень с точностью до одного уровня."
              points={['≈30 слов: знаешь или нет', '≈10 вопросов: выбери перевод', 'Хорошо, чтобы быстро выбрать, с чего начать']}
              ready={ready}
              loading={!ready && !loaded.slow}
              onStart={() => onStart('quick')}
            />
            <VariantCard
              id="full"
              title="Полный · ≈12–15 мин"
              time="самый точный результат"
              lead="Измеряет словарный запас по 12 полосам сложности и показывает размер запаса с диапазоном."
              points={[
                'Слова: знаешь или нет, с выдуманными словами для контроля',
                'Перевод: вопросы подбираются под твой уровень, пока оценка не станет точной',
                'Для B1 и выше: коллокации и фразовые глаголы',
                'По желанию: слушай слово и выбирай его',
              ]}
              ready={ready}
              loading={!ready && !loaded.slow}
              onStart={() => onStart('full')}
            />
          </div>
          {!ready && loaded.slow && <Skeleton class="pl-actions__skeleton" />}

          {canListen && (
            <Toggle
              checked={withListening}
              onChange={setWithListening}
              label="Проверить на слух в полном тесте"
              hint="Услышишь слово и выберешь его из четырёх. Нужен звук."
            />
          )}

          <p class="pl-note">
            <TriangleAlert class="pl-note__icon" aria-hidden="true" />
            <span>Среди слов есть выдуманные. «Знаю» — значит можешь вспомнить, что слово значит. Не угадывай: так результат точнее.</span>
          </p>

          {history.length > 0 && (
            <section aria-labelledby="pl-history-title">
              <h2 class="section__title" id="pl-history-title">Прошлые результаты</h2>
              <ul class="pl-history">
                {history.map((h, i) => (
                  <li key={`${h.at}-${i}`} class="pl-history__row">
                    <span class="pl-history__date">{formatDay(h.at)}</span>
                    <LevelChip level={String(h.fine).replace('+', '')} fine={h.fine} size="s" />
                    <span class="pl-history__size tabular">≈ {formatNumber(h.size ?? 0)} {plural(h.size ?? 0, WORD_FORMS)}</span>
                    <span class="muted pl-history__variant">{VARIANT_LABEL[h.variant] ?? ''}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {history.length === 0 && prev?.level && (
            <p class="muted">
              Прошлый результат: {prev.level}, {LEVEL_NAMES[prev.level]?.toLowerCase()}, около {countLabel(prev.vocab ?? 0, WORD_FORMS)}.
            </p>
          )}

          {fromOnboarding && (
            <div class="pl-actions">
              <Button variant="ghost" size="l" href="#/onboarding?step=2">Назад к знакомству</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- stage 1
function WordsStage({ state, onAnswer, onClose, paused }) {
  const item = ynCurrent(state);
  const { done, total } = ynProgress(state);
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
        <h1 class="visually-hidden">Тест уровня, {STAGE.yn}</h1>
        <p class="pl-stage">{STAGE.yn}</p>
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

// ---------------------------------------------------------------- stages 2 and 3
const KIND_LABEL = { colloc: 'Коллокация', phrasal: 'Фразовый глагол' };

function MeaningStage({ stage, step, question, done, total, onPick, onClose, paused }) {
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
      <SessionBar done={done} total={total} onClose={onClose} closeLabel="Прервать тест" label="Прогресс проверки" />
      <div class="session__body pl-body">
        <h1 class="visually-hidden">Тест уровня, {stage}</h1>
        <p class="pl-stage">{stage}</p>
        {step === 'extra' && KIND_LABEL[question.kind] && <p class="pl-kind">{KIND_LABEL[question.kind]}</p>}
        <p ref={headRef} tabIndex={-1} class="headword pl-word__text" lang="en">{question.en}</p>
        <div class="pl-options" role="group" aria-label={`Перевод: ${question.en}`}>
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

// ---------------------------------------------------------------- stage 4
function ListenStage({ question, done, total, onPick, onClose, paused }) {
  const [picked, setPicked] = useState(null);
  const timer = useRef(null);
  const say = () => play({ id: question.id, text: question.en });
  useEffect(() => {
    say();
    return () => { clearTimeout(timer.current); stopSpeech(); };
  }, []);

  const pick = (i) => {
    if (picked != null || paused) return;
    setPicked(i);
    timer.current = setTimeout(() => onPick(i === question.answer), FEEDBACK_MS);
  };
  const keys = { Escape: onClose, 0: () => pick(-1), r: say };
  question.options.forEach((_, i) => { keys[String(i + 1)] = () => pick(i); });
  useHotkeys(keys, { enabled: !paused });

  return (
    <div class="session pl-session">
      <SessionBar done={done} total={total} onClose={onClose} closeLabel="Прервать тест" label="Прогресс проверки на слух" />
      <div class="session__body pl-body">
        <h1 class="visually-hidden">Тест уровня, {STAGE.listen}</h1>
        <p class="pl-stage">{STAGE.listen}</p>
        <div class="pl-listen">
          <Button variant="secondary" size="l" icon={Volume2} onClick={say}>Послушать ещё раз</Button>
        </div>
        <div class="pl-options" role="group" aria-label="Какое слово ты услышал?">
          {question.options.map((opt, i) => (
            <OptionButton key={opt} index={i} lang="en" state={picked === i ? 'selected' : picked != null ? 'disabled' : 'idle'} onClick={() => pick(i)}>
              {opt}
            </OptionButton>
          ))}
        </div>
      </div>
      <div class="session__actions">
        <Button variant="ghost" size="l" block onClick={() => pick(-1)} disabled={picked != null}>
          Не расслышал <Kbd class="pl-yesno__kbd">0</Kbd>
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
const pct = (x) => `${Math.round(x * 100)}%`;

function explanation(r) {
  const parts = [
    `Тест подбирал слова так, чтобы ты знал примерно половину из них: там уровень виден точнее всего. Твоя оценка — ${r.d.toString().replace('.', ',')} на шкале от 0 (A1) до 12 (C2+). Знак «+» значит верхнюю часть уровня: ${r.fine.includes('+') ? `${r.fine} — это уже уверенный ${r.level}, но до следующего уровня ещё есть что подтянуть.` : `${r.fine} — это нижняя и средняя часть уровня ${r.level}.`}`,
    `Словарный запас — это сколько слов из словаря Wordroom ты, скорее всего, знаешь. Для каждой полосы мы считаем долю знакомых слов и умножаем на размер полосы. Диапазон показывает, в каких пределах может быть настоящее число.`,
  ];
  if (r.fa > 0.25) parts.push('Ты часто отмечал выдуманные слова «знаю», поэтому оценку пришлось сильно поправить вниз.');
  return parts;
}

function ResultView({ result, manifest, fromOnboarding, onRetry }) {
  const names = { ...LEVEL_NAMES, ...(manifest?.levelNames ?? {}) };
  const { level, fine } = result;
  const rec = recommendDaily(result.band);
  const groupStart = LEVELS.indexOf(level) * 2;
  const below = result.known.filter((k) => k.band < groupStart);
  const [marked, setMarked] = useState(null);
  const [applied, setApplied] = useState(false);
  const headRef = useRef(null);
  const conf = CONFIDENCE[result.confidence];
  useEffect(() => {
    requestAnimationFrame(() => headRef.current?.focus({ preventScroll: true }));
  }, []);

  const setLevel = () => {
    updateSettings({ level });
    toastSuccess(`Уровень ${level} сохранён. Новые слова будут с этого уровня.`);
  };
  const makeLevel = () => {
    if (fromOnboarding || !settings.value.onboardingDone) {
      updateSettings({ level });
      navigate('/onboarding?step=3');
      return;
    }
    setLevel();
    navigate('/');
  };
  const startDaily = () => {
    updateSettings({ level });
    navigate(fromOnboarding || !settings.value.onboardingDone ? '/onboarding?step=3' : '/learn');
  };
  const applyRec = () => {
    updateSettings({ dailyMinutes: rec.minutes, dailyContent: rec.content });
    setApplied(true);
    toastSuccess('Настройки занятия дня обновлены');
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

  const [lo, hi] = result.range;
  return (
    <div class="page pl pl-result">
      <header class="page-head">
        <div class="page-head__text">
          <h1 ref={headRef} tabIndex={-1}>Твой уровень — {fine}</h1>
          <p class="page-head__lead">{names[level]}{fine.includes('+') ? ', верхняя часть уровня' : ''}</p>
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
            <LevelChip level={level} fine={fine} />
            <span class="pl-summary__name">{names[level]}</span>
          </p>
        </Card>
        <Card padding="l" class="pl-summary__card">
          <p class="pl-summary__label">Словарный запас</p>
          <p class="pl-summary__value pl-summary__big tabular">≈ {formatNumber(result.size)} <span class="pl-summary__unit">{plural(result.size, WORD_FORMS)}</span></p>
          <p class="muted pl-summary__range tabular">скорее всего, от {formatNumber(lo)} до {formatNumber(hi)}</p>
        </Card>
        <Card padding="l" class="pl-summary__card">
          <p class="pl-summary__label">Надёжность</p>
          <p class="pl-summary__value"><span class={`pl-conf pl-conf--${result.confidence}`}>{conf.label}</span></p>
          <p class="muted pl-summary__range">{VARIANT_LABEL[result.variant]} тест, ответов: {result.counts.yn + result.counts.mc + result.counts.extra}</p>
        </Card>
      </div>

      <section class="section" aria-labelledby="pl-levels-title">
        <h2 class="section__title" id="pl-levels-title">По полосам сложности</h2>
        <ul class="pl-bars">
          {result.bands.map((b) => {
            const v = Math.round(b.share * 100);
            return (
              <li key={b.fine} class="pl-bars__row">
                <span class="pl-bars__level">
                  <LevelChip level={b.fine.replace('+', '')} fine={b.fine} size="s" />
                  <span class="pl-bars__name">{b.measured ? 'проверено' : 'по оценке'}</span>
                </span>
                <ProgressBar
                  class={`pl-bars__bar${b.measured ? '' : ' is-model'}`}
                  value={v}
                  max={100}
                  tone={b.share >= 0.6 ? 'good' : b.share >= 0.3 ? 'warn' : 'accent'}
                  label={`${b.fine}`}
                  valueText={`${v}% слов знакомы`}
                />
                <span class="pl-bars__pct tabular" aria-hidden="true">{pct(b.share)}</span>
              </li>
            );
          })}
        </ul>
        <p class="muted pl-measure pl-small">Доля слов каждой полосы, которые ты, скорее всего, знаешь. Бледные полосы мы не проверяли напрямую, а оценили по остальным ответам.</p>
      </section>

      <section class="section" aria-labelledby="pl-meaning-title">
        <h2 class="section__title" id="pl-meaning-title">Что это значит</h2>
        <div class="stack pl-measure">
          <p>{LEVEL_MEANING[level]}</p>
          {explanation(result).map((t) => <p key={t} class="muted">{t}</p>)}
          <p class="pl-measure__conf"><Info class="pl-note__icon" aria-hidden="true" /><span>Надёжность {conf.label}. {conf.text}</span></p>
          {result.extra && (
            <p class="muted">Коллокации и фразовые глаголы: верно {result.extra.ok} из {result.extra.n}.</p>
          )}
          {result.listening && (
            <p class="muted">
              На слух: верно {result.listening.ok} из {result.listening.n}.
              {result.listening.ok / result.listening.n < 0.6 ? ' Слушай английскую речь чаще: на слух слова даются труднее, чем в тексте.' : ' Слова на слух ты узнаёшь уверенно.'}
            </p>
          )}
        </div>
      </section>

      <section class="section" aria-labelledby="pl-rec-title">
        <h2 class="section__title" id="pl-rec-title">Что делать дальше</h2>
        <Card padding="l" class="pl-rec">
          <p>{rec.text}</p>
          <Button variant="secondary" icon={applied ? Check : undefined} disabled={applied} onClick={applyRec}>
            {applied ? 'Настройки применены' : `Применить: ${rec.minutes} мин в день`}
          </Button>
        </Card>
      </section>

      <div class="pl-actions pl-actions--result">
        <Button size="l" onClick={makeLevel}>Сделать мой уровень {level}</Button>
        <Button size="l" variant="secondary" onClick={startDaily}>Начать занятие дня</Button>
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
