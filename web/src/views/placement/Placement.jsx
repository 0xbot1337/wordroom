// Тест уровня (/placement, also /placement?from=onboarding).
// intro (variant choice, previous results) → runs in session mode (useSessionMode):
//   1 «Знаешь это слово?» (yes/no with pseudowords) → 2 «Выбери перевод» (adaptive meaning checks)
//   → 3 collocations / phrasal verbs (full, B1+, when the data has them) → 4 listening (full, optional)
// → result (regular page). The logic lives in ./scoring.js.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { TriangleAlert, Check, RotateCcw, Zap, Gauge, Volume2 } from 'lucide-preact';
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

export const VARIANT_LABEL = { quick: 'Быстрый', full: 'Полный' };
const INSUFFICIENT = {
  falseAlarms: 'Среди знакомых оказалось много выдуманных слов. Это может завысить оценку.',
  sample: 'Не хватило разных заданий или данных словаря для расчёта.',
  conflict: 'Ответы расходятся. По ним трудно подобрать сложность слов для старта.',
  unconfirmed: 'Слишком мало слов, знание которых удалось подтвердить.',
  spread: 'Расчёт даёт слишком большой разброс для выбора уровня.',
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
    setRun(null);
    setPhase('result');
    if (!res.sufficient) {
      setResult(res);
      return;
    }
    // Words that are safe to mark as known: verified by a meaning check, or «знаю» for words well below
    // the level when the learner did not claim pseudowords.
    const known = new Map();
    for (const a of r.mc?.answers ?? []) if (a.ok && a.kind === 'word') known.set(a.id, { id: a.id, band: a.band });
    if (res.fa <= 0.15) {
      for (const a of r.yn.answers) if (a.kind === 'word' && a.yes && a.band <= res.band - 2) known.set(a.id, { id: a.id, band: a.band });
    }
    setResult({ ...res, known: [...known.values()] });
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
    const yn = createYN(bank, { variant: v, rng: random });
    if (yn.done) { finish({ variant: v, yn }); return; }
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
    const View = result.sufficient ? ResultView : InsufficientView;
    return <View result={result} manifest={manifest} fromOnboarding={fromOnboarding} onRetry={() => { stopSpeech(); setPhase('intro'); }} />;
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
          <h1>Тест уровня лексики</h1>
          <p class="page-head__lead">Проверь, какие английские слова узнаёшь. Если ответов хватит, предложим, с чего начать в Wordroom. Общий уровень английского по CEFR тест не определяет.</p>
        </div>
      </header>

      {loaded.error ? (
        <ErrorState error={loaded.error} onRetry={loaded.reload} />
      ) : (
        <div class="stack stack--l pl-intro">
          <div class="pl-variants">
            <VariantCard
              id="quick"
              title="Быстрый"
              time="Около 3 минут"
              lead="Для первого знакомства со словарём."
              points={['Отметь знакомые слова из 28', 'Выбери перевод в 6–10 заданиях']}
              ready={ready}
              loading={!ready && !loaded.slow}
              onStart={() => onStart('quick')}
            />
            <VariantCard
              id="full"
              title="Полный"
              time="Около 12–15 минут"
              lead="Больше заданий. Сложность зависит от твоих ответов."
              points={[
                'Отметь знакомые слова из 40–72',
                'Выбери перевод в 12–26 заданиях',
                'Начиная с B1 могут встретиться ещё и выражения',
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
              hint="Выбери услышанное слово из четырёх. Нужен звук. Этот результат покажем отдельно, на выбор уровня он не влияет."
            />
          )}

          <p class="pl-note">
            <TriangleAlert class="pl-note__icon" aria-hidden="true" />
            <span>Среди слов есть выдуманные. Нажимай «Знаю», только если помнишь значение. Если сомневаешься, выбери «Не знаю». Проходи тест без словаря и подсказок.</span>
          </p>

          {history.length > 0 && (
            <section aria-labelledby="pl-history-title">
              <h2 class="section__title" id="pl-history-title">Прошлые результаты</h2>
              <p class="muted pl-measure">Оценки узнавания записей словаря Wordroom. Знак «+» обозначает внутреннюю ступень сложности.</p>
              <ul class="pl-history">
                {history.map((h, i) => (
                  <li key={`${h.at}-${i}`} class="pl-history__row">
                    <span class="pl-history__date">{formatDay(h.at)}</span>
                    <LevelChip level={String(h.fine).replace('+', '')} fine={h.fine} size="s" />
                    {Array.isArray(h.range) && h.range.length === 2 ? <span class="pl-history__size tabular">{h.range.map(formatNumber).join('–')} записей</span>
                      : h.size != null && <span class="pl-history__size tabular">≈ {formatNumber(h.size)} {plural(h.size, WORD_FORMS)}</span>}
                    <span class="muted pl-history__variant">{VARIANT_LABEL[h.variant] ?? ''}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {history.length === 0 && prev?.level && (
            <p class="muted">
              Прошлый ориентир для старта — {prev.level}{prev.vocab ? `, около ${countLabel(prev.vocab, WORD_FORMS)}` : ''}.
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
        <p class="pl-hint muted">Среди слов есть выдуманные. Если сомневаешься, выбери «Не знаю».</p>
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

function Observed({ result: r }) {
  return (
    <div class="stack pl-measure">
      <p>Перевод слов — {r.counts.mc ? `верно ${r.mcOk} из ${r.counts.mc}.` : 'нет данных.'}</p>
      <p>Коллокации и фразовые глаголы — {r.extra ? `верно ${r.extra.ok} из ${r.extra.n}.` : 'нет данных.'}</p>
      <p>{r.listening ? `На слух — верно ${r.listening.ok} из ${r.listening.n}.` : 'На слух — нет данных.'} Этот этап на оценку запаса не влияет.</p>
      <p class="muted">По чтению текстов, самостоятельному употреблению слов и связной речи данных нет.</p>
    </div>
  );
}

function InsufficientView({ result, fromOnboarding, onRetry }) {
  const headRef = useRef(null);
  useEffect(() => { headRef.current?.focus(); }, []);
  const choosing = fromOnboarding || !settings.value.onboardingDone;
  // A learner who already studies at a higher level keeps the plan; this is for a first visit and for A1.
  if (result.beginner && (choosing || (settings.value.level || 'A1') === 'A1')) {
    const start = () => {
      updateSettings({ level: 'A1' });
      navigate(choosing ? '/onboarding?step=3' : '/learn');
    };
    return (
      <div class="page pl pl-result">
        <header class="page-head">
          <div class="page-head__text">
            <h1 ref={headRef} tabIndex={-1}>Начнём с самых частых слов</h1>
            <p class="page-head__lead">Почти все слова теста пока новые для тебя. Это нормальное начало: на уровне A1 собраны слова, которые встречаются чаще всего.</p>
          </div>
        </header>
        <Observed result={result} />
        <div class="pl-actions pl-actions--result">
          <Button size="l" onClick={start}>Начать с A1</Button>
          <Button size="l" variant="secondary" icon={RotateCcw} onClick={onRetry}>Пройти ещё раз</Button>
        </div>
      </div>
    );
  }
  return (
    <div class="page pl pl-result">
      <header class="page-head">
        <div class="page-head__text">
          <h1 ref={headRef} tabIndex={-1}>Недостаточно данных для оценки запаса</h1>
          <p class="page-head__lead">Уровень, план и прошлые результаты остались без изменений.</p>
        </div>
      </header>
      <div class="pl-warn" role="note">
        <TriangleAlert class="pl-warn__icon" aria-hidden="true" />
        <div>
          <p class="pl-warn__title">{INSUFFICIENT[result.reason]}</p>
          <p>{result.reason === 'sample' ? 'Проверь, загрузился ли словарь, и попробуй снова.' : 'Попробуй другой набор. Если не помнишь значение, выбери «Не знаю».'}</p>
        </div>
      </div>
      <Observed result={result} />
      <div class="pl-actions pl-actions--result">
        <Button size="l" icon={RotateCcw} onClick={onRetry}>Пройти ещё раз</Button>
        <Button size="l" variant="secondary" href={choosing ? '#/onboarding?step=2' : '#/learn'}>
          {choosing ? 'Выбрать уровень самому' : 'Продолжить по своему плану'}
        </Button>
      </div>
    </div>
  );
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
          <h1 ref={headRef} tabIndex={-1}>Для старта рекомендуем {level}</h1>
          <p class="page-head__lead">Это ориентир для выбора слов в Wordroom. Общий уровень английского по CEFR тест не определяет. Ты можешь оставить текущий уровень.</p>
        </div>
      </header>

      <div class="pl-summary">
        <Card padding="l" class="pl-summary__card">
          <p class="pl-summary__label">Ступень Wordroom</p>
          <p class="pl-summary__value">
            <LevelChip level={level} fine={fine} />
            <span class="pl-summary__name">{names[level]}</span>
          </p>
          <p class="muted pl-summary__range">Знак «+» обозначает внутреннюю ступень сложности, в том числе в C2+.</p>
        </Card>
        <Card padding="l" class="pl-summary__card">
          <p class="pl-summary__label">Сколько записей словаря ты можешь узнать</p>
          <p class="pl-summary__value tabular">От {formatNumber(lo)} до {formatNumber(hi)}</p>
          <p class="muted pl-summary__range">Расчётный диапазон. Реальный результат может выйти за эти границы.</p>
        </Card>
        <Card padding="l" class="pl-summary__card">
          <p class="pl-summary__label">{VARIANT_LABEL[result.variant]} тест</p>
          <p class="pl-summary__value">Проверили {countLabel(result.counts.yn - result.counts.pseudo + result.counts.mc, WORD_FORMS)}</p>
          <p class="muted pl-summary__range">Сюда входят знакомство со словом по твоей отметке и выбор перевода. Выдуманные слова исключены из числа заданий на лексику.</p>
        </Card>
      </div>

      <section class="section" aria-labelledby="pl-meaning-title">
        <h2 class="section__title" id="pl-meaning-title">Как ты ответил</h2>
        <Observed result={result} />
      </section>

      <section class="section" aria-labelledby="pl-levels-title">
        <h2 class="section__title" id="pl-levels-title">По полосам сложности</h2>
        <ul class="pl-bars">
          {result.bands.map((b) => {
            const v = Math.round(b.share * 100);
            return (
              <li key={b.fine} class="pl-bars__row">
                <span class="pl-bars__level">
                  <LevelChip level={b.fine.replace('+', '')} fine={b.fine} size="s" />
                  <span class="pl-bars__name">{b.measured ? 'с ответами' : 'по модели'}</span>
                </span>
                <ProgressBar
                  class={`pl-bars__bar${b.measured ? '' : ' is-model'}`}
                  value={v}
                  max={100}
                  tone={b.share >= 0.6 ? 'good' : b.share >= 0.3 ? 'warn' : 'accent'}
                  label={`${b.fine}`}
                  valueText={`Оценка узнавания — ${v}%`}
                />
                <span class="pl-bars__pct tabular" aria-hidden="true">{pct(b.share)}</span>
              </li>
            );
          })}
        </ul>
        <p class="muted pl-measure pl-small">Все доли узнавания приблизительны. Если на ступени меньше трёх ответов, долю рассчитываем только по модели.</p>
      </section>

      <section class="section" aria-labelledby="pl-range-title">
        <h2 class="section__title" id="pl-range-title">Что означает диапазон</h2>
        <div class="stack pl-measure">
          <p>По твоим отметкам и выбору перевода оцениваем долю знакомых записей на каждой ступени. Если были задания на выражения, они тоже влияют на расчёт. Каждую словарную статью считаем один раз, даже если у слова несколько значений.</p>
          <p class="muted">Границы показывают, как меняется расчёт при разбросе оценки внутри модели. Они не учитывают все ошибки подбора слов. Точность на независимой группе пока не проверена. Ориентируйся на результат, если проходил тест без подсказок и угадывания.</p>
        </div>
      </section>

      <section class="section" aria-labelledby="pl-rec-title">
        <h2 class="section__title" id="pl-rec-title">Что делать дальше</h2>
        <Card padding="l" class="pl-rec">
          <p>{rec.text}</p>
          <Button variant="secondary" icon={applied ? Check : undefined} disabled={applied} onClick={applyRec}>
            {applied ? 'Настройки применены' : `Выбрать ${rec.minutes} мин в день`}
          </Button>
        </Card>
      </section>

      <div class="pl-actions pl-actions--result">
        <Button size="l" onClick={makeLevel}>Выбрать уровень {level}</Button>
        <Button size="l" variant="secondary" onClick={startDaily}>Оставить текущий уровень</Button>
        {below.length > 0 && (
          <Button variant="secondary" size="l" icon={marked != null ? Check : undefined} disabled={marked != null} onClick={markKnown}>
            {marked != null ? `Отмечено: ${countLabel(marked, WORD_FORMS)}` : 'Отметить слова ниже уровня как знакомые'}
          </Button>
        )}
        <Button variant="ghost" size="l" icon={RotateCcw} onClick={onRetry}>Пройти ещё раз</Button>
      </div>
      {below.length > 0 && marked == null && (
        <p class="muted pl-measure pl-small">
          В списке {countLabel(below.length, WORD_FORMS)} с уровней ниже {level}. Ты отметил их как знакомые или верно выбрал перевод. Из плана уберём только новые слова из этого списка.
        </p>
      )}
    </div>
  );
}
