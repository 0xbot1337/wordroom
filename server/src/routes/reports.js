import { clearSessionCookie, loadSession, readToken } from '../auth/session.js';
import { withTransaction } from '../db.js';

const GUESTS_PER_DAY = 300; // all guests together
export const EXAM_CATEGORIES = ['key','several','unclear','grammar','translation','typo','context','technical','other'];

/** «Сообщить об ошибке»: works with an account and without one. A guest's remark keeps no address or device data. */
export default async function reports(app) {
  app.post('/api/reports', {
    bodyLimit:8192,
    config:{rateLimit:{max:12,timeWindow:'1 minute'}},
    schema:{body:{type:'object',required:['target','message'],additionalProperties:false,properties:{
      target:{type:'string',minLength:1,maxLength:400},
      message:{type:'string',minLength:3,maxLength:700},
      exam:{type:'object',required:['exam','group','item','category'],additionalProperties:false,properties:{
        exam:{type:'string',pattern:'^[a-z0-9-]{1,20}$'},group:{type:'string',pattern:'^[a-z0-9-]{1,40}$'},item:{type:'string',pattern:'^[A-Za-z0-9._:-]{1,80}$'},
        category:{enum:EXAM_CATEGORIES},version:{type:'string',maxLength:40}}}
    }}}
  },async(request,reply)=>{
    const target=request.body.target.trim(), message=request.body.message.trim(), x=request.body.exam??{};
    if(!target||message.length<3||target.includes('\0')||message.includes('\0'))return reply.code(400).send({error:'bad_request'});
    const token=readToken(request);
    const session=token?await loadSession(app,request,reply):null;
    if(token?.source==='cookie'&&!session)clearSessionCookie(reply,app.config);
    const user=session?.user.id??null;
    const ok=await withTransaction(app.pg,async db=>{
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',['report:'+(user??'guest')]);
      // A remark on an exam task repeats another one only while that one is open: after a decision it is news.
      const {rows:[seen]}=await db.query(`SELECT count(*)::int AS n,coalesce(bool_or((decision IS NULL OR exam IS NULL) AND ((target=$2 AND message=$3) OR ($1::bigint IS NOT NULL AND exam=$4 AND grp=$5 AND item=$6 AND category=$7))),false) AS same
        FROM material_reports WHERE user_id IS NOT DISTINCT FROM $1::bigint AND created_at>now()-interval '24 hours'`,[user,target,message,x.exam??null,x.group??null,x.item??null,x.category??null]);
      if(seen.same)return true;
      if(seen.n>=(user?20:GUESTS_PER_DAY))return false;
      await db.query('INSERT INTO material_reports(user_id,target,message,exam,grp,item,category,version) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',[user,target,message,x.exam??null,x.group??null,x.item??null,x.category??null,x.version??null]);
      return true;
    });
    if(!ok)return reply.code(429).send({error:'rate_limited'});
    return {ok:true};
  });
}
