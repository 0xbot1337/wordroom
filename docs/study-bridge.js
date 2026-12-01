(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  let api = window.WORDROOM_STUDY;
  const home = window.WORDROOM_HOME;
  const root = document.querySelector('.app');
  const learning = $('learning-space');
  const workspace = $('workspace');
  const escape = text => String(text??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const names = {home:'Обзор',cards:'Карточки',tests:'Тесты',spelling:'Spelling',sentences:'Предложения',library:'Словарь',favorites:'Избранное',difficult:'Трудные'};
  const collectionNames = {words:'Слова',phrasal:'Фразовые глаголы',images:'С картинок'};
  let currentCollection = 'words';
  let navigating=false,active=false,openRequest=0,refreshPending=false;
  function setHash(hash,replace=false){
    if(location.hash===hash)return;
    try{history[replace?'replaceState':'pushState'](null,'',location.href.split('#')[0]+hash);}catch{location.hash=hash;}
  }
  function activeRail(view) {
    document.querySelectorAll('.rail-button').forEach(button=>{
      const selected=active ? button.dataset.studyView===view : button.dataset.nav==='home';
      button.classList.toggle('active',selected);
      if(selected)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
    });
  }
  function showHome(push=true) {
    openRequest++;
    api.closePlan?.();
    navigating=false;
    active=false;
    window.WORDROOM_SPEECH?.stop();
    learning.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
    root.classList.remove('is-studying');
    learning.hidden=true;workspace.hidden=false;
    activeRail('home');
    if(push)setHash('#home');
    refresh();
    window.scrollTo({top:0,behavior:'instant'});
  }
  async function open(collection=currentCollection, view='home', scope, action, push=true) {
    if(!Object.hasOwn(collectionNames,collection))collection='words';
    if(!Object.hasOwn(names,view))view='home';
    currentCollection=collection;
    $('trainer-link').href='#study/'+collection+'/home';
    active=true;workspace.hidden=true;learning.hidden=false;
    root.classList.add('is-studying');
    const request=++openRequest;
    navigating=true;
    if(!api.open){
      $('content').innerHTML='<section class="view"><h1 class="view-title">Открываем занятие…</h1><p class="view-desc" role="status">Загружаем слова и примеры для практики.</p></section>';
      try{api=await window.WORDROOM_LOAD_STUDY();}
      catch(error){
        if(request!==openRequest)return;
        navigating=false;
        $('content').innerHTML=`<section class="view"><h1 class="view-title">Не удалось открыть занятие</h1><p class="view-desc" role="alert">${escape(error.message)}</p><button class="btn primary" id="retry-study">Попробовать ещё раз</button></section>`;
        $('retry-study').onclick=()=>open(collection,view,scope,action,push);
        return;
      }
    }
    if(request!==openRequest)return;
    try {api.open({collection,view,scope,action});} finally {navigating=false;}
    const current=api.state();
    activeRail(current.view);
    if(push)setHash('#study/'+collection+'/'+current.view);
    window.scrollTo({top:0,behavior:'instant'});
    return true;
  }
  async function startPlan(kind,collection,push=true){
    const opened=await open(collection,'cards',undefined,undefined,false);
    if(!opened||!active||currentCollection!==collection)return;
    navigating=true;
    try{api.openPlan({kind,collection});}finally{navigating=false;}
    activeRail(api.state().view);
    if(push)setHash('#plan/'+kind+'/'+collection);
  }
  async function openReviewPool(collection,push=true){
    const opened=await open(collection,'cards','all','review-pool',false);
    if(opened&&push)setHash('#review-pool/'+collection);
  }
  function route(){
    const pool=/^#review-pool\/(words|phrasal|images)$/.exec(location.hash);
    if(pool){const current=api.state?.();if(active&&current?.reviewPool&&current.collection===pool[1])return;openReviewPool(pool[1],false);return;}
    const plan=/^#plan\/(new|review)\/(words|phrasal|images)$/.exec(location.hash);
    if(plan){const current=api.state?.();if(active&&current?.plan?.kind===plan[1]&&current.collection===plan[2])return;startPlan(plan[1],plan[2],false);return;}
    const match=/^#study\/(words|phrasal|images)\/([a-z]+)$/.exec(location.hash);
    if(match&&Object.hasOwn(names,match[2])){const current=api.state?.();if(active&&!current?.plan&&current?.collection===match[1]&&current.view===match[2])return;open(match[1],match[2],undefined,undefined,false);}
    else showHome(false);
  }
  function paintCollectionProgress(data=api.summary()) {
    if(active)return;
    document.querySelectorAll('#collection-grid .deck-card').forEach(card=>{
      const button=card.querySelector('[data-module]');
      const item=data[button?.dataset.module];
      if(!item)return;
      card.querySelector('.deck-total').textContent=new Intl.NumberFormat('ru-RU').format(item.total);
      const dots=card.querySelector('.dot-row');
      if(dots){dots.parentElement.innerHTML=`<span class="small-caption">${item.known} выучено</span><progress class="deck-progress" value="${item.known}" max="${item.total||1}" aria-label="Выучено ${item.known} из ${item.total}"></progress>`;}
      else {const progress=card.querySelector('.deck-progress');if(progress){progress.value=item.known;progress.max=item.total||1;progress.setAttribute('aria-label',`Выучено ${item.known} из ${item.total}`);progress.previousElementSibling.textContent=`${item.known} выучено`;}}
    });
  }
  function refresh(){
    const summary=api.summary();
    $('dashboard-known').textContent=new Intl.NumberFormat('ru-RU').format(Object.values(summary).reduce((n,t)=>n+t.known,0));
    $('dashboard-due').textContent=new Intl.NumberFormat('ru-RU').format(Object.keys(collectionNames).reduce((n,name)=>n+window.WORDROOM_PLAN.candidates('review',name).length,0));
    if(!active){paintCollectionProgress(summary);window.WORDROOM_PLAN.render();}
  }
  function scheduleRefresh(){if(refreshPending)return;refreshPending=true;requestAnimationFrame(()=>{refreshPending=false;refresh();});}
  window.WORDROOM_DASHBOARD_BRIDGE={open,startPlan,openReviewPool,home:showHome};
  document.querySelectorAll('[data-study-view]').forEach(button=>button.addEventListener('click',()=>{
    open(currentCollection,button.dataset.studyView);
  }));
  document.querySelectorAll('[data-nav="home"],#home-button,.logo').forEach(button=>button.addEventListener('click',event=>{event.preventDefault();showHome();}));
  $('trainer-link').addEventListener('click',event=>{event.preventDefault();open(currentCollection,'home');});
  document.querySelector('.skip').addEventListener('click',event=>{event.preventDefault();const target=active?$('main'):workspace;target.focus({preventScroll:true});target.scrollIntoView({block:'start'});});
  window.addEventListener('wordroom:study-render',event=>{
    const current=event.detail;
    if(active&&!navigating){
      currentCollection=current.collection;activeRail(current.view);
      setHash(current.plan?'#plan/'+current.plan.kind+'/'+current.collection:current.reviewPool?'#review-pool/'+current.collection:'#study/'+current.collection+'/'+current.view);
    }
    scheduleRefresh();
  });
  window.addEventListener('wordroom:progress',scheduleRefresh);
  window.addEventListener('wordroom:plan-change',scheduleRefresh);
  window.addEventListener('wordroom:home-render',()=>paintCollectionProgress());
  window.addEventListener('storage',event=>{
    if(['wordroom-progress-v1','wordroom-phrasal-progress-v1','wordroom-image-progress-v1'].includes(event.key))scheduleRefresh();
  });
  window.addEventListener('popstate',route);
  window.addEventListener('hashchange',route);
  $('trainer-link').href='#study/words/home';
  route();
})();
