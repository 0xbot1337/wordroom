// «Режим 18+»: strong language with its strength and softer words. Opened by the learner's own confirmation of age.
import { useState } from 'preact/hooks';
import { AudioButton, Button, Card, ConfirmDialog, GlossText, Toggle, Translation } from '../../components/index.js';
import { useDocumentTitle } from '../../lib/hooks.js';
import { settings, updateSettings } from '../../lib/store.js';
import { dayKey } from '../../lib/date.js';
import { href } from '../../lib/router.js';
import { GROUPS, STRENGTH } from './words.js';
import '../history/history.css';

/** The switch with its question; the settings and the closed page show the same one. */
export function AdultSwitch() {
  const [asking, ask] = useState(false);
  const on = Boolean(settings.value.adult);
  return (
    <>
      <Toggle checked={on} onChange={(v) => (v ? ask(true) : updateSettings({ adult: null }))} label="Режим 18+"
        hint="Откроет раздел о ругательствах и взрослой лексике: что значит, насколько грубо и чем заменить. В занятия эти слова не попадают." />
      {on && <p><a href={href('/adult')}>Открыть раздел 18+</a></p>}
      <ConfirmDialog open={asking} onClose={() => ask(false)} onConfirm={() => { updateSettings({ adult: dayKey() }); ask(false); }}
        title="Тебе уже есть 18 лет?" confirmLabel="Да, мне есть 18" cancelLabel="Нет"
        text="В разделе есть мат и слова о сексе, алкоголе и наркотиках. Если тебе меньше 18, оставь режим выключенным." />
    </>
  );
}

export default function Adult() {
  useDocumentTitle('Раздел 18+');
  if (!settings.value.adult) return <div class="page stack"><h1>Раздел 18+</h1><Card><AdultSwitch /></Card></div>;
  return (
    <div class="page stack hist">
      <header><h1>Раздел 18+</h1>
        <p class="muted">Эти слова звучат в фильмах, песнях и на улице, поэтому их полезно понимать. Говорить их самому рискованно: на чужом языке трудно почувствовать, где они уместны.</p></header>
      <Card><p>Здесь нет слов, которые унижают людей за расу, национальность, веру, здоровье или ориентацию. Если услышишь такое слово, не повторяй его: безобидного употребления у него нет.</p></Card>
      {GROUPS.map((g) => (
        <section key={g.id} class="section" aria-labelledby={`adult-${g.id}`}>
          <h2 id={`adult-${g.id}`} class="section__title">{g.title}</h2>
          <p class="muted">{g.text}</p>
          <div class="hist-grid">
            {g.words.map(([en, level, ru, note, soft, ex, exRu]) => (
              <Card key={en}>
                <p class="hist-word"><strong lang="en">{en}</strong> <AudioButton text={en} size="s" /> <span class="chip">{STRENGTH[level]}</span></p>
                <p>{ru}</p>
                <p class="muted">{note}</p>
                {soft && <p>Мягче: <span lang="en">{soft}</span></p>}
                <GlossText as="p" class="example" text={ex} lang="en" />
                <Translation block text={exRu} />
              </Card>
            ))}
          </div>
        </section>
      ))}
      <div class="row"><Button variant="secondary" onClick={() => updateSettings({ adult: null })}>Выключить режим 18+</Button></div>
    </div>
  );
}
