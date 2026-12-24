import {readFile} from 'node:fs/promises';
import { errors,ApiError } from '../errors.js';

const conflict=()=>new ApiError(409,'conflict','Заявка уже обработана или слово появилось в словаре.');
const types=new Set('noun verb adj adv pron prep conj det num interj phrase phrasal modal particle'.split(' '));
function clean(value,max) {
  if(typeof value!=='string'||value.length>max||/[<>\u0000-\u001f\u202a-\u202e\u2066-\u2069]/u.test(value))throw errors.invalid('Проверь поля заявки.');
  return value.trim().replace(/\s+/g,' ');
}
const normalize=en=>en.replace(/[’‘]/g,"'").toLowerCase();
// Collocations and phrasal verbs live outside the SQL word table.
let phraseIndex;
async function readPhrases(){
  const root=new URL('../../../web/public/data/',import.meta.url);
  const read=async f=>JSON.parse(await readFile(new URL(f,root),'utf8'));
  const {files}=await read('manifest.json');
  const [verbs,collocations]=await Promise.all([read(files.phrasal),read(files.colloc)]);
  return new Set([...verbs.entries.map(v=>v.en),...collocations.rows.map(r=>r[1])].map(normalize));
}
async function exists(db,key) {
  if(key.includes(' ')){
    phraseIndex??=readPhrases().catch(err=>{phraseIndex=null;throw err});
    if((await phraseIndex).has(key))return true;
  }
  const {rowCount}=await db.query("SELECT 1 FROM words WHERE lower(translate(trim(en),'’‘',repeat(chr(39),2)))=$1 LIMIT 1",[key]);
  return rowCount>0;
}

/** Words waiting for a decision that are still missing from the dictionary, most frequent first. */
export async function pendingWords(db,limit=5000) {
  const {rows}=await db.query(`SELECT s.spelling,(count(r.requester)+s.anonymous_count)::int AS votes
    FROM word_suggestions s LEFT JOIN word_requests r ON s.id=r.suggestion
    WHERE s.state='pending' AND NOT EXISTS (SELECT 1 FROM words w WHERE lower(translate(trim(w.en),'’‘',repeat(chr(39),2)))=s.normalized)
    GROUP BY s.id ORDER BY votes DESC,s.spelling LIMIT $1`,[Math.min(20000,Math.max(1,limit))]);
  return rows;
}

