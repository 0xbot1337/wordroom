// «Обзор»: today, totals, activity, weak words, courses and achievements. Every number comes from the learner's
// progress on this device (synced with the account); only the total of reviews may come from the server, because
// the device keeps the latest 20 000 of them.
import { useMemo } from 'preact/hooks';
import { Anchor, ArrowRight, BookOpen, CalendarCheck, Ear, FileText, Flame, GraduationCap, LibraryBig, Mic, PenLine, Play, Repeat, ScrollText, TrendingUp } from 'lucide-preact';
import { Button, Card, ProgressBar, ProgressRing, cx } from '../../components/index.js';
import { Homework } from '../../components/Homework.jsx';
import { TeacherWords } from '../../components/TeacherWords.jsx';
import { api } from '../../lib/api.js';
import { dayKey } from '../../lib/date.js';
import { useAsync } from '../../lib/hooks.js';
import { DAY_FORMS, REVIEW_FORMS, countLabel, formatNumber } from '../../lib/labels.js';
import { daily, german, progress, reviews, settings, theory, user } from '../../lib/store.js';
import { learningPlan } from '../../lib/training.js';
import { formatDuration } from '../learn/plan.js';
import { HeatStrip } from '../stats/Stats.jsx';
import { Courses } from './Courses.jsx';
import { WordList } from './WordList.jsx';
import { achievements, examSets, lessonsRead, skillNumbers, todayState, wordCounts } from './summary.js';

const WEAK_SHOWN = 8;
const CARD_FORMS = ['карточка', 'карточки', 'карточек'];
const NEW_FORMS = ['новое слово', 'новых слова', 'новых слов'];
const ICONS = { words: BookOpen, streak: Flame, reviews: Repeat, days: CalendarCheck, grammar: ScrollText, exams: GraduationCap, kept: Anchor, writing: PenLine, speech: Mic, ear: Ear, texts: FileText, books: LibraryBig, gain: TrendingUp };

function Tile({ label, value, hint }) {
  return (
    <div class="cab-tile">
      <dt>{label}</dt>
      <dd class="cab-tile__value tabular">{value}</dd>
      {hint && <dd class="cab-tile__hint">{hint}</dd>}
    </div>
  );
}

function Today({ due, fresh, now }) {
  const t = todayState(daily.value, settings.value, now);
  const title = t.met ? 'Занятие дня выполнено' : t.started ? 'Сегодня занятие уже началось' : fresh ? 'Начни первое занятие' : 'Сегодня занятия ещё не было';
  return (
    <Card padding="l" class="cab-today">
      <ProgressRing size={88} stroke={8} value={t.met || !t.goal ? Number(t.met) : t.newDone} max={t.met || !t.goal ? 1 : t.goal} tone={t.met ? 'good' : 'accent'}
        label="Новые слова сегодня" valueText={`${t.newDone} из ${t.goal}`}>
        <span class="cab-today__ring tabular"><strong>{t.newDone}</strong><span>из {t.goal}</span></span>
      </ProgressRing>
      <div class="cab-today__text">
        <h2 class="cab-card__title">{title}</h2>
        {t.started && <p>Сегодня: {countLabel(t.newDone, NEW_FORMS)}, {countLabel(t.reviewsDone, REVIEW_FORMS)}.</p>}
        <p class="muted">{due ? `К повторению сегодня: ${countLabel(due, CARD_FORMS)}.` : 'Повторять сегодня нечего.'} {t.goal > 0 && `Цель: ${countLabel(t.goal, NEW_FORMS)} в день.`}</p>
        <div class="row">
          {!t.met && <Button href="#/learn" icon={Play}>{t.started ? 'Продолжить занятие' : 'Начать занятие'}</Button>}
          {due > 0 && <Button href="#/review" variant="secondary">Повторить</Button>}
        </div>
      </div>
    </Card>
  );
}

function GermanCard({ counts }) {
  return (
    <Card padding="l" class="cab-card">
      <h2 class="cab-card__title">Немецкий</h2>
      <dl class="cab-tiles">
        <Tile label="Знаю" value={formatNumber(counts.known)} />
        <Tile label="Учу" value={formatNumber(counts.learning)} />
        <Tile label="К повторению" value={formatNumber(counts.due)} />
      </dl>
      <div class="row"><Button href="#/de/learn" icon={Play}>Начать занятие</Button></div>
    </Card>
  );
}

