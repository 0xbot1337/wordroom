import { clearSessionCookie, loadSession, readToken } from '../auth/session.js';
import { withTransaction } from '../db.js';

const GUESTS_PER_DAY = 300; // all guests together

/** «Сообщить об ошибке»: works with an account and without one. A guest's remark keeps no address or device data. */
export default async function reports(app) {
  app.post('/api/reports', {
    bodyLimit:8192,
    config:{rateLimit:{max:12,timeWindow:'1 minute'}},
    schema:{body:{type:'object',required:['target','message'],additionalProperties:false,properties:{
      target:{type:'string',minLength:1,maxLength:400},
      message:{type:'string',minLength:3,maxLength:700}
    }}}
  },async(request,reply)=>{
    const target=request.body.target.trim(), message=request.body.message.trim();
    if(!target||message.length<3||target.includes('\0')||message.includes('\0'))return reply.code(400).send({error:'bad_request'});
    const token=readToken(request);
    const session=token?await loadSession(app,request,reply):null;
    if(token?.source==='cookie'&&!session)clearSessionCookie(reply,app.config);
    const user=session?.user.id??null;
    const ok=await withTransaction(app.pg,async db=>{
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',['report:'+(user??'guest')]);
      const {rows:[seen]}=await db.query(`SELECT count(*)::int AS n,coalesce(bool_or(target=$2 AND message=$3),false) AS same
        FROM material_reports WHERE user_id IS NOT DISTINCT FROM $1::bigint AND created_at>now()-interval '24 hours'`,[user,target,message]);
      if(seen.same)return true;
      if(seen.n>=(user?20:GUESTS_PER_DAY))return false;
      await db.query('INSERT INTO material_reports(user_id,target,message) VALUES ($1,$2,$3)',[user,target,message]);
      return true;
    });
    if(!ok)return reply.code(429).send({error:'rate_limited'});
    return {ok:true};
  });
}
