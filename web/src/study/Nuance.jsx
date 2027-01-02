import { useState } from 'preact/hooks';
import { Button } from '../components/index.js';
const groups = [
  [['look','направить взгляд'],['see','увидеть'],['watch','наблюдать за процессом'],['glance','быстро взглянуть'],['stare','пристально смотреть'],['peek','подглядеть']],
  [['happy','радостный'],['pleased','довольный результатом'],['thrilled','в восторге'],['relieved','испытывающий облегчение']],
  [['cold','холодный'],['freezing','очень холодный'],['cool','прохладный'],['chilly','неприятно прохладный']],
  [['tired','уставший'],['exhausted','без сил'],['sleepy','хочется спать']],
  [['angry','сердитый'],['furious','в ярости'],['annoyed','раздражённый']],
  [['hungry','голодный'],['starving','очень голодный, разговорное преувеличение'],['peckish','слегка голодный, британский разговорный вариант']],
  [['hot','горячий'],['warm','тёплый'],['boiling','очень жаркий или кипящий']],
  [['interesting','интересный'],['fascinating','увлекательный'],['curious','любопытный, необычный']],
];
const drills = [
  ['Please don’t ___ at her like that. You’ve been looking at her for a full minute.', 'stare','Долгий неподвижный взгляд может смутить человека.'],
  ['I was ___ when the doctor said the scan showed nothing serious.', 'relieved','Здесь главное — тревога ушла после хорошей новости.'],
  ['The lake is ___ over. Ice is forming near the shore.', 'freezing','Freeze over — покрываться льдом. Здесь freezing обозначает процесс.'],
  ['I’m not physically tired, but I’m so ___ I can barely keep my eyes open.', 'sleepy','Закрываются глаза — хочется спать.'],
  ['I was slightly ___ by the delay, but nowhere near angry.', 'annoyed','Slightly говорит о слабом раздражении.'],
  ['I’m a bit ___, but one biscuit will be enough.', 'peckish','Одного печенья хватит, потому что голод слабый.'],
  ['The water is ___, with bubbles rising rapidly to the surface.', 'boiling','Здесь речь буквально о кипении.'],
  ['I’m ___ about how this clock works.', 'curious','Curious about — хочется узнать, как что-то устроено.'],
];
export default function Nuance({word}) {
  const [answer, choose] = useState('');
  const i = groups.findIndex(g=>g.some(([w])=>w===word.toLowerCase()));
  if (i<0) return null;
  const [question,key,why] = drills[i];
  return <details class="panel"><summary>Близкие слова · в чём разница?</summary>
    {groups[i].map(([w,meaning])=><p key={w}><strong lang="en">{w}</strong> — {meaning}</p>)}
    <p>Какое слово подходит точнее всего?</p><p lang="en">{question}</p>
    <div class="row">{groups[i].map(([w])=><Button variant="secondary" key={w} onClick={()=>choose(w)}>{w}</Button>)}</div>
    {answer && <p role="status">{answer===key ? 'Верно. ' : 'Лучше подходит '+key+'. '}{why}</p>}
  </details>;
}
