// Authored story frames. Choose a coherent scene and fill only interchangeable noun slots.
import { material } from '../../lib/content.js';
import { shuffle } from '../../study/text.js';
import { moreScenes } from './scenes.js';
import { LEVELS as levels } from '../../lib/labels.js';
export { levels };
export const scenes = [
  ['The missing page','study','essay story paper article',
    'I print my @ at school. The last page is missing. My teacher lets me use her computer. I send her the whole file before class.',
    'She suggests that I check the page numbers next time. I also save a copy on my phone in case the printer fails again.',
    'What matters to her, she explains, is whether I can substantiate my claims rather than how polished the document looks.',
    ['What is missing?', 'The last page','A computer','The title'],['Why keep a copy on the phone?', 'As a backup','To sell it','To show a friend']],
  ['An early start','work','driver doctor nurse teacher',
    'My father is a @. He starts work at seven. Today his car is at the garage. He leaves home early and takes a bus.',
    'To his surprise, the journey is quicker than usual because the bus has a separate lane. He decides to buy a monthly pass.',
    'The prospect of avoiding the daily scramble for a parking space appeals to him as much as the financial savings.',
    ['How does he travel today?', 'By bus','By car','By train'],['Why is the trip faster?', 'There is a bus lane','He drives faster','He lives closer now']],
  ['A new address','life','chair desk table sofa',
    'We move into a small flat. Our @ is too big for the living room. A neighbour wants it. He gives us two lamps in return.',
    'We use one lamp in the hall and the other beside the bed. The neighbour invites us over for tea to thank us.',
    'In a building where tenants barely acknowledge one another, the exchange has unexpectedly broken the ice.',
    ['What do we get?', 'Two lamps','A bigger flat','Money'],['Why does the neighbour invite us?', 'To say thank you','To ask for rent','To borrow a lamp']],
  ['The island','travel','map guidebook camera towel',
    'We arrive on the island at ten. I buy a @ in a little shop. We visit the lighthouse and have lunch. The last boat leaves at four.',
    'The wind picks up after lunch and the captain brings the departure forward by an hour. We hurry back to the harbour.',
    'Despite the inconvenience, I admire the captain’s reluctance to jeopardise anyone’s safety for the sake of punctuality.',
    ['What do we visit?', 'A lighthouse','A cinema','A station'],['When does the boat now leave?', 'At three','At five','At four']],
  ['The second attempt','study','test exam quiz interview',
    'Dan has a @ tomorrow. He reads his notes three times. Then he closes his book and asks his sister to ask him questions.',
    'Several answers escape him. Rather than starting from the beginning, he focuses on the parts that he struggled to recall.',
    'The uncomfortable gap between familiarity and independent recall prompts him to reconsider his entire approach to revision.',
    ['Who asks Dan questions?', 'His sister','His teacher','His father'],['What does he study again?', 'The difficult parts','Every page','Only the first chapter']],
  ['A busy morning','work','shop office bank hotel',
    'I work in a @ near the river. We open at nine. Today there is a long line outside. My colleague comes early to help me.',
    'We split the queue in two, directing visitors with appointments to a separate desk. The waiting time falls by half.',
    'The manager, initially sceptical about the arrangement, eventually agrees to make it permanent.',
    ['Who helps me?', 'A colleague','A visitor','A neighbour'],['Who goes to the separate desk?', 'Visitors with appointments','All visitors','Only staff']],
  ['The garden','life','tree flower plant bush',
    'We buy a small @ for our garden. We put it near the fence. It gets little sun there. We move it next to the gate.',
    'Within weeks, new leaves appear. Our neighbour explains that the brick wall beside the gate also helps it stay warm at night.',
    'Only then do we appreciate the extent to which a seemingly insignificant change can affect growth.',
    ['Where do we move it?', 'Near the gate','Inside the house','Under a tree'],['What keeps it warm?', 'A brick wall','A glass roof','A lamp']],
  ['A different route','travel','bridge tunnel road path',
    'The @ to the old town is closed. We ask a woman for help. She shows us a different way. We walk past a bakery and turn left.',
    'The detour takes us through a square where a string quartet is performing. We stay until the musicians finish.',
    'Had we followed our original itinerary, we would have missed what turned out to be the highlight of the trip.',
    ['Which way do we turn?', 'Left','Right','Back'],['Why do we stop?', 'To listen to music','To buy bread','To wait for a bus']],
  ['The last train','travel','bag ticket phone wallet',
    'Mia is at the station. Her train leaves at six. She cannot find her @. A boy runs up to her. “You left this on the bus!” Now she can catch the train.',
    'Although the gates are about to close, Mia takes a moment to ask the boy his name. His reply makes her laugh. He is her new neighbour.',
    'Only later does she realise how narrowly she avoided cancelling a journey she had spent months arranging.',
    ['Where did Mia leave her @?', 'On the bus','On the train','At home'],['Why is Mia surprised?', 'She lives near the boy','She missed her train','The gates are shut']],
  ['Lunch for two','life','bread rice soup pasta',
    'Leo has some @ for lunch. His friend Ben has no food today. Leo gets two plates. They sit under a tree and eat together.',
    'The following day, Ben brings enough fruit for both of them. They decide to take turns preparing lunch.',
    'What started as a spontaneous act of kindness gradually becomes a tradition that neither is willing to abandon.',
    ['Who brings the food on the first day?', 'Leo','Ben','Both friends'],['What do the friends agree to do?', 'Share the cooking','Buy lunch every day','Meet once a month']],
  ['A change of plan','work','report project design plan',
    'Eva finishes her @ on Monday. She wants to show it to her team on Tuesday. Her manager is ill, so the meeting moves to Friday.',
    'Instead of waiting, Eva asks a colleague to review her work. Together they spot a mistake in the figures and correct it before the meeting.',
    'Had the presentation gone ahead as scheduled, the error might have undermined the credibility of her proposal.',
    ['When is the new meeting?', 'Friday','Monday','Tuesday'],['How does the delay help Eva?', 'She fixes an error','She takes a holiday','She changes teams']],
  ['A quiet corner','study','book notebook dictionary magazine',
    'Sam takes his @ to the library. It is noisy near the door. He goes upstairs and finds a quiet table by a window. He studies there for an hour.',
    'When the librarian asks for suggestions, Sam proposes putting a sign downstairs so visitors can find the study area.',
    'The librarian welcomes the idea, provided the wording encourages consideration without discouraging conversation elsewhere.',
    ['Where does Sam study?', 'Upstairs','Outside','By the door'],['Why does Sam suggest a sign?', 'To guide other readers','To close the library','To sell books']],
  ['A rainy afternoon','travel','coat umbrella jacket scarf',
    'It starts to rain in the park. Anna has no @. She goes into a café and orders tea. When the rain stops, she walks back to her hotel.',
    'As she leaves, the waiter points out a shortcut through the market. She arrives just in time for her tour.',
    'Were it not for his timely advice, she would have forfeited the entire booking, which was strictly non-refundable.',
    ['What does Anna order?', 'Tea','Coffee','Water'],['Why does she go through the market?', 'To save time','To buy fruit','To meet the waiter']],
  ['The repair','work','computer printer camera tablet',
    'A customer brings a broken @ to the shop. Max checks it. He needs a new part. He calls the customer and asks her to come back on Thursday.',
    'The supplier offers a cheaper alternative, but Max turns it down because it comes without a guarantee.',
    'In his experience the apparent saving rarely outweighs the expense of dealing with a subsequent fault.',
    ['Why must the customer wait?', 'Max needs a part','The shop is closed','Max lost her number'],['Why does Max refuse the cheaper part?', 'It has no guarantee','It is too large','It arrives late']],
  ['The new club','study','music art history science',
    'Kim wants to start a @ club at school. She puts a poster on the wall. Only two students come on the first day. They invite their friends. Now the club has ten members.',
    'The classroom soon becomes too small, so the group persuades the head teacher to let them use the hall.',
    'What initially seemed like a lack of enthusiasm turns out to have been a consequence of inadequate publicity.',
    ['How many students come on the first day?', 'Two','Ten','Five'],['Why does the club need the hall?', 'It has grown','It needs a piano','The classroom is cold']],
  ['A surprise visit','life','sister brother cousin friend',
    'My @ visits me on Sunday. We want to see a film, but there are no tickets. We go to the beach instead. We take photos and watch the sun go down.',
    'On the way back, we agree that we would rather spend our weekends outdoors than sit in a dark cinema.',
    'In retrospect, the disappointment of missing the screening seems trivial compared with the pleasure of an unplanned evening together.',
    ['Where do they spend the evening?', 'At the beach','At the cinema','At home'],['What would they prefer next weekend?', 'An outdoor activity','A film','A shopping trip']],
  ...moreScenes,
];
export function editableScene([title,, ,base,mid,high,q1,q2]) {
  return {title,paragraphs:[base,mid,high],questions:[{options:q1},{options:q2}]};
}

