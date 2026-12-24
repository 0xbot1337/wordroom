import { suggestionRoutes,decideSuggestion } from './suggestions.js';
import { createHash } from 'node:crypto';
import { isOwner, requireAuth } from '../auth/session.js';
import { hashCode, newCode, codeMatches, MAX_ATTEMPTS } from '../auth/codes.js';
import { errors, ApiError } from '../errors.js';

const denied = () => new ApiError(403,'admin_required','Подтверди доступ к панели.');
const conflict = () => new ApiError(409,'conflict','Материал уже изменился. Обнови страницу.');
const latest = 'SELECT DISTINCT ON (scope,fingerprint) id,scope,original,replacement,created_at FROM material_edits ORDER BY scope,fingerprint,id DESC';
/** Guards for the owner's panel: `owner` (the owner's account) and `gate` (plus the code from the mail). */
export function ownerGate(app) {
  const auth=requireAuth(app);
  const owner = async (req,reply) => {
    await auth(req,reply);
    if (!isOwner(req.user, app.ownerDigest)) throw denied();
  };
  const gate = { preParsing:async (req,reply) => {
    await owner(req,reply);
    const ok = await app.pg.query('SELECT 1 FROM sessions WHERE id=$1 AND owner_until>now()', [req.session.sessionId]);
    if (!ok.rowCount) throw denied();
  }};
  return {owner,gate};
}
export default async function administration(app) {
  const db = app.pg;
  const auth = requireAuth(app);
  const {owner,gate}=ownerGate(app);
  suggestionRoutes(app,{auth,gate});
  app.post('/api/presence',{preParsing:auth},async req => {
    await db.query("UPDATE sessions SET active_at=now() WHERE id=$1 AND (active_at IS NULL OR active_at < now()-interval '25 seconds')",[req.session.sessionId]);
    return {ok:true};
  });
  app.post('/api/admin/code',{preParsing:owner,config:{rateLimit:{max:5,timeWindow:'15 minutes'}}},async req => {
    const code = newCode(), id = req.session.sessionId;
    const sent = await db.query(`UPDATE sessions SET owner_sent=now(),owner_hash=$2,owner_attempts=0
      WHERE id=$1 AND (owner_sent IS NULL OR owner_sent < now()-interval '60 seconds')`,[id,hashCode(req.session.tokenHash.toString('hex'),code)]);
    if (!sent.rowCount) throw new ApiError(429,'slow_down','Запросить код повторно можно через минуту.');
    await app.mailer.sendCode(req.user.email,code,'admin');
    return {ok:true};
  });
  app.post('/api/admin/verify',{preParsing:owner},async req => {
    const id=req.session.sessionId, code=req.body?.code;
    if (typeof code!=='string' || !/^\d{6}$/.test(code)) throw errors.invalid('Нужны шесть цифр.');
    const {rows:[row]}=await db.query(`UPDATE sessions SET owner_attempts=owner_attempts+1
      WHERE id=$1 AND owner_attempts<$2 AND owner_hash IS NOT NULL AND owner_sent>now()-interval '15 minutes'
      RETURNING owner_hash`,[id,MAX_ATTEMPTS]);
    if (!row || !codeMatches(row.owner_hash,req.session.tokenHash.toString('hex'),code)) throw errors.invalid('Код неверный или устарел.');
    const result=await db.query("UPDATE sessions SET owner_until=now()+interval '30 minutes',owner_hash=NULL WHERE id=$1 AND owner_hash=$2",[id,row.owner_hash]);
    if (!result.rowCount) throw denied();
    return {ok:true};
  });
  app.post('/api/admin/lock',{preParsing:owner},async req => {
    await db.query('UPDATE sessions SET owner_until=NULL,owner_hash=NULL WHERE id=$1',[req.session.sessionId]);
    return {ok:true};
  });
  app.get('/api/admin/accounts',gate,async req => {
    const q=String(req.query.q||'').trim().slice(0,120), page=Math.min(100000, Math.max(0,parseInt(req.query.page,10)||0));
    const {rows:[stats]}=await db.query(`SELECT (SELECT count(*)::int FROM users) total,
      count(DISTINCT user_id)::int online FROM sessions WHERE active_at>now()-interval '120 seconds' AND expires_at>now()`);
    const {rows}=await db.query(`WITH live AS (SELECT DISTINCT user_id FROM sessions WHERE active_at>now()-interval '120 seconds' AND expires_at>now())
      SELECT u.id,u.name,u.email,u.created_at,u.telegram_username,u.email_verified_at IS NOT NULL verified,
        u.google_sub IS NOT NULL google,u.telegram_id IS NOT NULL telegram,l.user_id IS NOT NULL online
      FROM users u LEFT JOIN live l ON l.user_id=u.id
      WHERE $1='' OR strpos(lower(concat_ws(' ',u.email,u.name,u.telegram_username,u.id)),lower($1))>0
      ORDER BY online DESC,u.id DESC LIMIT 41 OFFSET $2`,[q,page*40]);
    return {...stats,more:rows.length>40,accounts:rows.slice(0,40)};
  });
  app.post('/api/admin/community/hide',gate,async req=>{
    const {report}=req.body||{};
    if(!/^\d{1,18}$/.test(String(report)))throw errors.invalid('Проверь номер жалобы.');
    const {rows:[row]}=await db.query('SELECT target FROM material_reports WHERE id=$1 AND decision IS NULL',[report]);
    const match=/^(tip|folder) #(\d{1,18}) · ([\s\S]+)$/.exec(row?.target||'');
    if(!match)throw conflict();
    const res=await db.query(match[1]==='tip'
      ?'UPDATE word_tips SET hidden=true WHERE id=$1 AND NOT hidden AND left(body,char_length($2))=$2'
      :'UPDATE word_folders SET published=false,revision=revision+1 WHERE id=$1 AND published AND name=$2',
      [match[2],match[3]]);
    if(!res.rowCount)throw conflict();
    await db.query("UPDATE material_reports SET decision='fixed',reviewed_at=now() WHERE id=$1",[report]);
    return {ok:true};
  });
  app.get('/api/admin/reports',gate,async()=> (await db.query(`SELECT r.id,r.target,r.message,r.created_at,t.word_key,t.field FROM material_reports r LEFT JOIN word_tips t ON r.target LIKE 'tip #% '||'· %' AND split_part(split_part(r.target,' ',2),'#',2)=t.id::text WHERE r.decision IS NULL ORDER BY r.id LIMIT 100`)).rows);
  app.post('/api/admin/reports',gate,async req=>{
    const {id,decision}=req.body||{};
    if (!['fixed','rejected'].includes(decision)||!Number.isSafeInteger(Number(id))) throw errors.invalid('Проверь решение.');
    const res=await db.query('UPDATE material_reports SET decision=$2,reviewed_at=now() WHERE id=$1 AND decision IS NULL',[Number(id),decision]);
    if (!res.rowCount) throw conflict();
    return {ok:true};
  });
  app.get('/api/content',async()=> (await db.query('SELECT scope,original,replacement FROM ('+latest+') e WHERE original<>replacement')).rows);
  app.get('/api/admin/content',gate,async()=> (await db.query(latest)).rows);
  app.get('/api/admin/history',gate,async()=> (await db.query('SELECT e.id,e.editor,p.reviewer,e.scope,e.original,e.replacement,e.created_at FROM material_edits e LEFT JOIN material_proposals p ON p.id=e.proposal ORDER BY e.id DESC LIMIT 100')).rows);
  app.get('/api/admin/proposals',gate,async()=> (await db.query('SELECT id,reviewer,scope,replacement,decision FROM material_proposals ORDER BY id DESC LIMIT 100')).rows);
  app.get('/api/review',{preParsing:auth},async req=>(await db.query('SELECT id,scope,original,replacement FROM material_proposals WHERE reviewer=$1 AND decision IS NULL ORDER BY id LIMIT 50',[req.user.id])).rows);
  app.post('/api/review',{preParsing:auth},async req=>{
    const {id,decision}=req.body||{};
    if(!/^\d{1,18}$/.test(String(id))||!['approved','rejected','withdrawn'].includes(decision))throw errors.invalid('Проверь решение.');
    const c=await db.connect();
    try{
      await c.query('BEGIN');
      const {rows:[p]}=await c.query('SELECT * FROM material_proposals WHERE id=$1 AND decision IS NULL FOR UPDATE',[id]);
      if(!p||!p.editor||String(decision==='withdrawn'?p.editor:p.reviewer)!==String(req.user.id))throw denied();
      const addition=p.scope.startsWith('addition:');
      const state=addition?await decideSuggestion(c,p,decision):null;
      if(!addition&&decision==='approved'){
        if(String(p.editor)===String(req.user.id))throw denied();
        await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[p.scope]);
        const prev=await c.query('SELECT id FROM material_edits WHERE scope=$1 AND fingerprint=$2 ORDER BY id DESC LIMIT 1',[p.scope,p.fingerprint]);
        if(String(prev.rows[0]?.id??0)!==String(p.revision))throw conflict();
        await c.query('INSERT INTO material_edits(editor,scope,fingerprint,original,replacement,proposal) VALUES ($1,$2,$3,$4,$5,$6)',[p.editor,p.scope,p.fingerprint,p.original,p.replacement,id]);
      }
      await c.query('UPDATE material_proposals SET decision=$2,decided_at=now() WHERE id=$1',[id,decision]);
      await c.query('COMMIT');
      return state?{ok:true,state}:{ok:true};
    }catch(error){await c.query('ROLLBACK');throw error}finally{c.release()}
  });
  app.post('/api/admin/content',gate,async req=>{
    const {scope,original,replacement,revision}=req.body||{};
    if (typeof scope!=='string'|| !/^(word|lesson|reading|story):[^\x00-\x1f]{1,160}$/u.test(scope)
        || ![original,replacement].every(t=>typeof t==='string' && t.trim() && t.length<=6000 && !t.includes('\0'))
        || (replacement!==original && /<\/?[a-z!]|[\u202a-\u202e\u2066-\u2069]/i.test(replacement))
        || !/^\d{1,18}$/.test(String(revision))) throw errors.invalid('Проверь текст. Разметка недоступна.');
    const hash=createHash('sha256').update(original).digest('hex');
    const c=await db.connect();
    try {
      await c.query('BEGIN');
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[scope]);
      const prev=await c.query('SELECT id FROM material_edits WHERE scope=$1 AND fingerprint=$2 ORDER BY id DESC LIMIT 1',[scope,hash]);
      if (String(prev.rows[0]?.id??0)!==String(revision)) throw conflict();
      const reviewer=String(req.body.reviewer||'');
      if(!/^\d{1,18}$/.test(reviewer)||reviewer===String(req.user.id))throw errors.invalid('Укажи другого проверяющего.');
      const {rows:[row]}=await c.query('INSERT INTO material_proposals(editor,scope,fingerprint,original,replacement,revision,reviewer) SELECT $1,$2,$3,$4,$5,$6,id FROM users WHERE id=$7 AND email_verified_at IS NOT NULL AND id<>$1 ON CONFLICT DO NOTHING RETURNING id',[req.user.id,scope,hash,original,replacement,revision,reviewer]);
      if(!row)throw conflict();
      await c.query('COMMIT');
      return row;
    } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
  });
}
