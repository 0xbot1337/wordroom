// «Отчёт за неделю» (/report): what was done, what got better, what to do next; below, whether words stay in memory.
import { useMemo } from 'preact/hooks';
import { Button, Card, EmptyState } from '../../components/index.js';
import { dayKey, formatDay, parseDay } from '../../lib/date.js';
import { workByDay } from '../../lib/journal.js';
import { DAY_FORMS, WORD_FORMS, countLabel } from '../../lib/labels.js';
import { effect, weekReport } from '../../lib/report.js';
import { href } from '../../lib/router.js';
import { progress, reviews, theory } from '../../lib/store.js';
import { activeDates } from '../path/plan.js';
import { KINDS, slipProfile } from '../../lib/slips.js';
import '../../study/kit/kit.css';
import '../stats/stats.css';

const pct = ({ ok, n }) => (n ? `${Math.round((ok / n) * 100)}%` : '—');
const month = (m) => parseDay(`${m}-01`).toLocaleDateString('ru', { month: 'long', year: 'numeric' });
const LINKS = { vocab: '/learn', grammar: '/grammar/route', reading: '/reading', listening: '/listening', speaking: '/dialogs', writing: '/writing', exam: '/exams' };

/** Mistakes in the learner's own sentences for 30 days, with the change. Shared with «Мои ошибки». */
export function SlipTable({ rows }) {
  return (
    <div class="stats-skills__scroll"><table class="stats-skills">
      <thead><tr><th scope="col">Вид ошибки</th><th scope="col">За 30 дней</th><th scope="col">Было раньше</th><th scope="col">Изменение</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.kind}><th scope="row"><a href={href(r.to)}>{KINDS[r.kind].label}</a></th><td>{r.n}</td><td>{r.before || '—'}</td><td>{r.change == null ? 'Первый месяц' : r.change < 0 ? `меньше на ${-r.change}` : r.change ? `больше на ${r.change}` : 'столько же'}</td></tr>)}</tbody>
    </table></div>
  );
}

export default function Report() {
  const today = dayKey(), log = reviews.value, items = progress.value, th = theory.value;
  const work = useMemo(() => workByDay(log, th.days, activeDates(th.path ?? {})), [log, th]);
  const r = useMemo(() => weekReport({ work, items, slips: th.slips, log, today }), [work, items, th, today]);
  const long = useMemo(() => effect(log, items, today), [log, items, today]);
  const slips = slipProfile(th.slips, log, today);
  if (!work.size) return <div class="page"><h1>Отчёт за неделю</h1><EmptyState title="Отчёт появится после первых занятий" text="Здесь будет видно, сколько времени досталось каждому навыку и какие ошибки повторяются." action={<Button href={href('/')}>К плану на сегодня</Button>} /></div>;
  const diff = r.minutes - r.before;
  const goal = r.slips[0] ? { title: `Потренируй: ${r.slips[0].label.toLowerCase()}`, text: `За неделю ошибок: ${r.slips[0].week}. Пяти минут хватит на десять заданий.`, to: r.slips[0].to }
    : r.fell ? { title: `Вернись к навыку «${r.fell.label.toLowerCase()}»`, text: `Неделей раньше на него ушло ${r.fell.before} мин, сейчас ${r.fell.minutes}.`, to: LINKS[r.fell.id] }
      : { title: 'Продолжай по плану', text: 'Повторяющихся ошибок не видно. Попробуй занятие по теме, где есть все навыки сразу.', to: '/themes' };
  return (
    <div class="page kit">
      <h1>Отчёт за неделю</h1>
      <p class="muted">{formatDay(r.from)} – {formatDay(today)}</p>
      <Card padding="l" class="kit">
        <h2>{countLabel(r.days, DAY_FORMS)} с занятиями, {r.minutes} мин</h2>
        <p>{r.before ? (diff > 0 ? `Это на ${diff} мин больше, чем неделей раньше.` : diff < 0 ? `Это на ${-diff} мин меньше, чем неделей раньше.` : 'Столько же, сколько неделей раньше.') : 'Это первая неделя, сравнивать пока не с чем.'}</p>
        <p>Новых слов: {r.learned}. {r.kept ? `Закрепилось: ${countLabel(r.kept, WORD_FORMS)}, их удалось вспомнить через три дня и позже.` : 'Закреплённых пока нет: для этого слово нужно вспомнить через три дня или позже.'}</p>
        {r.better && <p>Стало лучше: {r.better.label.toLowerCase()}. Ошибок было {r.better.before}, за последние 30 дней {r.better.n}.</p>}
      </Card>
      <Card padding="l" class="kit"><h2>Главное на следующую неделю</h2><p><strong>{goal.title}.</strong> {goal.text}</p><Button href={href(goal.to)}>Начать</Button></Card>
      <Card padding="l" class="kit"><h2>Время по навыкам</h2>
        <ul class="skill-bars">{r.skills.map((s) => <li key={s.id} style={{ '--skill': `var(--skill-${s.id})`, '--w': `${Math.round((s.minutes / Math.max(1, ...r.skills.map((x) => x.minutes))) * 100)}%` }}><span>{s.label}</span><i aria-hidden="true" /><b class="tabular">{s.minutes} мин</b></li>)}</ul>
      </Card>
      {slips.length > 0 && <Card padding="l" class="kit"><h2>Ошибки за 30 дней</h2><SlipTable rows={slips} /></Card>}
      <Card padding="l" class="kit"><h2>Остаются ли слова в памяти</h2>
        <p>Берём первый ответ через неделю и через месяц после знакомства со словом. Если доля держится, занятия работают.</p>
        <div class="stats-skills__scroll"><table class="stats-skills"><thead><tr><th scope="col">Начато</th><th scope="col">Слов</th><th scope="col">Через неделю</th><th scope="col">Через месяц</th><th scope="col">По памяти</th></tr></thead>
          <tbody>{long.map((x) => <tr key={x.month}><th scope="row">{month(x.month)}</th><td>{x.started}</td><td>{pct(x.week)}</td><td>{pct(x.late)}</td><td>{x.active}</td></tr>)}</tbody></table></div>
        <p class="muted">Пока слов мало, проценты сильно прыгают.</p>
      </Card>
    </div>
  );
}
