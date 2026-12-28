// «Письмо» (/writing): tasks by level and «Сказать иначе» (one idea in several words, with the register of each).
import { useRef, useState } from 'preact/hooks';
import { ArrowLeft } from 'lucide-preact';
import { AudioButton, Button, Card, Chip, Tabs, TabPanel } from '../../components/index.js';
import { LEVELS } from '../../lib/labels.js';
import { settings } from '../../lib/store.js';
import { logSlips, recordActivity } from '../../lib/study.js';
import { Write } from '../../study/kit/Write.jsx';
import { Quiz } from '../../study/kit/Quiz.jsx';
import { REGISTER, REPHRASE, WRITING } from './tasks.js';

const row = ([q, right, ...rest]) => ({ q, right, wrong: rest.slice(0, -1), why: rest.at(-1) });

function Rephrase() {
  const [open, set] = useState(null);
  const began = useRef(0);
  const item = REPHRASE.find((r) => r.base === open);
  if (item) return (
    <div class="kit">
      <Button variant="ghost" icon={ArrowLeft} onClick={() => set(null)}>Все группы</Button>
      <h2><span lang="en">{item.base}</span> · {item.ru}</h2>
      <ul class="kit-variants">{item.list.map(([en, reg, note]) => <li key={en}><AudioButton text={en} label={`Послушать ${en}`} /><strong lang="en">{en}</strong><Chip size="s">{REGISTER[reg]}</Chip><span class="muted">{note}</span></li>)}</ul>
      <p class="kit-note">Варианты близки, но не всегда заменяют друг друга: смотри на тон и на то, о чём речь.</p>
      <Quiz tasks={item.tasks.map(row)} label="Выбери вариант" doneLabel="Закончить" onAnswer={(t, ok, again) => { if (!ok && !again) logSlips(['collocation']); }}
        onDone={(ok, n) => { recordActivity(Date.now() - began.current, { goal: false, skill: 'vocab', amount: n }); set(null); }} />
    </div>
  );
  return (
    <>
      <p>Одну мысль можно передать по-разному. Рядом с каждым вариантом сказано, где он уместен: в разговоре, везде или в официальном тексте.</p>
      <div class="kit-grid">{REPHRASE.map((r) => <Card key={r.base} as="button" onClick={() => { began.current = Date.now(); set(r.base); }}><strong lang="en">{r.base}</strong><br /><span class="muted" lang="en">{r.list.map((x) => x[0]).join(', ')}</span></Card>)}</div>
    </>
  );
}

export default function Writing({ query = {} }) {
  const own = LEVELS.includes(settings.value.level) ? settings.value.level : 'A1';
  const [tab, go] = useState(query.tab === 'rephrase' ? 'rephrase' : 'tasks');
  const [level, setLevel] = useState(own), [open, set] = useState(null);
  const task = Object.values(WRITING).flat().find((t) => t.id === open);
  if (task) return (
    <div class="page kit"><Button variant="ghost" icon={ArrowLeft} onClick={() => set(null)}>Все задания</Button><h1>{task.title}</h1>
      <Write key={task.id} id={task.id} task={task.task} phrases={task.phrases} min={task.min} formal={task.formal} points={task.points} model={task.model} onDone={() => { set(null); window.scrollTo?.(0, 0); }} /></div>
  );
  return (
    <div class="page">
      <header class="page-head"><div class="page-head__text"><h1>Письмо</h1><p class="page-head__lead">Напиши текст по заданию. Сайт покажет частые ошибки по видам, повторы и стиль, а потом даст упражнение именно на них.</p></div></header>
      <Tabs id="writing" label="Письмо" value={tab} onChange={go} tabs={[{ id: 'tasks', label: 'Задания' }, { id: 'rephrase', label: 'Сказать иначе' }]} />
      <TabPanel tabsId="writing" id="tasks" active={tab === 'tasks'}>
        <div class="kit-words" role="group" aria-label="Уровень">{LEVELS.map((l) => <Chip key={l} selected={l === level} onClick={() => setLevel(l)}>{l}</Chip>)}</div>
        <div class="kit-grid">{WRITING[level].map((t) => <Card key={t.id} as="button" onClick={() => { set(t.id); window.scrollTo?.(0, 0); }}><strong>{t.title}</strong><br /><span class="muted">{t.task}</span></Card>)}</div>
        <p class="muted">Проверка работает на твоём устройстве по правилам для русскоговорящих: текст никуда не отправляется. Смысл и редкие случаи она не видит.</p>
      </TabPanel>
      <TabPanel tabsId="writing" id="rephrase" active={tab === 'rephrase'}><Rephrase /></TabPanel>
    </div>
  );
}
