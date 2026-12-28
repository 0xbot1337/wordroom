// German «Темы», «Письмо» and «Похожие слова»: the pieces of study/kit with the texts of kit-data.js.
import { useState } from 'preact/hooks';
import { ArrowLeft, Check } from 'lucide-preact';
import { Button, Card, Chip, LevelChip } from '../../components/index.js';
import { LEVELS } from '../../lib/labels.js';
import { settings, updateSettings } from '../../lib/store.js';
import { KitLang } from '../../study/kit/lang.jsx';
import { Quiz } from '../../study/kit/Quiz.jsx';
import { Write } from '../../study/kit/Write.jsx';
import { Part } from '../themes/Theme.jsx';
import { PARTS } from '../themes/themes.js';
import { DE_GROUPS, DE_THEMES, DE_WRITING } from './kit-data.js';
import '../../study/kit/kit.css';
import '../themes/themes.css';

const keyOf = (theme, part) => `theme:${theme}:${part}`;
const pass = (key) => updateSettings((prev) => ({ deLessons: { ...prev.deLessons, [key]: true } }));
const near = (level) => (a, b) => { const own = LEVELS.indexOf(level); return Math.abs(LEVELS.indexOf(a.level) - own) - Math.abs(LEVELS.indexOf(b.level) - own); };

function Themes({ level }) {
  const [open, set] = useState(null), [part, go] = useState(null);
  const done = settings.value.deLessons ?? {};
  const theme = DE_THEMES.find((t) => t.id === open);
  if (theme && part) return <div class="kit"><Button variant="ghost" icon={ArrowLeft} onClick={() => go(null)}>{theme.title}</Button><Part key={part} theme={theme} part={part} finish={() => { pass(keyOf(theme.id, part)); go(null); window.scrollTo?.(0, 0); }} /></div>;
  if (theme) return (
    <div class="kit"><Button variant="ghost" icon={ArrowLeft} onClick={() => set(null)}>Все темы</Button><h2>{theme.title}</h2><p>{theme.lead}</p>
      <ol class="theme-steps kit-wide">{[...PARTS, { id: 'later', label: 'Те же слова в новой ситуации', skill: 'vocab', minutes: 2 }].map((p) => {
        const ready = done[keyOf(theme.id, p.id)];
        return <li key={p.id} class={ready ? 'is-done' : ''} style={{ '--skill': `var(--skill-${p.skill})` }}><span class="theme-steps__mark" aria-hidden="true">{ready && <Check />}</span><span class="theme-steps__text"><strong>{p.label}</strong><span class="muted">{ready ? 'Сделано' : `около ${p.minutes} мин`}</span></span><Button variant="secondary" onClick={() => go(p.id)}>{ready ? 'Повторить' : 'Начать'}</Button></li>;
      })}</ol></div>
  );
  return <><p>Одна ситуация на всё занятие: слова, грамматика, текст, диалог, разговор и письмо.</p><div class="kit-grid">{[...DE_THEMES].sort(near(level)).map((t) => <Card key={t.id} as="button" onClick={() => set(t.id)}><LevelChip level={t.level} /> <strong>{t.title}</strong><br /><span class="muted">{t.lead}</span><br /><Chip size="s">{PARTS.filter((p) => done[keyOf(t.id, p.id)]).length} из {PARTS.length}</Chip></Card>)}</div></>;
}

function Letters({ level }) {
  const [open, set] = useState(null);
  const t = DE_WRITING.find((x) => x.id === open);
  if (t) return <div class="kit"><Button variant="ghost" icon={ArrowLeft} onClick={() => set(null)}>Все задания</Button><h2>{t.title}</h2><Write key={t.id} id={t.id} task={t.task} phrases={t.phrases} min={t.min} model={t.model} onDone={() => { pass(`write:${t.id}`); set(null); }} /></div>;
  return <><p>Сайт знает частые ошибки: место глагола, haben и sein, род и падеж в самых обычных случаях. Текст проверяется на твоём устройстве.</p><div class="kit-grid">{[...DE_WRITING].sort(near(level)).map((x) => <Card key={x.id} as="button" onClick={() => set(x.id)}><LevelChip level={x.level} /> <strong>{x.title}</strong><br /><span class="muted">{x.task}</span></Card>)}</div></>;
}

function Near() {
  const [open, set] = useState(null);
  const x = DE_GROUPS.find((e) => e.id === open);
  if (x) return <div class="kit"><Button variant="ghost" icon={ArrowLeft} onClick={() => set(null)}>Все группы</Button><h2>{x.title}</h2><p>{x.rule}</p><ul class="kit-variants">{x.words.map(([de, ru, note, ex]) => <li key={de}><strong lang="de">{de}</strong><span>{ru}: {note}</span><q lang="de" class="muted">{ex}</q></li>)}</ul><Quiz tasks={x.tasks} label="Предложение" doneLabel="Закончить" onDone={() => { pass(`near:${x.id}`); set(null); }} /></div>;
  return <div class="kit-grid">{DE_GROUPS.map((e) => <Card key={e.id} as="button" onClick={() => set(e.id)}><strong>{e.title}</strong><br /><span class="muted">{e.rule}</span></Card>)}</div>;
}

export const KIT = ['themes', 'writing', 'near'];
export function Kit({ tab, level }) {
  return <KitLang.Provider value="de">{tab === 'themes' ? <Themes level={level} /> : tab === 'writing' ? <Letters level={level} /> : <Near />}</KitLang.Provider>;
}
