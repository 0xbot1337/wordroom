// «/exams/:exam/notebook»: diagnosis (weak topics, forecast, timetable), the notebook of mistakes, attempts at full tests.
import { useEffect } from 'preact/hooks';
import { Button, Card, Chip } from '../../components/index.js';
import { dayKey, formatDay } from '../../lib/date.js';
import { countLabel } from '../../lib/labels.js';
import { href, navigate } from '../../lib/router.js';
import { settings, theory, updateSettings } from '../../lib/store.js';
import { attempts, forecast, notebook, timetable, topicStates } from './diagnosis.js';
import { scoreText } from './model.js';
import { AGAIN_DAYS } from './progress.js';
import { Back, Txt, pageState, useExam } from './parts.jsx';
import { hasPrep } from './prep/shared.jsx';
import '../../study/kit/kit.css';
import '../stats/stats.css';

const MISTAKES = ['ошибка', 'ошибки', 'ошибок'];
const STATE = { weak: ['Слабая', 'warn'], ok: ['Идёт', null], strong: ['Уверенно', 'good'], new: ['Не начата', null] };
const day = (ms) => formatDay(dayKey(new Date(ms)));

export default function Notebook({ params = {} }) {
  const idx = useExam(params.exam), { exam } = idx, th = theory.value;
  const back = <Back to={`/exams/${params.exam}`}>К экзамену</Back>;
  // An exam with the whole preparation has its own pages; old links come to them.
  const moved = hasPrep(exam);
  useEffect(() => { if (moved) navigate(`/exams/${exam.id}/errors`, { replace: true }); }, [moved]);
  const state = pageState({ back, idx, found: exam, title: 'Такого экзамена нет', text: 'Выбери экзамен из списка.', to: '/exams', action: 'К экзаменам' });
  if (state) return state;
  if (moved) return null;
  const today = dayKey(), mine = settings.value.exam?.id === exam.id ? settings.value.exam : null;
  const states = topicStates(th, exam), weak = states.filter((t) => t.state === 'weak'), tried = states.filter((t) => t.state !== 'new');
  const guess = forecast(th, exam), plan = timetable(th, exam, mine?.date, today), pages = notebook(th, exam), log = attempts(th, exam);
  const to = (t, tail = '') => href(`/exams/${exam.id}/${t.id}${tail}`);
  return (
    <div class="page exm-page kit">
      {back}
      <h1>Диагностика и тетрадь ошибок</h1>
      <p>{exam.title}. Всё посчитано по твоим ответам на сайте.</p>
      <Card padding="l" class="kit">
        <h2>Где ты сейчас</h2>
        {guess ? <p><strong>Ориентировочно {guess.from}–{guess.to}% верных ответов.</strong> {guess.by === 'tests' ? `По последним пробным тестам: ${guess.n}.` : `По практике в темах: ${guess.n}. После пробного теста оценка станет точнее.`} Это не обещание балла: на экзамене другие задания, время и волнение.</p>
          : <p>Данных для прогноза мало. Реши пробный тест или хотя бы по одному набору в половине тем.</p>}
        {weak.length > 0 ? <><h3>Начни с этих тем</h3><ul class="kit-variants">{weak.slice(0, 5).map((t) => <li key={t.topic.id}><a href={to(t.topic)}><Txt text={`${t.topic.tasks}: ${t.topic.title}`} gloss={false} /></a><span class="muted">{t.right != null ? `верно ${t.right}%` : ''}{t.mistakes ? `, ${countLabel(t.mistakes, MISTAKES)}` : ''}</span></li>)}</ul></> : tried.length > 0 && <p>Слабых тем среди начатых нет.</p>}
      </Card>
      <Card padding="l" class="kit">
        <h2>Расписание до экзамена</h2>
        <label class="field"><span class="field__label">Дата экзамена</span><input class="input" type="date" min={today} value={mine?.date ?? ''} onChange={(e) => updateSettings({ exam: { id: exam.id, date: e.currentTarget.value || null } })} /></label>
        {plan.length ? <ol class="kit-variants">{plan.map((w) => <li key={w.from}><strong>{formatDay(w.from)} – {formatDay(w.to)}</strong><span>{w.rest ? 'Пробный тест, разбор ошибок и отдых перед экзаменом' : <>{w.topics.map((t, i) => <span key={t.id}>{i > 0 && ', '}<a href={to(t)}>{t.tasks}</a></span>)}{w.topics.length ? (w.test ? ' и пробный тест' : '') : w.test ? 'Пробный тест и ошибки из тетради' : 'Повторение ошибок из тетради'}</>}</span></li>)}</ol>
          : <p>Поставь дату, и темы разойдутся по неделям: сначала слабые, потом новые.</p>}
      </Card>
      <Card padding="l" class="kit">
        <h2>Тетрадь ошибок</h2>
        <p>Ошибка попадает сюда сама. Разбор показывает объяснение, рядом теория и похожие задания. Исправленное вернётся на проверку через {AGAIN_DAYS} дней.</p>
        {pages.length ? <ul class="exm-notebook">{pages.map((p) => <li key={p.topic.id}>
          <h3><Txt text={`${p.topic.tasks}: ${p.topic.title}`} gloss={false} /></h3>
          <p class="muted">{[p.open.length && countLabel(p.open.length, MISTAKES), p.again.length && `на проверку: ${p.again.length}`].filter(Boolean).join(', ')}</p>
          <div class="row">{p.open.length > 0 && <Button href={to(p.topic, '?view=practice&run=mistakes')}>Разобрать</Button>}{p.again.length > 0 && <Button variant={p.open.length ? 'secondary' : 'primary'} href={to(p.topic, '?view=practice&run=again')}>Проверить</Button>}<Button variant="ghost" href={to(p.topic)}>Теория</Button><Button variant="ghost" href={to(p.topic, '?view=practice&run=mix')}>Похожие задания</Button></div>
        </li>)}</ul> : <p>Ошибок пока нет.</p>}
      </Card>
      {log.length > 0 && <Card padding="l" class="kit"><h2>Попытки пробных тестов</h2>
        <div class="stats-skills__scroll"><table class="stats-skills"><thead><tr><th scope="col">Когда</th><th scope="col">Тест</th><th scope="col">Результат</th><th scope="col">Минут</th><th scope="col">К прошлой</th></tr></thead>
          <tbody>{log.map((a) => <tr key={`${a.test}${a.at}`}><th scope="row">{day(a.at)}</th><td>{a.title}</td><td>{scoreText(a)} ({a.percent}%)</td><td>{a.minutes || '—'}</td><td>{a.change == null ? '—' : a.change > 0 ? `+${a.change}%` : `${a.change}%`}</td></tr>)}</tbody></table></div></Card>}
      <Card padding="l" class="kit"><h2>Все темы</h2><ul class="kit-variants">{states.map((t) => <li key={t.topic.id}><Chip size="s" tone={STATE[t.state][1]}>{STATE[t.state][0]}</Chip><a href={to(t.topic)}><Txt text={`${t.topic.tasks}: ${t.topic.title}`} gloss={false} /></a><span class="muted">{t.right != null ? `${t.right}%, ` : ''}наборов {t.done} из {t.sets}</span></li>)}</ul></Card>
    </div>
  );
}
