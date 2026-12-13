// Stronger adjectives depend on context and are not interchangeable everywhere.
import { Translation } from '../components/index.js';
const pairs = `happy|thrilled|в восторге от события|I was thrilled to get the job.
happy|delighted|очень рад приятной новости|We were delighted to hear from you.
tired|exhausted|без сил|After the hike, I was exhausted.
hungry|starving|умираю от голода, разговорное|When is dinner? I'm starving.
cold|freezing|ужасно холодно|It's freezing in here!
hot|boiling|невыносимо жарко|It was boiling on the bus.
angry|furious|в ярости|She was furious about the delay.
sad|devastated|раздавлен горем|He was devastated by the loss.
scared|terrified|в ужасе|I'm terrified of heights.
afraid|terrified|в ужасе|She was terrified of flying.
big|enormous|огромный по размеру|The hall was enormous.
small|tiny|крошечный|A tiny frog sat on the leaf.
good|excellent|превосходный по качеству|The service was excellent.
bad|awful|ужасный|The coffee tasted awful.
beautiful|gorgeous|великолепный на вид|The garden looks gorgeous in May.
pretty|stunning|поразительно красивый|What a stunning view!
funny|hilarious|уморительный|Her story was hilarious.
interesting|fascinating|захватывающий, увлекательный|I found the book fascinating.
boring|tedious|утомительно скучный|Checking each line was tedious.
important|crucial|решающий для результата|Timing is crucial here.
surprised|astonished|изумлённый|I was astonished by her speed.
dirty|filthy|очень грязный|My boots were filthy.
clean|spotless|без единого пятна|The kitchen was spotless.
wet|soaked|промокший насквозь|We got soaked on the way home.
dry|parched|пересохший от жары|The fields were parched.
old|ancient|древний, о предметах и местах|They explored the ancient city.
rich|wealthy|состоятельный|A wealthy family owned the house.
poor|destitute|без средств к существованию|The flood left them destitute.
loud|deafening|оглушительный|The applause was deafening.
quiet|silent|совсем без звука|The room fell silent.
bright|dazzling|ослепительно яркий|We stepped into dazzling sunshine.
dark|pitch-black|кромешно тёмный|The tunnel was pitch-black.
tasty|delicious|восхитительно вкусный|The soup was delicious.
painful|excruciating|мучительный|The pain was excruciating.
worried|anxious|охваченный тревогой|I was anxious about the results.
confused|bewildered|в полном замешательстве|The new rules left me bewildered.
shocked|stunned|ошеломлённый|We were stunned by the news.
careful|meticulous|скрупулёзный в деталях|She kept meticulous records.
busy|hectic|напряжённый, о распорядке дня|It was a hectic morning.
fast|rapid|стремительный, об изменениях|The city saw rapid growth.
smart|brilliant|блестящий по способностям|He is a brilliant engineer.
bad|terrible|крайне неприятный|The weather was terrible.`.split('\n').map(s=>s.split('|'));
export function Intensity({word='',browse=false,compact=false}) {
  const q=word.toLowerCase().trim();
  const matches=pairs.filter(([a,b])=>!q || q===a || q===b || q==='very '+a);
  if (!matches.length || (!q&&!browse)) return null;
  if (compact) return <div class="intense-map">{matches.map(([a,b])=>
    <a key={a+b} lang="en" href={'#/library?q='+encodeURIComponent(q===b?a:b)}>very {a} → {b} ↗</a>)}</div>;
  const content=<section class="strong-words"><strong>Как сказать сильнее</strong>
    <p>Выбирай по контексту. У сильного слова может быть свой оттенок смысла.</p>
    {matches.map(([a,b,hint,sentence])=><div key={a+b}>
      <b lang="en">very <a href={'#/library?q='+encodeURIComponent(a)}>{a}</a> → <a href={'#/library?q='+encodeURIComponent(b)}>{b}</a></b>
      <Translation text={hint}/><p lang="en" data-gloss="">{sentence}</p>
    </div>)}
  </section>;
  return q ? content : <details><summary>Вместо very · {pairs.length} примера</summary>{content}</details>;
}
