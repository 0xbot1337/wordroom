// Open English WordNet 2025 (JSON zip): lemmas, senses, synsets, lexfiles.
import yauzl from 'yauzl';

function readZip(path) {
  return new Promise((resolve, reject) => {
    const files = new Map();
    yauzl.open(path, { lazyEntries: true }, (err, zip) => {
      if (err) return reject(err);
      zip.readEntry();
      zip.on('entry', (entry) => {
        if (!/\.json$/.test(entry.fileName)) { zip.readEntry(); return; }
        zip.openReadStream(entry, (e2, rs) => {
          if (e2) return reject(e2);
          const chunks = [];
          rs.on('data', (c) => chunks.push(c));
          rs.on('end', () => { files.set(entry.fileName.split('/').pop(), Buffer.concat(chunks).toString('utf8')); zip.readEntry(); });
        });
      });
      zip.on('end', () => resolve(files));
      zip.on('error', reject);
    });
  });
}

const POS = { n: 'noun', v: 'verb', a: 'adj', s: 'adj', r: 'adv' };
export const senseKeyLemma = (k) => k.split('%')[0].replace(/_/g, ' ');

export async function loadOewn(path) {
  const files = await readZip(path);
  const synsets = new Map();
  const lemmas = new Map(); // lemma -> { noun: {senses:[...], pron:[...]}, ... }
  for (const [name, text] of files) {
    if (name.startsWith('entries-')) {
      const obj = JSON.parse(text);
      for (const [lemma, byPos] of Object.entries(obj)) {
        let rec = lemmas.get(lemma);
        if (!rec) { rec = {}; lemmas.set(lemma, rec); }
        for (const [p, ent] of Object.entries(byPos)) {
          const pos = POS[p.replace(/-\d+$/, '')] || 'noun';
          const tgt = rec[pos] || (rec[pos] = { senses: [], pron: [], forms: [] });
          for (const s of ent.sense || []) {
            tgt.senses.push({ synset: s.synset, ant: s.antonym || [], der: s.derivation || [], per: s.pertainym || [], also: s.also || [] });
          }
          for (const pr of ent.pronunciation || []) tgt.pron.push(pr);
          for (const f of ent.form || []) tgt.forms.push(f);
        }
      }
    } else if (/^(noun|verb|adj|adv)\./.test(name)) {
      const lexfile = name.replace(/\.json$/, '');
      const obj = JSON.parse(text);
      for (const [id, s] of Object.entries(obj)) {
        synsets.set(id, {
          def: s.definition?.[0] || '', ex: s.example || [], members: s.members || [],
          hyper: s.hypernym || [], sim: s.similar || [], lexfile,
          mero: [...(s.mero_part || []), ...(s.mero_member || []), ...(s.mero_substance || [])],
        });
      }
    }
  }
  // inverse relations: hyponyms and holonyms
  for (const [id, s] of synsets) {
    for (const h of s.hyper) { const t = synsets.get(h); if (t) (t.hypo || (t.hypo = [])).push(id); }
    for (const m of s.mero) { const t = synsets.get(m); if (t) (t.holo || (t.holo = [])).push(id); }
  }
  return { lemmas, synsets };
}

// Russian labels for WordNet lexicographer files (graph clusters). Verb and noun files of the same
// domain share one label so the map groups e.g. «Еда» for both "bread" and "eat".
export const LEXFILE_RU = {
  'noun.Tops': 'Общие понятия', 'noun.act': 'Действия и занятия', 'noun.animal': 'Животные', 'noun.artifact': 'Вещи и техника',
  'noun.attribute': 'Свойства и качества', 'noun.body': 'Тело и здоровье', 'noun.cognition': 'Мышление и знания',
  'noun.communication': 'Общение и язык', 'noun.event': 'События', 'noun.feeling': 'Чувства', 'noun.food': 'Еда и напитки',
  'noun.group': 'Группы и организации', 'noun.location': 'Места', 'noun.motive': 'Мотивы', 'noun.object': 'Природа',
  'noun.person': 'Люди', 'noun.phenomenon': 'Явления', 'noun.plant': 'Растения', 'noun.possession': 'Деньги и собственность',
  'noun.process': 'Процессы', 'noun.quantity': 'Количество и меры', 'noun.relation': 'Отношения', 'noun.shape': 'Формы',
  'noun.state': 'Состояния', 'noun.substance': 'Вещества и материалы', 'noun.time': 'Время',
  'verb.body': 'Тело и здоровье', 'verb.change': 'Изменения', 'verb.cognition': 'Мышление и знания', 'verb.communication': 'Общение и язык',
  'verb.competition': 'Спорт и борьба', 'verb.consumption': 'Еда и напитки', 'verb.contact': 'Касание и работа руками',
  'verb.creation': 'Создание', 'verb.emotion': 'Чувства', 'verb.motion': 'Движение', 'verb.perception': 'Восприятие',
  'verb.possession': 'Деньги и собственность', 'verb.social': 'Общество', 'verb.stative': 'Состояния', 'verb.weather': 'Природа',
  'adj.all': 'Признаки', 'adj.pert': 'Признаки', 'adj.ppl': 'Признаки', 'adv.all': 'Обстоятельства',
};
