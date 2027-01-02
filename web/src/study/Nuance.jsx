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
  [['say','произнести слова'],['tell','сообщить кому-то'],['speak','говорить на языке'],['talk','беседовать']],
  [['borrow','взять взаймы'],['lend','дать взаймы'],['owe','быть должным']],
  [['trip','поездка'],['journey','путь из одного места в другое'],['travel','путешествия в целом']],
  [['job','конкретная работа или должность'],['work','труд или деятельность'],['career','профессиональный путь']],
  [['remember','помнить'],['remind','напоминать кому-то'],['recall','припоминать']],
  [['raise','поднимать что-то'],['rise','подниматься'],['arise','возникать']],
  [['quiet','тихий'],['quite','довольно или вполне'],['still','неподвижный или всё ещё']],
  [['avoid','избегать'],['prevent','предотвращать'],['protect','защищать']],
  [['miss','пропустить или скучать'],['lose','потерять'],['waste','потратить впустую']],
  [['sensible','разумный'],['sensitive','чувствительный'],['emotional','эмоциональный']],
  [['especially','особенно'],['specially','специально для цели'],['only','только']],
  [['alone','без других людей'],['lonely','испытывающий одиночество'],['single','один или не состоящий в браке']],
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
  ['Please ___ me the truth.', 'tell','Tell somebody the truth — сказать кому-то правду. С say нужен предлог to перед адресатом.'],
  ['May I ___ your umbrella until tomorrow?', 'borrow','Говорящий берёт вещь у собеседника и обещает вернуть.'],
  ['She writes about business ___ in general, not a particular visit.', 'travel','Здесь нужна неисчисляемая категория поездок в целом.'],
  ['I have two part-time positions, but I’m looking for a full-time ___.', 'job','Одна конкретная должность — a job. Work в таком значении неисчисляемое.'],
  ['Could you ___ me to call the dentist?', 'remind','Remind someone to do something — напомнить о действии.'],
  ['Please ___ your hand if you have a question.', 'raise','Прямое дополнение your hand требует переходного raise.'],
  ['The puzzle was ___ difficult, but I solved it.', 'quite','Наречие quite уточняет степень сложности.'],
  ['A locked gate can ___ visitors from entering.', 'prevent','Prevent someone from doing something — помешать действию.'],
  ['Hurry up or we’ll ___ the bus!', 'miss','Miss the bus — не успеть на автобус.'],
  ['My eyes are very ___ to bright light.', 'sensitive','Sensitive to описывает реакцию на раздражитель.'],
  ['I enjoy all outdoor activities, ___ cycling.', 'especially','Одно занятие выделяется среди всех остальных.'],
  ['He felt ___ even in a room full of friends.', 'lonely','Здесь важнее чувство нехватки общения. Можно быть среди людей и чувствовать одиночество.'],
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
