import { requireAuth } from '../auth/session.js';
import { withTransaction } from '../db.js';

export default async function reports(app) {
  app.post('/api/reports', {
    preParsing:requireAuth(app),
    schema:{body:{type:'object',required:['target','message'],additionalProperties:false,properties:{
      target:{type:'string',minLength:1,maxLength:400},
      message:{type:'string',minLength:3,maxLength:700}
    }}}
  },async(request,reply)=>{
    const target=request.body.target.trim(), message=request.body.message.trim();
    if(!target||message.length<3||target.includes('\0')||message.includes('\0'))return reply.code(400).send({error:'bad_request'});
    const user=request.user.id;
    const ok=await withTransaction(app.pg,async db=>{
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',['report:'+user]);
      const {rows}=await db.query("SELECT target,message FROM material_reports WHERE user_id=$1 AND created_at>now()-interval '24 hours' LIMIT 20",[user]);
      if(rows.some(r=>r.target===target&&r.message===message))return true;
      if(rows.length>=20)return false;
      await db.query('INSERT INTO material_reports(user_id,target,message) VALUES ($1,$2,$3)',[user,target,message]);
      return true;
    });
    if(!ok)return reply.code(429).send({error:'rate_limited'});
    return {ok:true};
  });
}
