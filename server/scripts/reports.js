// Run in server/: node --env-file=.env scripts/reports.js [fixed|rejected ID "review note"]
import { loadConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
const db=createPool(loadConfig(),{max:1});
const [action,id,note]=process.argv.slice(2);
try{
  if(!action){
    const {rows}=await db.query('SELECT id,target,message,created_at FROM material_reports WHERE decision IS NULL ORDER BY id LIMIT 50');
    for(const row of rows)console.log(JSON.stringify(row));
  }else if(['fixed','rejected'].includes(action)&&/^\d+$/.test(id)&&note?.trim()){
    const result=await db.query('UPDATE material_reports SET decision=$1,note=$2,reviewed_at=now() WHERE id=$3 AND decision IS NULL',[action,note,id]);
    console.log('Обработано',result.rowCount);
  }else throw Error('Expected fixed|rejected ID "review note"');
}finally{await db.end();}
