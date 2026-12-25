// The grammar route in one card: what is next and how far the level is. Used on «Грамматика» and «Сегодня».
import { ArrowRight, Route as RouteIcon } from 'lucide-preact';
import { Button, Card, ProgressBar } from '../../components/index.js';
import { theory } from '../../lib/store.js';
import { getLessonsIndex } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { href } from '../../lib/router.js';
import { dayKey } from '../../lib/date.js';
import { dueSteps, levelTotals, nextStep } from './route-model.js';
import './route.css';

/** `here`: the card stands on the route page itself. */
export function RouteCard({ here = false }) {
  const { data: index } = useAsync(() => getLessonsIndex(), []);
  const steps = index?.route;
  if (!steps?.length) return null;
  const route = theory.value.route;
  const today = dayKey();
  if (!route?.level) {
    return (
      <Card class="rt-card" padding="l">
        <div class="rt-card__text">
          <h2><RouteIcon aria-hidden="true" /> Вся грамматика одним маршрутом</h2>
          <p>Короткие шаги по 10 минут от A1 до C2. Маршрут сам найдёт, с чего начать, и вернёт тему, пока она не забылась.</p>
        </div>
        <Button size="l" iconRight={ArrowRight} href={href('/grammar/route')}>Начать маршрут</Button>
      </Card>
    );
  }
  const step = nextStep(steps, route);
  const due = dueSteps(steps, route, today).length;
  if (!step && !due) return null;
  const level = levelTotals(steps, route, today).find((l) => l.level === (step ?? steps.at(-1)).level);
  const lesson = index.grammar.find((l) => l.id === step?.lesson);
  return (
    <Card class="rt-card" padding="l">
      <div class="rt-card__text">
        <h2><RouteIcon aria-hidden="true" /> {step ? step.title : 'Проверка пройденного'}</h2>
        <p class="muted">{lesson && `${lesson.title}. `}Уровень {level.level}, пройдено {level.done + level.assumed} из {level.total}{due > 0 && '. Сначала короткое повторение'}</p>
        <ProgressBar size="s" value={level.done + level.assumed} max={level.total} label={`Шаги уровня ${level.level}`} />
      </div>
      <div class="row">
        <Button size="l" iconRight={ArrowRight} href={href('/grammar/route/go')}>Шаг на сегодня</Button>
        {!here && <Button variant="secondary" href={href('/grammar/route')}>Маршрут</Button>}
      </div>
    </Card>
  );
}
