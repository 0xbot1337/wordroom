// «Свободный диалог» (/dialogs): the learner answers in own words, mistakes are explained and practised at the end.
import { useRef, useState } from 'preact/hooks';
import { ArrowLeft } from 'lucide-preact';
import { Button, Card, LevelChip, Segmented } from '../../components/index.js';
import { LEVELS, countLabel } from '../../lib/labels.js';
import { settings } from '../../lib/store.js';
import { recordActivity } from '../../lib/study.js';
import { Talk } from '../../study/kit/Talk.jsx';
import { SCENES } from './scenes.js';

export default function Dialogs({ query = {} }) {
  const [open, set] = useState(SCENES.some((x) => x.id === query.id) ? query.id : null), [mode, change] = useState('words'), [run, again] = useState(0);
  const began = useRef(Date.now());
  const scene = SCENES.find((x) => x.id === open);
  const start = (id) => { began.current = Date.now(); set(id); again(run + 1); window.scrollTo?.(0, 0); };
  if (scene) return (
    <div class="page kit">
      <Button variant="ghost" icon={ArrowLeft} onClick={() => set(null)}>Все диалоги</Button>
      <h1>{scene.title}</h1>
      <Talk key={run} talk={scene} words={mode === 'words' ? scene.words : []} onDone={(r) => { recordActivity(Date.now() - began.current, { skill: 'speaking', amount: r.turns }); set(null); }} />
    </div>
  );
  const own = LEVELS.indexOf(settings.value.level || 'A1');
  const list = [...SCENES].sort((a, b) => Math.abs(LEVELS.indexOf(a.level) - own) - Math.abs(LEVELS.indexOf(b.level) - own));
  return (
    <div class="page">
      <header class="page-head"><div class="page-head__text"><h1>Свободный диалог</h1><p class="page-head__lead">Отвечай своими словами, письменно или вслух. Собеседник идёт по сценарию, а сайт после каждой реплики показывает частые ошибки и правила к ним.</p></div></header>
      <Segmented label="Режим" value={mode} onChange={change} options={[{ value: 'words', label: 'С нужными словами' }, { value: 'free', label: 'Свободно' }]} />
      <div class="kit-grid">{list.map((x) => <Card key={x.id} as="button" onClick={() => start(x.id)}><LevelChip level={x.level} /> <strong>{x.title}</strong><br /><span class="muted">{countLabel(x.turns.length, ['реплика', 'реплики', 'реплик'])}{mode === 'words' && <>, слова: <span lang="en">{x.words.join(', ')}</span></>}</span></Card>)}</div>
      <p class="muted">Готовые темы с вопросами и фразами остались в разделе <a href="#/speaking">«Разговор»</a>.</p>
    </div>
  );
}
