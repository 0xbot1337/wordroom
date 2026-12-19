import {requireAuth,loadSession} from '../auth/session.js';
import {errors,ApiError} from '../errors.js';
import {withTransaction} from '../db.js';

const fields=['association','memory','personalExample','source'];
const bad=()=>{throw errors.invalid('Проверь данные.')};
const missing=()=>{throw new ApiError(404,'not_found','Запись недоступна.')};
const conflict=()=>{throw new ApiError(409,'conflict','Подборка изменилась. Обнови список.')};
const validKey=k=>typeof k==='string'&&/^(words|colloc|phrasal|images|de):.{1,200}$/u.test(k)&&!k.includes('\0');
const id=x=>{if(typeof x!=='string'||!/^\d{1,18}$/.test(x))bad();return x};
const clean=(s,n)=>{
 if(typeof s!=='string'||!s.trim()||s.length>n||s.includes('\0'))bad();
 return s.trim();
};
const columns='id::text,name,course,items,published,revision';
export default async function community(app){
 const db=app.pg;
 const write={preParsing:requireAuth(app),bodyLimit:80000,config:{rateLimit:{max:60,timeWindow:'1 minute'}}};
 async function viewer(req,reply){
  reply.header('Cache-Control','private, no-store');
  return (await loadSession(app,req,reply))?.user.id??null;
 }
 app.get('/api/community/tips',async(req,reply)=>{
  const {word}=req.query;
  if(!validKey(word))bad();
  const uid=await viewer(req,reply);
  const {rows}=await db.query(`WITH scores AS (
    SELECT t.id,t.field,t.body,t.updated_at,coalesce(t.owner_id=$2,false) AS mine,
      count(v.tip_id)::int AS likes,coalesce(bool_or(v.voter_id=$2),false) AS liked
    FROM word_tips t LEFT JOIN tip_votes v ON v.tip_id=t.id
    WHERE t.word_key=$1 AND NOT t.hidden GROUP BY t.id
   ), ranked AS (
    SELECT *,row_number() OVER(PARTITION BY field ORDER BY likes DESC,updated_at DESC,id DESC) AS rank,
      row_number() OVER(PARTITION BY field ORDER BY updated_at DESC,id DESC) AS recent FROM scores
   ) SELECT id::text,field,body,mine,likes,liked,rank::int FROM ranked
   WHERE rank<=5 OR recent<=5 OR mine ORDER BY field,rank`,[word,uid]);
  if(uid){
   const own=await db.query('SELECT id::text,field,true AS mine,true AS hidden FROM word_tips WHERE word_key=$1 AND owner_id=$2 AND hidden',[word,uid]);
   rows.push(...own.rows);
  }
  return rows;
 });
 app.post('/api/community/tips',write,async req=>{
  const {word,field,body}=req.body||{};
  if(!validKey(word)||!fields.includes(field))bad();
  const uid=req.user.id;
  if(body===null){
   await db.query('DELETE FROM word_tips WHERE owner_id=$1 AND word_key=$2 AND field=$3',[uid,word,field]);
   return {ok:true};
  }
  const text=clean(body,1000);
  await withTransaction(db,async client=>{
   const {rows}=await client.query(`INSERT INTO word_tips(owner_id,word_key,field,body) VALUES($1,$2,$3,$4)
    ON CONFLICT(owner_id,word_key,field) DO UPDATE SET body=excluded.body,updated_at=now()
    WHERE word_tips.body<>excluded.body AND NOT word_tips.hidden RETURNING id`,[uid,word,field,text]);
   if(rows.length)await client.query('DELETE FROM tip_votes WHERE tip_id=$1',[rows[0].id]);
   else if((await client.query('SELECT hidden FROM word_tips WHERE owner_id=$1 AND word_key=$2 AND field=$3',[uid,word,field])).rows[0]?.hidden)missing();
  });
  return {ok:true};
 });
 app.post('/api/community/vote',write,async req=>{
  const {tip,liked}=req.body||{};
  if(typeof liked!=='boolean')bad();
  const args=[id(tip),req.user.id];
  await withTransaction(db,async client=>{
   const check=await client.query('SELECT 1 FROM word_tips WHERE id=$1 AND owner_id<>$2 AND NOT hidden FOR UPDATE',args);
   if(!check.rowCount)missing();
   await client.query(liked?'INSERT INTO tip_votes(tip_id,voter_id) VALUES($1,$2) ON CONFLICT DO NOTHING':'DELETE FROM tip_votes WHERE tip_id=$1 AND voter_id=$2',args);
  });
  return {ok:true};
 });
 app.get('/api/community/folders',async(req,reply)=>{
  const uid=await viewer(req,reply);
  const {course,scope,q='',page='0',folder}=req.query;
  if(!['en','de'].includes(course)||typeof q!=='string'||q.length>80||q.includes('\0')||!/^\d{1,5}$/.test(page))bad();
  if(folder){
   const {rows}=await db.query('SELECT '+columns+' FROM word_folders WHERE id=$1 AND course=$2 AND (published OR owner_id=$3)',[id(folder),course,uid]);
   return rows[0]||missing();
  }
  if(scope==='public'){
   return (await db.query('SELECT '+columns+` FROM word_folders WHERE published AND course=$1
    AND strpos(lower(name),lower($2))>0 ORDER BY updated_at DESC,id DESC LIMIT 21 OFFSET $3`,[course,q.trim(),Number(page)*20])).rows;
  }
  return (await db.query('SELECT '+columns+' FROM word_folders WHERE owner_id=$1 AND course=$2 ORDER BY updated_at DESC,id DESC',[uid,course])).rows;
 });
 app.post('/api/community/folders',write,async req=>{
  const {folder,revision,name,course,items,published,remove}=req.body||{};
  const uid=req.user.id;
  if(folder!==undefined){
   id(folder);
   if(!Number.isSafeInteger(revision)||revision<1||revision>2147483647)bad();
   if(remove===true){
    const res=await db.query('DELETE FROM word_folders WHERE owner_id=$1 AND id=$2 AND revision=$3',[uid,folder,revision]);
    if(!res.rowCount)conflict();
    return {ok:true};
   }
  }
  const title=clean(name,80);
  if(!['en','de'].includes(course)||typeof published!=='boolean'||!Array.isArray(items)||items.length>300||
   items.some(k=>!validKey(k)||k.startsWith('de:')!==(course==='de'))||new Set(items).size!==items.length||(!items.length&&published))bad();
  const args=[uid,title,course,items,published];
  if(folder){
   const res=await db.query(`UPDATE word_folders SET name=$2,items=$4,published=$5,revision=revision+1,updated_at=now()
    WHERE owner_id=$1 AND course=$3 AND id=$6 AND revision=$7 RETURNING `+columns,[...args,folder,revision]);
   return res.rows[0]||conflict();
  }
  return withTransaction(db,async client=>{
   await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',['folders:'+uid]);
   const count=await client.query('SELECT count(*)::int AS n FROM word_folders WHERE owner_id=$1 AND course=$2',[uid,course]);
   if(count.rows[0].n>=100)throw errors.invalid('Можно создать до 100 подборок на язык.');
   return (await client.query('INSERT INTO word_folders(owner_id,name,course,items,published) VALUES($1,$2,$3,$4,$5) RETURNING '+columns,args)).rows[0];
  });
 });
}
