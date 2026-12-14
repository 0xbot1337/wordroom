// «Гайд» (/guide): what every section is for, a recommended routine, how repetition works,
// hidden translations and hover help, keyboard shortcuts. The coach-mark tour restarts from here.
import {Handbook} from './News.jsx';
import {settings} from '../../lib/store.js';
import {germanSections,germanPath} from '../../lib/courses.js';
import { useId } from 'preact/hooks';
import { Play, Lightbulb, Repeat, Languages, Keyboard, MapPin, ChartColumn } from 'lucide-preact';
import { Button, Card, Kbd } from '../../components/index.js';
import { href, navigate } from '../../lib/router.js';
import { useDocumentTitle } from '../../lib/hooks.js';
import { MAIN_NAV, LISTENING } from '../../shell/nav.js';
import { restartTour } from './tour.js';
import { material } from '../../lib/content.js';
import { SECTIONS as baseSections, ROUTINE as baseRoutine, SHORTCUTS, REPETITION as baseRepetition, HINTS as baseHints } from './guide-data.js';
import './guide.css';

const ICONS = { ...Object.fromEntries([...MAIN_NAV, LISTENING].map((n) => [n.name, n.icon])), stats: ChartColumn };
const germanHelp = {
  home: 'Выбери уровень и включи «Три языка», если хочешь видеть доступные английские значения вместе с немецкими и русскими.',
  learn: 'Выбери время или количество слов. Во время знакомства «Уже знаю» убирает слово из практики. Чтобы вернуть его, найди его в словаре и нажми «Вернуть в обучение».',
  practice: 'Тренируй перевод в обе стороны, написание, слова в предложениях, артикли и множественное число. После ответа открой заметки к слову.',
  read: 'Выбери рассказ или вставь свой текст. Нажми на подчёркнутое слово, чтобы увидеть его словарную форму. Ответь на вопрос по прочитанному.',
  listen: 'Прослушай текст или диалог. Начни со скорости 0,7× и попробуй ответить без расшифровки. При необходимости нажми «Показать текст».',
  dictionary: 'Ищи по слову или переводу. Нажми «Сохранить», чтобы добавить слово в избранное. Открой заметки для своей ассоциации или подсказок других учеников.',
  phrases: 'Читай выражения целиком вместе с примерами. Нажми кнопку тренировки, чтобы проверить, помнишь ли ты перевод.',
  grammar: 'Выбери тему и открой «Правило и пример». После ответа появится разбор. Для закрепления рода и числа используй отдельные упражнения.',
  dialog: 'Слушай реплики по очереди и отвечай за собеседника B. Затем проверь понимание вопросом в конце.',
  test: 'Ответь на 30 вопросов и выбери стартовый уровень. Тест оценивает узнавание слов, а разговорные навыки стоит проверить отдельно.',
  stats: 'Сравни число верных ответов с числом попыток и посмотри, сколько материалов уже пройдено.'
};

function Block({ icon: Icon, title, children, lead }) {
  const id = useId();
  return (
    <section class="guide-block" aria-labelledby={`g-${id}`}>
      <h2 id={`g-${id}`} class="guide-block__title">
        {Icon && <Icon aria-hidden="true" />}
        {title}
      </h2>
      {lead && <p class="muted guide-block__lead">{lead}</p>}
      {children}
    </section>
  );
}

export default function Guide() {
  useDocumentTitle('Гайд');
  const {sections:SECTIONS,routine:ROUTINE,paragraphs:REPETITION,items:HINTS}=
    material('lesson:guide',{sections:baseSections,routine:baseRoutine,paragraphs:baseRepetition,items:baseHints});
  const replay = () => { navigate('/'); restartTour(); };
  const german=settings.value.course==='de';
  const sections=german ? germanSections.map(([id,title,icon])=>({path:germanPath(id),title,icon,text:germanHelp[id]})) : SECTIONS;
  return (
    <div class="page guide">
      <header class="page-head">
        <div class="page-head__text">
          <h1>Гайд по Wordroom</h1>
          <p class="page-head__lead">Что где лежит, как заниматься и как не терять слова.</p>
        </div>
        {!german&&<div class="page-head__actions">
          <Button variant="secondary" icon={Play} onClick={replay}>Показать тур заново</Button>
        </div>}
      </header>

      <Handbook/>
      {german ? <Block icon={Lightbulb} title="Как заниматься немецким">
        <p>Начни с десяти слов. Сохрани трудные слова вместе с артиклем и придумай фразу с каждым. Заверши занятие коротким диалогом. На следующий день открой его в аудировании и послушай без текста.</p>
      </Block> : <Block icon={Lightbulb} title="Как заниматься" lead="Регулярность важнее длины. Вот спокойный режим, с которым слова остаются надолго.">
        <ol class="guide-routine">
          {ROUTINE.map((r, i) => (
            <li key={r.title} class="guide-routine__item">
              <span class="guide-routine__n" aria-hidden="true">{i + 1}</span>
              <div>
                <h3>{r.title}</h3>
                <p class="muted">{r.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </Block>}

      <Block icon={MapPin} title="Разделы" lead="Нажми на карточку, чтобы перейти.">
        <ul class="guide-sections">
          {sections.map((s) => {
            const Icon = ICONS[s.icon] ?? ICONS.today;
            return (
              <li key={s.path}>
                <a class="guide-section" href={href(s.path)}>
                  <span class="guide-section__icon"><Icon aria-hidden="true" /></span>
                  <span class="guide-section__body">
                    <strong>{s.title}</strong>
                    <span class="muted">{s.text}</span>
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      </Block>

      {german ? <Block icon={Keyboard} title="Во время занятия">
        <p>В выборе ответа нажимай цифру рядом с вариантом. В письменных упражнениях введи ответ и нажми Enter. Если не можешь слушать, нажми «Без звука до конца». В следующий раз звук снова будет доступен.</p>
        <p>Отвечай по памяти. Ответы в практике влияют на дату повторения. В тесте уровня расписание повторений сохраняется.</p>
      </Block> : <><Block icon={ChartColumn} title="Мои тренировки">
        <p>После занятия открой <a href="#/coach">свои тренировки</a>. Повтори недавние ошибки, вспомни слова через 7, 30 и 90 дней или запиши устный ответ.</p>
        <p>Нет наушников? В задании на слух выбери «Без звука до конца занятия». Тебе предложат письменное задание без штрафа.</p>
        <p>Наведи курсор на слово или коснись его. Зелёное подчёркивание связывает части выражения. Открой его целиком или посмотри отдельное слово.</p>
      </Block>
      <Block icon={Repeat} title="Интервальные повторения">
        <Card padding="l" class="guide-prose">
          {REPETITION.map((p) => <p key={p}>{p}</p>)}
        </Card>
      </Block>

      <Block icon={Languages} title="Переводы и подсказки">
        <Card padding="l" class="guide-prose">
          {HINTS.map((p) => <p key={p}>{p}</p>)}
        </Card>
      </Block>

      <Block icon={Keyboard} title="Горячие клавиши" lead="Работают на компьютере, пока не открыто окно и ты не печатаешь в поле.">
        <Card padding="l">
          <dl class="guide-keys">
            {SHORTCUTS.map((g) => (
              <div key={g.group} class="guide-keys__group">
                <dt>{g.group}</dt>
                {g.items.map((it) => (
                  <dd key={it.text}>
                    <span class="guide-keys__keys">{it.keys.map((k) => <Kbd key={k}>{k}</Kbd>)}</span>
                    <span>{it.text}</span>
                  </dd>
                ))}
              </div>
            ))}
          </dl>
        </Card>
      </Block></>}
    </div>
  );
}