function Achievement({ id, title, forms, steps, value, earned, reached, next }) {
  const Icon = ICONS[id];
  return (
    <li class={cx('cab-ach', earned > 0 && 'is-earned')}>
      <span class="cab-ach__icon" aria-hidden="true"><Icon /></span>
      <div class="cab-ach__text">
        <h3 class="cab-ach__title">{title}</h3>
        <p>{earned ? `Есть: ${countLabel(reached, forms)}` : 'Пока впереди'}<span class="muted">, ступень {earned} из {steps.length}</span></p>
        {next
          ? <><ProgressBar value={value} max={next} label={`${title}: до следующей ступени`} valueText={`${value} из ${next}`} /><p class="muted tabular">{formatNumber(value)} из {formatNumber(next)}</p></>
          : <p class="muted">Все ступени пройдены: {countLabel(value, forms)}</p>}
      </div>
    </li>
  );
}

export function Overview({ act, now }) {
  const items = progress.value;
  const log = reviews.value;
  const th = theory.value;
  const today = dayKey(now);
  const isGerman = settings.value.course === 'de';
  const counts = useMemo(() => wordCounts(items, now), [items, today]);
  const de = useMemo(() => wordCounts(german.value, now), [german.value, today]);
  const weak = useMemo(() => learningPlan(log, items, now.getTime()).mistakes, [log, items, today]);
  const server = useAsync(() => api.get(`/api/stats?tz=${now.getTimezoneOffset()}`), [user.value?.id]);
  const total = Math.max(act.reviews, Number(server.data?.totalReviews) || 0);
  const started = total > 0 || counts.known + counts.learning > 0;
  const english = !isGerman || started;
  const germanCard = (isGerman || de.known + de.learning > 0) && <GermanCard counts={de} />;
  const earned = achievements({
    words: counts.known + counts.learning + de.known + de.learning,
    streak: act.best,
    reviews: total,
    days: act.days,
    grammar: lessonsRead(th),
    exams: examSets(th),
    ...skillNumbers(th, items),
  }).filter((a) => english || a.id === 'words');
  return (
    <div class="stack cab-overview">
      <Homework />
      <p><a href="#/groups">Группы с преподавателем</a></p>
      <TeacherWords />
      {isGerman && germanCard}
      {english && (
        <>
          {isGerman && <h2 class="section__title">Английский</h2>}
          <Today due={counts.due} fresh={!started} now={now} />
          <Card padding="l">
            <dl class="cab-tiles">
              <Tile label="Знаю" value={formatNumber(counts.known)} hint="Слова и выражения" />
              <Tile label="Учу" value={formatNumber(counts.learning)} hint="Слова и выражения" />
              <Tile label="Новых за неделю" value={formatNumber(counts.fresh)} hint="Начато за 7 дней" />
              <Tile label="Повторений" value={formatNumber(total)} hint={`За неделю: ${formatNumber(act.week.reviews)}`} />
              <Tile label="Время занятий" value={formatDuration(act.ms)} hint={`За неделю: ${formatDuration(act.week.ms)}`} />
              <Tile label="Лучшая серия" value={countLabel(act.best, DAY_FORMS)} hint={`Сейчас: ${countLabel(act.streak, DAY_FORMS)}`} />
            </dl>
          </Card>
          <div class="cab-grid">
            <Card padding="l" class="cab-card">
              <h2 class="cab-card__title">Последние 12 недель</h2>
              <HeatStrip byDay={act.byDay} today={today} now={now} />
              <div class="row cab-card__foot"><Button variant="secondary" href="#/stats" iconRight={ArrowRight}>Вся статистика</Button><Button variant="ghost" href="#/account?tab=words">Мои слова</Button></div>
            </Card>
            <Card padding="l" class="cab-card">
              <h2 class="cab-card__title">Слабые слова</h2>
              {weak.length
                ? <WordList keys={weak.slice(0, WEAK_SHOWN)} />
                : <p class="muted">Здесь появятся слова с ошибками. Два верных ответа подряд убирают слово из списка.</p>}
              {weak.length > 0 && <div class="row cab-card__foot"><Button variant="secondary" href="#/coach" iconRight={ArrowRight}>Работа над ошибками</Button></div>}
            </Card>
          </div>
          <Courses />
        </>
      )}
      {!isGerman && germanCard}
      <Card padding="l" class="cab-card">
        <h2 class="cab-card__title">Достижения</h2>
        <ul class="cab-achs">{earned.map((a) => <Achievement key={a.id} {...a} />)}</ul>
      </Card>
    </div>
  );
}
