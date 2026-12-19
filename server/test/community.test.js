import assert from 'node:assert/strict';
import {after,before,describe,test} from 'node:test';
import {bearer,makeApp,register,setupTestDb} from './helpers.js';
const db=await setupTestDb();
describe('community',{skip:db.skip},()=>{
 let app,a,b;
 before(async()=>{app=await makeApp(db);a=await register(app);b=await register(app)});
 after(async()=>{await app?.close();await db.teardown()});
 async function call(path,u,payload,status=200){
  const res=await app.inject({url:'/api/community/'+path,method:payload?'POST':'GET',headers:u?bearer(u.token):{},payload});
  assert.equal(res.statusCode,status,res.body);
  return res.json();
 }
 test('per-field votes, editing, privacy and withdrawal',async()=>{
  const tip={word:'words:A1:house',field:'memory',body:'дом'};
  const list='tips?word=words:A1:house';
  await call('tips',null,tip,401);
  await call('tips',a,tip);
  await call('tips',b,{...tip,body:'second'});
  await call('tips',a,{...tip,field:'source'});
  const first=(await call(list,a)).find(x=>x.mine&&x.field==='memory');
  const vote={tip:first.id,liked:true};
  await call('vote',a,vote,404);
  await call('vote',b,vote);await call('vote',b,vote);
  const rows=await call(list,null);
  assert.equal(rows[0].likes,1);assert.equal(rows[0].body,'дом');
  assert.equal(rows[2].rank,1);assert.equal(rows[0].mine,false);
  assert(!('owner_id' in rows[0]));
  await call('vote',b,{...vote,liked:false});
  assert.equal((await call(list,b)).find(x=>x.id===first.id).likes,0);
  await call('vote',b,vote);
  await call('tips',a,{...tip,body:'edited'});
  assert.equal((await call(list,b)).find(x=>x.id===first.id).likes,0);
  await db.pool.query('UPDATE word_tips SET hidden=true WHERE id=$1',[first.id]);
  assert.equal((await call(list,b)).some(t=>t.id===first.id),false);
  assert.equal((await call(list,null)).some(t=>t.id===first.id),false);
  assert.deepEqual((await call(list,a)).find(t=>t.id===first.id),{id:first.id,field:'memory',mine:true,hidden:true});
  await call('tips',a,{...tip,body:null});
  assert.equal((await call(list,b)).length,2);
 });
 test('private folders, revisions, public discovery and independent copies',async()=>{
  const base={name:'Мой дом',items:['words:A1:house'],course:'en',published:false};
  const f=await call('folders',a,base);
  const path='folders?course=en&folder='+f.id;
  await call(path,b,null,404);
  const patch={...base,folder:f.id,revision:f.revision,published:true};
  await call('folders',b,patch,409);
  await call('folders',a,{...patch,items:['de:Haus:noun']},400);
  const pub=await call('folders',a,patch);
  await call('folders',a,patch,409);
  assert.equal((await call(path,null)).name,base.name);
  assert.equal((await call('folders?course=en&scope=public&q='+encodeURIComponent('дом'),b)).length,1);
  await call('folders',b,base);
  const saved=await call('folders',a,{...patch,published:false,revision:pub.revision});
  await call(path,b,null,404);
  await call('folders',a,{folder:f.id,revision:saved.revision,remove:true});
  assert.equal((await call('folders?course=en',b)).length,1);
 });
});
