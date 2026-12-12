import { FINE_LEVELS, groupOf } from './fine.js';

// Only unlisted estimates. The generic multiword floor and sparse exact-phrase
// counts overstate the difficulty of routine exchanges and concrete compounds.
// Use exact headwords: e.g. "piece of cake" may be idiomatic, so no general
// rule based on component levels. Keep the original score within a correct group.
const ceilings = {
  A1: [
    'thank you|how are you|excuse me|happy birthday|me too|how much|how many',
    'go home|sit down|go to bed|this morning|this evening',
    'family name|full name|telephone number|email address',
  ],
  'A1+': [
    'would like|good luck|no problem|of course|over there|right now|what about',
    'a lot|a little|a few|at night|last night|this year|all day|on foot|this way',
    'best friend|little brother|big brother|birthday party|birthday cake|free time',
    'train station|bus driver|hotel room|city centre|city center|town centre',
    'orange juice|cup of coffee|hot chocolate|chocolate cake',
    'black cat|red hair|light blue|dark blue|school bus|water bottle',
  ],
  A2: [
    'first time|last time|next time|every time|too much|how long|be late|be careful',
    'why not|good job|not bad|have fun|for example|get dressed|say goodbye',
    'a little bit|in front of|get ready|look like|for free|good news|bad news',
    'on time|day off|tomorrow night|at the moment|take a picture|hurry up',
    'school year|foreign language|capital city|middle name|date of birth|home country',
    'language school|pencil case|exercise book|library card|family tree|school trip',
    'football match|football player|tennis player|tennis court|soccer ball|bike ride',
    'railway station|taxi driver|shopping centre|shopping center|shopping mall',
    'ticket office|return ticket|gift shop|shopping list|plastic bag|birthday card',
    'hot water|drinking water|black coffee|black tea|green tea|apple juice|lemon juice',
    'fruit salad|ham sandwich|apple pie|hot dog|fish and chips|chicken soup',
    'vegetable soup|fried rice|fried chicken|boiled egg|white bread|loaf of bread',
    'kitchen table|dining table|front door|coffee table|car key',
    'blue jeans|winter coat|pair of trousers|pair of glasses|teddy bear',
  ],
  'A2+': [
    'metro|restroom|headphones|selfie|milkshake|pizzeria|ice cream cone',
    'as well|at first|not yet|a bit|ask for|close to|make friends|anything else',
    'get married|be born|spend time|all the time|take a break|get well soon',
    'fall asleep|the next day|in the future|as usual|if possible|first of all',
    'wrong number|only child|waiting room|meeting room|business trip|police car',
    'parking lot|gas station|parking space|cash machine|shopping cart',
    'changing room|fitting room|seat belt|front desk|youth hostel|boarding pass',
    'window seat|public holiday|summer break|national park|tourist attraction',
    'international airport|school life|main street|old town|day trip',
    'driving license|application form|job interview|public library',
    'weather report|radio station|movie star|love song|short story|school uniform',
    'computer game|video camera|photo album|rock band|concert hall',
    'mountain bike|tennis racket|electric guitar|swimming trunks|musical instrument',
    'dinner party|wedding day|wedding dress|guest room|hair dryer',
    'sore throat|back pain|family doctor|toilet paper|coffee machine|vacuum cleaner',
    'bottled water|iced tea|grape juice|chocolate milk|tomato sauce|potato salad',
  ],
  B1: [
    'rucksack|teapot|teacup|doughnut|cheesecake|sneaker|snowman|schoolboy',
    'job offer|work experience|customer service|social life|private life|time zone',
    'physical education|computer science|theme park|information desk|emergency exit',
    'public school|flight attendant|driving school|sick leave|head office|zip code',
    'computer program|web browser|music video|shopping trolley|coffee break',
    'rock climbing|beach volleyball|scuba diving|body language|word order',
    'blood test|food poisoning|first aid|first aid kit',
  ],
  'B1+': [
    'pastry|forgetful|oversleep|keyword|hashtag',
    'cost of living|quality of life|higher education|social worker',
    'air pollution|solar energy',
    'side effect|insurance company|job description|project manager|language barrier',
  ],
  B2: [
    'greenhouse effect|greenhouse gas|fossil fuel|solar panel',
    'nuclear energy|endangered species|environmental protection',
    'interest rate|income tax|standard of living|life expectancy',
  ],
};

// Very frequent strings can represent a much narrower sense on the card.
// Check the POS as well, especially for participles and homographs.
const floors = {
  B1: {
    adj: 'mid|published|suspended|obsessed',
    noun: 'developer|democrat|troops|galaxy|throne|knight|fist|dialect|variant',
    verb: 'disgust',
  },
  'B1+': {
    adj: 'infinite|entitled',
    noun: 'lieutenant|colonel|escort|mare|sting',
  },
  B2: {
    adj: 'derived',
    noun: 'vector|velocity|manuscript|jack|census|defendant|inventory|enzyme|reactor|homicide',
    verb: 'trump',
  },
  'B2+': {
    adj: 'molecular|monetary|arbitrary|empirical',
    noun: 'derivative|chromosome|neuron|theorem|syntax|trajectory',
  },
};

const targets = new Map();
function register(fine, words, direction, pos) {
  // Place reviewed estimates at the midpoint of the selected fine band.
  const d = FINE_LEVELS.indexOf(fine) + 0.5;
  if (d < 0) throw new Error('Unknown fine level: ' + fine);
  for (const en of words.split('|')) {
    if (targets.has(en)) throw new Error('Duplicate level review: ' + en);
    targets.set(en, { fine, d, level: groupOf(d), direction, pos });
  }
}
for (const [fine, lines] of Object.entries(ceilings)) {
  for (const line of lines) register(fine, line, 'ceiling');
}
for (const [fine, byPos] of Object.entries(floors)) {
  for (const [pos, words] of Object.entries(byPos)) register(fine, words, 'floor', pos);
}

// Run after collocation selection, before layoutLevels. F contains cached
// list signals from full.js (Oxford-only entries also have lsrc === 'freq').
export function reviewLevels(entries) {
  let changed = 0;
  for (const e of entries) {
    const t = targets.get(e.en);
    if (!t || e.level === t.level || e.lsrc !== 'freq' || e.legacy) continue;
    const F = e.F;
    if (F?.legacy || F?.cefrj || F?.octanove || F?.oxford) continue;
    if (t.pos && e.pos !== t.pos) continue;
    if (t.direction === 'floor' ? e.d >= t.d : e.d <= t.d) continue;
    e.level = t.level;
    e.fine = t.fine;
    e.d = t.d;
    changed++;
  }
  return changed;
}
