// Migrate the DE pack only for existing DE learners. Abort this update on a partial download.
function usesGerman(){
  if(typeof indexedDB==='undefined')return false;
  return new Promise(resolve=>{
    const open=indexedDB.open('wordroom');
    open.onupgradeneeded=()=>open.transaction.abort();
    open.onerror=open.onblocked=()=>resolve(false);
    open.onsuccess=()=>{
      const db=open.result;
      if(!db.objectStoreNames.contains('kv')){db.close();resolve(false);return}
      const request=db.transaction('kv').objectStore('kv').openCursor();
      request.onerror=()=>{db.close();resolve(false)};
      request.onsuccess=()=>{
        const c=request.result;
        if(!c){db.close();resolve(false);return}
        const key=String(c.key).replace(/^profile:[^:]+:/,'');
        if(key.startsWith('de:')||(key==='settings' && c.value?.course==='de')){db.close();resolve(true)}
        else c.continue();
      };
    };
  }).catch(()=>false);
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const hasPack=await caches.has('wr-de') && (await (await caches.open('wr-de')).keys()).length>0;
  if(!hasPack&&!await usesGerman())return;
  const files=await (await fetch('de-pack.json',{cache:'reload'})).json();
  const cache=await caches.open('wr-de');
  await cache.addAll(files);
})()));