export function suggestionRoutes(app,{auth,gate}) {
  const db=app.pg;
  // No session lookup or requester row. Repeated reports count submissions, not people.
  app.post('/api/word-suggestions/anonymous',{bodyLimit:4096,config:{rateLimit:{max:12,timeWindow:'1 minute'}}},async req=>{
    const words=req.body?.words;
    if(!Array.isArray(words)||!words.length||words.length>30||Object.keys(req.body).length!==1)
      throw errors.invalid('Выбери от 1 до 30 слов.');
    const keys=[...new Set(words.map(value=>{
      const key=normalize(clean(value,100));
      if(!/^[a-z]+(?:[' -][a-z]+)*$/.test(key)||key.split(' ').length>10)
        throw errors.invalid('Проверь написание. Допустимы английские слова, пробелы, дефис и апостроф.');
      return key;
    }))].sort();
    phraseIndex??=readPhrases().catch(err=>{phraseIndex=null;throw err});
    const phrases=await phraseIndex;
    const candidates=keys.filter(k=>!phrases.has(k));
    if(!candidates.length)return {accepted:0};
    const result=await db.query(`
      INSERT INTO word_suggestions(spelling,normalized,anonymous_count)
      SELECT k,k,1 FROM unnest($1::text[]) AS x(k)
      WHERE NOT EXISTS (SELECT 1 FROM words WHERE lower(translate(trim(en),'’‘',repeat(chr(39),2)))=k)
      ORDER BY k
      ON CONFLICT(normalized) DO UPDATE SET anonymous_count=word_suggestions.anonymous_count+1
      WHERE word_suggestions.state IN ('pending','review')
      RETURNING id`,[candidates]);
    return {accepted:result.rowCount};
  });
  app.post('/api/word-suggestions',{preParsing:auth,bodyLimit:1024,config:{rateLimit:{max:25,timeWindow:'1 minute'}}},async req=>{
    const en=clean(req.body?.en,100);
    if(!/^[a-zA-Z][a-zA-Z ’‘'-]*$/.test(en)||en.split(' ').length>10)throw errors.invalid('Напиши английское слово или короткое выражение.');
    const key=normalize(en);
    if(await exists(db,key))return {exists:true};
    await db.query(`WITH entry AS (
      INSERT INTO word_suggestions(spelling,normalized) VALUES($1,$2)
      ON CONFLICT(normalized) DO UPDATE SET normalized=excluded.normalized
      RETURNING id,state
    ) INSERT INTO word_requests(suggestion,requester) SELECT id,$3 FROM entry WHERE state IN ('pending','review')
      ON CONFLICT DO NOTHING`,[en,key,req.user.id]);
    return {ok:true};
  });
  app.get('/api/admin/word-suggestions/list',gate,async()=>pendingWords(db));
  app.get('/api/admin/word-suggestions',gate,async req=>{
    const state=['pending','review','published','rejected','duplicate'].includes(req.query.state)?req.query.state:'pending';
    const offset=Math.min(1000000,Math.max(0,parseInt(req.query.offset,10)||0));
    return (await db.query(`SELECT s.id,s.spelling,s.state,s.proposal,s.word_id,s.anonymous_count::int AS anonymous_count,(count(r.requester)+s.anonymous_count)::int AS votes
      FROM word_suggestions s LEFT JOIN word_requests r ON s.id=r.suggestion
      WHERE s.state=$1 GROUP BY s.id ORDER BY votes DESC,s.id LIMIT 31 OFFSET $2`,[state,offset])).rows;
  });
  app.post('/api/admin/word-suggestions',gate,async req=>{
    const {id,action,level,pos,reviewer}=req.body||{};
    if(!/^\d{1,18}$/.test(String(id))||!['reject','submit','reopen'].includes(action))throw errors.invalid('Проверь заявку.');
    const c=await db.connect();
    try{
      await c.query('BEGIN');
      const {rows:[s]}=await c.query('SELECT * FROM word_suggestions WHERE id=$1 FOR UPDATE',[id]);
      if(!s||s.state!==(action==='reopen'?'rejected':'pending'))throw conflict();
      let state=action==='reject'?'rejected':'pending',proposal=null;
      if(action==='submit'){
        if(await exists(c,s.normalized))state='duplicate';
        else{
          if(!['A1','A2','B1','B2','C1','C2'].includes(level)||!types.has(pos)||!/^\d{1,18}$/.test(String(reviewer)))throw errors.invalid('Выбери уровень, часть речи и проверяющего.');
          const ru=clean(req.body.ru,240),ex=clean(req.body.ex,300),exRu=clean(req.body.exRu,300),def=clean(req.body.def,300);
          if(!/[а-яё]/i.test(ru)||!/[а-яё]/i.test(exRu)||!/[a-z]/i.test(ex)||!/[a-z]/i.test(def))throw errors.invalid('Нужны перевод, определение и пример с переводом.');
          const data={id:level+':community-'+s.id,en:s.spelling,level,pos,ru,ex,exRu,def};
          const {rows:[p]}=await c.query(`INSERT INTO material_proposals(editor,reviewer,scope,fingerprint,original,replacement,revision)
            SELECT $1,id,$3,'addition',$4,$5,0 FROM users WHERE id=$2 AND email_verified_at IS NOT NULL AND id<>$1 RETURNING id`,
            [req.user.id,reviewer,'addition:'+s.id,s.spelling,JSON.stringify(data)]);
          if(!p)throw errors.invalid('Укажи другого пользователя с подтверждённой почтой.');
          state='review';proposal=p.id;
        }
      }
      await c.query('UPDATE word_suggestions SET state=$2,proposal=$3 WHERE id=$1',[id,state,proposal]);
      await c.query('COMMIT');
      return {state};
    }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
  });
  app.get('/api/word-additions',async()=> (await db.query(`SELECT w.id,w.en,w.ru,w.level,w.pos,w.ex,w.details
    FROM word_suggestions s JOIN words w ON w.id=s.word_id WHERE s.state='published' ORDER BY s.id`)).rows);
}

export async function decideSuggestion(c,p,decision) {
  const {rows:[s]}=await c.query("SELECT * FROM word_suggestions WHERE proposal=$1 AND state='review' FOR UPDATE",[p.id]);
  if(!s)throw conflict();
  let state='pending',word=null;
  if(decision==='approved'){
    if(await exists(c,s.normalized))state='duplicate';
    else{
      const data=JSON.parse(p.replacement);
      const {id,en,ru,level,pos,ex,exRu,def}=data;
      const examples=[{en:ex,ru:exRu}];
      const details={examples,senses:[{pos,ru,def,ex:examples}]};
      await c.query('INSERT INTO words(id,en,ru,level,pos,ex,details) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,en,ru,level,pos,ex,details]);
      state='published';word=id;
    }
  }
  await c.query('UPDATE word_suggestions SET state=$2,word_id=$3 WHERE id=$1',[s.id,state,word]);
  return state;
}
