// Courses that are still being made (/c/<language>/<section>): the same menu as in English, a few first words that can
// be heard and practised, and an honest «В разработке» where nothing is ready yet. No progress is stored here.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Volume2 } from 'lucide-preact';
import { Button, IconButton } from '../../components/index.js';
import { courses, coursePath } from '../../lib/courses.js';
import { settings, updateSettings } from '../../lib/store.js';
import { href } from '../../lib/router.js';
import { deviceVoices } from '../../lib/speech.js';
import { useDocumentTitle } from '../../lib/hooks.js';
import NotFound from '../NotFound.jsx';
import { SECTION_TITLES } from './sections.js';
import { Soon, SoonBadge } from './Soon.jsx';
import { FIRST_NOTE, starterWords } from './starter.js';
import './languages.css';

const voiceFor = (locale) => globalThis.speechSynthesis?.getVoices().find((v) => v.lang.replace('_', '-').toLowerCase().startsWith(locale.slice(0, 2)));

function say(text, locale) {
  const synth = globalThis.speechSynthesis;
  const voice = voiceFor(locale);
  if (!synth || !voice) return;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text.split(' / ')[0]);
  u.lang = locale; u.voice = voice; u.rate = 0.85;
  synth.speak(u);
}

const Word = ({ course, w }) => <bdi lang={course.id} dir={course.dir}>{w}</bdi>;

function Words({ course, words, audible }) {
  return (
    <ul class="lang-words">
      {words.map((x) => (
        <li key={x.ru} class="card lang-word">
          <span class="lang-word__text"><strong><Word course={course} w={x.w} /></strong>{x.read && <span class="muted">{x.read}</span>}<span>{x.ru}</span></span>
          {audible && <IconButton icon={Volume2} label={`Послушать: ${x.w}`} onClick={() => say(x.w, course.locale)} />}
        </li>
      ))}
    </ul>
  );
}

const mixed = (list) => list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);

/** Ten questions on the first words: choose the translation (by ear when `listen`). */
function Quiz({ course, words, listen = false }) {
  const [round, setRound] = useState(0);
  const tasks = useMemo(() => mixed(words).slice(0, 10).map((x) => ({ ...x, options: mixed([x.ru, ...mixed(words.filter((y) => y !== x)).slice(0, 3).map((y) => y.ru)]) })), [words, round]);
  const [at, setAt] = useState(0);
  const [picked, pick] = useState(null);
  const [right, setRight] = useState(0);
  const task = tasks[at];
  useEffect(() => { if (listen && task) say(task.w, course.locale); }, [at, round]);
  if (!task) return (
    <section class="card card--pad-l lang-quiz" role="status">
      <h2>Верно {right} из {tasks.length}</h2>
      <Button onClick={() => { setRound(round + 1); setAt(0); setRight(0); pick(null); }}>Ещё раз</Button>
    </section>
  );
  const choose = (ru) => { if (picked) return; pick(ru); if (ru === task.ru) setRight(right + 1); };
  return (
    <section class="card card--pad-l lang-quiz">
      <p class="muted">{at + 1} из {tasks.length} · выбери перевод</p>
      {listen && !picked
        ? <Button variant="secondary" icon={Volume2} onClick={() => say(task.w, course.locale)}>Послушать ещё раз</Button>
        : <p class="lang-quiz__word"><Word course={course} w={task.w} />{task.read && <small class="muted"> {task.read}</small>}</p>}
      <div class="lang-quiz__options">
        {task.options.map((ru) => (
          <Button key={ru} variant="secondary" class={picked && (ru === task.ru ? 'is-right' : ru === picked ? 'is-wrong' : '')} aria-pressed={picked === ru} onClick={() => choose(ru)}>{ru}</Button>
        ))}
      </div>
      {picked && <p role="status">{picked === task.ru ? 'Верно.' : `Правильный ответ: ${task.ru}.`}</p>}
      {picked && <Button onClick={() => { pick(null); setAt(at + 1); }}>Дальше</Button>}
    </section>
  );
}

export default function Language({ params = {} }) {
  const course = courses.find((c) => c.soon && c.id === params.lang);
  const section = params.section ?? 'home';
  useEffect(() => { if (course && settings.peek().course !== course.id) updateSettings({ course: course.id }); }, [course?.id]);
  useEffect(() => () => globalThis.speechSynthesis?.cancel(), []);
  useDocumentTitle(course ? `${course.title}${SECTION_TITLES[section] && section !== 'home' ? ` · ${SECTION_TITLES[section]}` : ''}` : 'Страница не найдена');
  const words = useMemo(() => starterWords(course?.id), [course?.id]);
  if (!course || !SECTION_TITLES[section]) return <NotFound />;
  deviceVoices.value; // the list of voices of the device arrives later
  const audible = Boolean(voiceFor(course.locale));
  const home = section === 'home';
  const silent = <p class="muted">На этом устройстве нет голоса для этого языка, поэтому звука не будет.</p>;
  return (
    <div class="page">
      <header class="page-head">
        <div class="page-head__text">
          <p class="page-head__lead"><Word course={course} w={course.native} /></p>
          <h1>{home ? course.title : SECTION_TITLES[section]}</h1>
          {home && <SoonBadge />}
        </div>
      </header>
      {home && <p>Курс только строится. Уже можно выучить первые слова и фразы, остальные разделы заполнятся позже.</p>}
      {home && <div class="row lang-start"><a class="btn btn--primary" href={href(coursePath(course.id, 'practice'))}>Потренировать первые слова</a></div>}
      {(home || section === 'library') && <><Words course={course} words={words} audible={audible} />{!audible && silent}</>}
      {(section === 'practice' || section === 'learn') && <Quiz key={section} course={course} words={words} />}
      {section === 'listening' && (audible ? <Quiz key={section} course={course} words={words} listen /> : silent)}
      {section === 'grammar' && <section class="card card--pad-l"><h2>С чего начать</h2><p>{FIRST_NOTE[course.id]}</p></section>}
      {section === 'speaking' && <Words course={course} words={[...words.slice(0, 8), ...words.slice(-4)]} audible={audible} />}
      {!home && <Soon lang={course.id} section={section} home={href(coursePath(course.id))} />}
    </div>
  );
}