export function story({index,items,level,goal,turn=0,picked,seen=[],recent=[],scores=[]}) {
  const rank = Math.max(0,levels.indexOf(level));
  const recentScores=scores.slice(-3);
  const shift=recentScores.length===3 && recentScores.every(n=>n===2) ? 1 :
    recentScores.length>=2 && recentScores.slice(-2).every(n=>n<2) ? -1 : 0;
  const band=Math.min(5,Math.max(0,rank+shift));
  const known = word=>{
    const row=index?.byLemma.get(word.toLowerCase());
    const key=row && 'words:'+row[index.col.id];
    const status=items.get(key)?.status;
    return recent.includes(key)?5:status==='known'?3:status==='review'?2:status==='learning'?1:0;
  };
  const rotate=(arr,n)=>arr.slice(n%arr.length).concat(arr.slice(0,n%arr.length));
  const choices=(picked && scenes.some(s=>s[0]===picked) ? scenes.filter(s=>s[0]===picked) : scenes).map(scene=>{
    const [,theme,slot]=scene;
    const {title,paragraphs:[base,mid,high],questions:[{options:q1},{options:q2}]}=material('story:'+scene[0],editableScene(scene));
    const word=rotate(slot.split(' '),turn).sort((a,b)=>known(b)-known(a))[0];
    const fill=s=>s.replaceAll('@',word).replace(/\ba (article|art|essay|exam|interview|office)\b/g,'an $1');
    const text=fill([base,band>=2?mid:'',band>=4?high:''].filter(Boolean).join(' '));
    const tokens=[...new Set(text.toLowerCase().match(/[a-z]+/g))];
    const familiar=tokens.filter(t=>known(t)>0);
    const targets=tokens.filter(t=>!known(t) && index?.byLemma.has(t)).map(t=>{
      const row=index.byLemma.get(t);
      return {word:t,id:row[index.col.id],rank:levels.indexOf(row[index.col.level])};
    }).filter(t=>t.rank<=band+1 && t.word.length>3).sort((a,b)=>Math.abs(a.rank-band)-Math.abs(b.rank-band));
    const questions=[q1,band>=2?q2:['Which detail is in the story?',word,...slot.split(' ').filter(x=>x!==word).slice(0,2)]]
      .map(([q,answer,...others])=>({q:fill(q),answer,options:[answer,...others].slice(0,band===0?2:3)}));
    return {title,text,questions,band:levels[band],familiar,targets:targets.slice(0,band%2+1),
      score:familiar.reduce((n,t)=>n+known(t),0)+(theme===goal?4:0)};
  });
  // Cover a full set before repeating. Keep the order stable while the learner answers.
  const ordered=rotate(choices,turn).sort((a,b)=>b.score-a.score);
  const recentTitles=new Set(seen.slice(1-scenes.length));
  const doc=ordered.find(s=>!recentTitles.has(s.title)) || ordered[turn%ordered.length];
  return {...doc,questions:doc.questions.map(q=>({...q,options:shuffle(q.options)}))};
}
