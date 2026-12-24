// Deliberately skip capitalised words, addresses, identifiers and opaque strings.
// A person still confirms each spelling locally before it leaves the browser.
export async function scanWords(pages,known,signal) {
  const counts=new Map();
  let end=Date.now()+12;
  for(const page of pages)for(const p of page){
    for(const [w] of p.matchAll(/[^\s,;!?()[\]{}"«»“”]+/gu)){
      const key=w.replace(/^[.:'‘’]+|[.:'‘’]+$/g,'').replaceAll('’',"'");
      if(key.length<3||key.length>35||!/^[a-z]+(?:[-'][a-z]+)*$/.test(key)||known.has(key))continue;
      if(/'(s|d|ll|re|ve|m)$|n't$/.test(key))continue;
      if(counts.size<20000||counts.has(key))counts.set(key,(counts.get(key)||0)+1);
    }
    if(Date.now()>end){
      await new Promise(r=>setTimeout(r,0));
      if(signal.aborted)return [];
      end=Date.now()+12;
    }
  }
  return [...counts].sort(([a,x],[b,y])=>y-x||a.localeCompare(b)).map(([k])=>k);
}
