import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bearer, makeApp, register, setupTestDb } from './helpers.js';
const db=await setupTestDb();
test('review queue takes remarks with and without an account, deduplicates and never edits the dictionary',{skip:db.skip},async()=>{
  const app=await makeApp(db);
  try {
    const {token,user}=await register(app);
    const send=(headers,message='wrong example')=>app.inject({method:'POST',url:'/api/reports',headers,payload:{target:'A1:watch',message}});
    for(let i=0;i<2;i++)assert.equal((await send({})).statusCode,200);
    const guests=await app.pg.query('SELECT count(*)::int AS n FROM material_reports WHERE user_id IS NULL');
    assert.equal(guests.rows[0].n,1);
    const pages={origin:'https://0xbot1337.github.io'};
    const from=await send(pages);
    assert.equal(from.statusCode,200);
    assert.equal(from.headers['access-control-allow-origin'],pages.origin);
    assert.equal(from.headers['access-control-allow-credentials'],undefined);
    assert.equal((await send({...pages,...bearer(token)})).statusCode,403);
    assert.equal((await send({origin:'https://example.com'})).statusCode,403);
    const other=await app.inject({method:'POST',url:'/api/auth/login',headers:pages,payload:{email:'a@example.com',password:'x'}});
    assert.equal(other.statusCode,403);
    assert.equal((await send(bearer(token),'   ')).statusCode,400);
    for(let i=0;i<2;i++)assert.equal((await send(bearer(token))).statusCode,200);
    const result=await app.pg.query('SELECT decision FROM material_reports WHERE user_id=$1',[user.id]);
    assert.deepEqual(result.rows,[{decision:null}]);
  } finally {await app.close();await db.teardown();}
});
