import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bearer, makeApp, register, setupTestDb } from './helpers.js';
const db=await setupTestDb();
test('review queue requires an account, deduplicates and never edits the dictionary',{skip:db.skip},async()=>{
  const app=await makeApp(db);
  try {
    const {token,user}=await register(app);
    const send=(headers,message='wrong example')=>app.inject({method:'POST',url:'/api/reports',headers,payload:{target:'A1:watch',message}});
    assert.equal((await send({})).statusCode,401);
    assert.equal((await send(bearer(token),'   ')).statusCode,400);
    for(let i=0;i<2;i++)assert.equal((await send(bearer(token))).statusCode,200);
    const result=await app.pg.query('SELECT decision FROM material_reports WHERE user_id=$1',[user.id]);
    assert.deepEqual(result.rows,[{decision:null}]);
  } finally {await app.close();await db.teardown();}
});
