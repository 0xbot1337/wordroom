// The grammar step of the day: the first step of the route, the next one, or a check of what was learned.
import { dueSteps, levelTotals, nextStep } from '../grammar/route-model.js';

export function grammarStep(index, route, today) {
  const steps = index?.route;
  if (!steps?.length) return null;
  if (!route?.level) return { title: 'Грамматика по шагам', text: 'Короткие шаги по 10 минут от A1 до C2. Маршрут сам найдёт, с чего начать', to: '/grammar/route', action: 'Начать маршрут' };
  const step = nextStep(steps, route);
  const due = dueSteps(steps, route, today).length;
  if (!step && !due) return null;
  const level = levelTotals(steps, route, today).find((l) => l.level === (step ?? steps.at(-1)).level);
  return {
    title: step ? step.title : 'Проверка пройденного',
    text: `Грамматика, уровень ${level.level}: ${level.done + level.assumed} из ${level.total}${due ? '. Сначала короткое повторение' : ''}`,
    to: '/grammar/route/go', action: 'Шаг на сегодня',
  };
}
