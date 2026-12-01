(() => {
  'use strict';
  const loaded=new Map();
  let pending;
  function script(src){
    if(loaded.has(src))return loaded.get(src);
    const promise=new Promise((resolve,reject)=>{
      const element=document.createElement('script');element.src=src;element.async=true;
      element.onload=resolve;
      element.onerror=()=>{loaded.delete(src);element.remove();reject(new Error('Не удалось загрузить учебные материалы. Проверь соединение и попробуй ещё раз.'));};
      document.head.append(element);
    });
    loaded.set(src,promise);return promise;
  }
  window.WORDROOM_LOAD_STUDY=()=>{
    if(window.WORDROOM_STUDY?.open)return Promise.resolve(window.WORDROOM_STUDY);
    if(pending)return pending;
    pending=(async()=>{
      await Promise.all(['vocabulary.js','phrasal.js?v=1','lexicon.js?v=2','phrase-notes.js?v=2','image-materials.js?v=1','audio-manifest.js?v=1'].map(script));
      await script('speech.js?v=1');
      await script('app.js?v=38');
      if(!window.WORDROOM_STUDY?.open)throw new Error('Не удалось открыть занятие. Попробуй ещё раз.');
      return window.WORDROOM_STUDY;
    })().catch(error=>{pending=null;throw error;});
    return pending;
  };
})();
