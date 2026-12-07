const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
module.exports=function checkMemoryMethod(){
 const context={window:{}};vm.createContext(context);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../docs/memory-method.js'),'utf8'),context);
 const method=context.window.WORDROOM_MEMORY;
 let record={status:'learning',first:'2026-12-01',due:'2026-12-02'};
 const dates=['2026-12-02','2026-12-03','2026-12-06','2026-12-13','2026-12-27','2027-01-26'];
 const expected=['2026-12-03','2026-12-06','2026-12-13','2026-12-27','2027-01-26','2027-02-25'];
 for(let i=0;i<dates.length;i++){
  record={...record,...method.schedule(record,'correct',{today:dates[i],recall:true})};
  assert.equal(record.due,expected[i]);assert.equal(record.memory.interval,[1,3,7,14,30,30][i]);
  const twice=method.schedule(record,'correct',{today:dates[i],recall:true});
  assert.equal(twice.due,expected[i]);assert.equal(twice.memory,undefined);
 }
 const due={...record,due:'2027-02-25'};
 for(const assessment of [{recall:false},{recall:true,hinted:true}]){
  const result=method.schedule(due,'correct',{today:'2027-02-25',...assessment});
  assert.equal(result.memory,undefined);assert.equal(result.due,'2027-02-25');
 }
 const sameDay=method.schedule({status:'learning',first:'2027-02-25',due:'2027-02-25'},'correct',{today:'2027-02-25',recall:true});
 assert.equal(sameDay.memory,undefined);
 const early=method.schedule({...due,due:'2027-03-01'},'correct',{today:'2027-02-25',recall:true});
 assert.equal(early.due,'2027-03-01');assert.equal(early.memory,undefined);
 for(const status of ['known','paused','new'])assert(!method.eligible({...due,status},'2027-02-25'));
 const wrong={...due,...method.schedule(due,'again',{today:'2027-02-25'})};
 assert.equal(wrong.due,'2027-02-25');assert.equal(wrong.memory.successes,0);assert.equal(wrong.memory.interval,0);assert.equal(wrong.memory.lapses,1);
 assert.equal(method.schedule(wrong,'correct',{today:'2027-02-25',recall:true}).memory,undefined);
 const afterError=method.schedule(wrong,'correct',{today:'2027-02-26',recall:true});
 assert.equal(afterError.due,'2027-02-27');assert.equal(afterError.memory.interval,1);
 const tomorrow=method.schedule(due,'hard',{today:'2027-02-28'});
 assert.equal(tomorrow.due,'2027-03-01');assert.equal(tomorrow.memory.successes,0);
 assert.equal(method.after('2028-02-28',1),'2028-02-29');assert.equal(method.after('2026-12-31',1),'2027-01-01');
 assert.equal(method.schedule(undefined,'correct',{today:'2026-12-01'}).due,'2026-12-02');
 assert.equal(method.schedule({status:'review',due:'2026-12-01'},'correct',{today:'2026-12-01',recall:true}).memory.interval,1);
 return {intervals:[1,3,7,14,30],checks:24};
};
if(require.main===module)console.log(JSON.stringify({pass:true,...module.exports()}));
