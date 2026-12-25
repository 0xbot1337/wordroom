// «Маршрут по грамматике»: where to start, the next step, the map of levels, the learner's own sentences.
import { useState } from 'preact/hooks';
import { CircleCheck, Gauge, RotateCcw } from 'lucide-preact';
import { Button, Card, Chip, ConfirmDialog, ErrorState, ProgressBar, Skeleton, cx } from '../../components/index.js';
import { settings, theory, updateTheory } from '../../lib/store.js';
import { getLessonsIndex } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { href } from '../../lib/router.js';
import { dayKey } from '../../lib/date.js';
import { LEVELS, LEVEL_NAMES } from '../../lib/labels.js';
import { CopyButton } from '../plus/CopyButton.jsx';
import { RouteCard } from './RouteCard.jsx';
import { ASSUMED, levelTotals, nextStep, placeAt } from './route-model.js';
import './grammar.css';
import './route.css';

const STATE_LABELS = { new: 'впереди', again: 'повторить', due: 'пора проверить', assumed: 'по тесту знакомо', learned: 'пройдено', strong: 'держится' };

function Start({ steps }) {
  const begin = (level) => updateTheory((t) => ({ route: { ...t.route, ...placeAt(steps, level, dayKey(), t.route?.steps) } }));
  return (
    <Card padding="l" class="rt-start">
      <h2>Найдём твоё место</h2>
      <p>Тест из 6–9 вопросов определит уровень, с которого стоит начать. Если уровень известен, выбери его сам.</p>
      <div class="row"><Button size="l" icon={Gauge} href={href(`/grammar/route/go?test=${settings.value.level}`)}>Пройти тест</Button></div>
      <div class="gr-filter" role="group" aria-label="Начать с уровня">{LEVELS.map((l) => <Chip key={l} onClick={() => begin(l)}>{l}</Chip>)}</div>
      <ol class="rt-how">
        <li><b>Сначала попытка.</b> Три вопроса до объяснения: так правило запоминается лучше, а знакомое не нужно читать.</li>
        <li><b>Правило и практика.</b> Только нужный раздел урока и несколько разных заданий. Ошибка вернётся в этом же шаге.</li>
        <li><b>Своё предложение</b> со словом, которое ты сейчас учишь.</li>
        <li><b>Возвращение.</b> Каждая тема проверяется через 2, 7, 30 и 90 дней. Забылась, значит снова в маршруте.</li>
      </ol>
    </Card>
  );
}

function Level({ data, lessons, current }) {
  const { level, steps, states, total, done, assumed, again } = data;
  const [open, setOpen] = useState(false);
  const byLesson = [];
  steps.forEach((s, i) => {
    let group = byLesson.find((g) => g.id === s.lesson);
    if (!group) byLesson.push(group = { id: s.lesson, title: lessons.get(s.lesson)?.title ?? s.lesson, items: [] });
    group.items.push({ step: s, state: states[i] });
  });
  return (
    <section class={cx('rt-level', current && 'is-current')} aria-labelledby={`rt-${level}`}>
      <h3 id={`rt-${level}`}>{level} <span class="muted">{LEVEL_NAMES[level]}</span></h3>
      <p class="muted">Пройдено {done} из {total}{assumed > 0 && `, по тесту знакомо ${assumed}`}{again > 0 && `, повторить ${again}`}</p>
      <div class="rt-dots" aria-hidden="true">{states.map((st, i) => <span key={steps[i].id} class={`rt-dot rt-dot--${st}`} />)}</div>
      <details onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>Все шаги уровня</summary>
        {open && byLesson.map((g) => (
          <div key={g.id} class="rt-lesson">
            <h4>{g.title}</h4>
            <ul role="list">{g.items.map(({ step, state }) => (
              <li key={step.id}><a href={href(`/grammar/route/go?step=${encodeURIComponent(step.id)}`)}>{step.title}</a> <span class={`rt-state rt-state--${state}`}>{STATE_LABELS[state]}</span></li>
            ))}</ul>
          </div>
        ))}
      </details>
    </section>
  );
}

export default function GrammarRoute() {
  const { data: index, error, slow, reload } = useAsync(() => getLessonsIndex(), []);
  const [asking, setAsking] = useState(false);
  const route = theory.value.route;
  const steps = index?.route ?? [];
  const today = dayKey();
  const totals = steps.length ? levelTotals(steps, route, today) : [];
  const at = route?.level && steps.length ? nextStep(steps, route)?.level : null;
  const learned = Object.values(route?.steps ?? {}).filter((r) => r[0] > 0).length;
  const lessons = new Map((index?.grammar ?? []).map((l) => [l.id, l]));
  // What the level test assumed is dropped, what was really learned stays.
  const restart = () => {
    updateTheory((t) => ({ route: { ...t.route, level: null, steps: Object.fromEntries(Object.entries(t.route.steps ?? {}).filter(([, r]) => r[0] !== ASSUMED)) } }));
    setAsking(false);
  };
  return (
    <div class="page rt-page">
      <header class="page-head"><div class="page-head__text">
        <a class="path-link" href={href('/grammar')}>← Грамматика</a>
        <h1>Маршрут по грамматике</h1>
        <p class="page-head__lead">Один путь для любого уровня: {steps.length || '…'} шагов по 10 минут от первых предложений до C2.</p>
      </div></header>
      {error && <ErrorState error={error} onRetry={reload} />}
      {!index && !error && slow && <Skeleton lines={6} />}
      {steps.length > 0 && (route?.level ? <RouteCard here /> : <Start steps={steps} />)}
      {route?.level && learned > 0 && <p class="rt-sum"><CircleCheck aria-hidden="true" /> Пройдено шагов: {learned} из {steps.length}</p>}
      {totals.length > 0 && (
        <section class="section" aria-labelledby="rt-map">
          <h2 id="rt-map">Карта маршрута</h2>
          <div class="rt-levels">{totals.map((t) => <Level key={t.level} data={t} lessons={lessons} current={t.level === at} />)}</div>
        </section>
      )}
      {route?.mine?.length > 0 && (
        <section class="section" aria-labelledby="rt-mine">
          <h2 id="rt-mine">Мои предложения</h2>
          <ul class="rt-mine" role="list">{route.mine.map((m, i) => <li key={i}><span lang="en">{m.text}</span> <small class="muted">{steps.find((s) => s.id === m.step)?.title}</small></li>)}</ul>
          <CopyButton text={route.mine.map((m) => m.text).join('\n')}>Скопировать для преподавателя</CopyButton>
        </section>
      )}
      {route?.level && <p class="section"><Button variant="ghost" icon={RotateCcw} onClick={() => setAsking(true)}>Выбрать другой уровень</Button></p>}
      <ConfirmDialog open={asking} title="Выбрать место заново?" text="Пройденные шаги сохранятся. Отметки «по тесту знакомо» исчезнут, пока ты не пройдёшь тест или не выберешь уровень." confirmLabel="Выбрать" onConfirm={restart} onClose={() => setAsking(false)} />
    </div>
  );
}
