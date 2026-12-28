// Goal and minutes a day: the step of the first visit and the dialog on the home page.
import { cx } from '../../components/cx.js';
import { Segmented } from '../../components/index.js';
import { GOALS, MINUTES, goalById, planDay } from '../../lib/route.js';
import { LESSON_MINUTES, sizeFor } from '../../lib/daily-plan.js';
import { dayKey } from '../../lib/date.js';
import { settings, theory, updateSettings, updateTheory } from '../../lib/store.js';
import './goal-form.css';

export function GoalForm({ goal, minutes, onGoal, onMinutes }) {
  const move = (e) => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const box = e.currentTarget, i = (Math.max(0, GOALS.findIndex((g) => g.id === goal)) + d + GOALS.length) % GOALS.length;
    onGoal(GOALS[i].id);
    requestAnimationFrame(() => box.querySelector(`[data-target="${GOALS[i].id}"]`)?.focus());
  };
  return (
    <div class="goal-form">
      <div class="goal-form__list" role="radiogroup" aria-label="Цель" onKeyDown={move}>
        {GOALS.map((g, i) => (
          <button key={g.id} type="button" role="radio" data-target={g.id} aria-checked={g.id === goal} tabIndex={g.id === goal || (!goal && !i) ? 0 : -1} class={cx('goal-form__item', g.id === goal && 'is-checked')} onClick={() => onGoal(g.id)}>
            <strong>{g.label}</strong><span class="muted">{g.text}</span>
          </button>
        ))}
      </div>
      <Segmented label="Сколько времени в день" value={minutes} onChange={(m) => onMinutes(Number(m))} options={MINUTES.map((m) => ({ value: m, label: `${m} мин` }))} />
    </div>
  );
}

/** Words of the daily lesson that fit into the share of words of the route. */
export function wordsFor(goalId, minutes) {
  const vocab = planDay({ goal: goalById(goalId) ?? goalById('general'), minutes })[0].minutes;
  return sizeFor(LESSON_MINUTES.reduce((a, b) => (Math.abs(b - vocab) < Math.abs(a - vocab) ? b : a)));
}
/** Saves the goal everywhere it matters: the route, the size of the lesson, the exam and the older «Практика по цели». */
export function saveGoal(goalId, minutes, more = {}) {
  const g = goalById(goalId), s = settings.peek();
  updateSettings({
    goal: goalId, minutes, ...wordsFor(goalId, minutes),
    routeStart: s.goal === goalId && s.routeStart ? s.routeStart : dayKey(),
    ...(g.exam && s.exam?.id !== g.exam && { exam: { id: g.exam, date: null } }),
    ...more,
  });
  updateTheory({ path: { ...theory.peek().path, goal: g.path } });
}
