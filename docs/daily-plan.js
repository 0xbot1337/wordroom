(() => {
  'use strict';
  const key='wordroom-classic-plan-v1';
  const keys={words:'wordroom-progress-v1',phrasal:'wordroom-phrasal-progress-v1',images:'wordroom-image-progress-v1'};
  const choices=[5,10,20,30,40,50,100];
  const names={words:'Слова',phrasal:'Фразовые глаголы',images:'С картинок'};
  const titles={new:{words:'Новые слова',phrasal:'Новые фразовые глаголы',images:'Новые с картинок'},review:{words:'Повтор слов',phrasal:'Повтор фразовых глаголов',images:'Повтор с картинок'}};
  const date=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
  const parse=raw=>{try{const value=JSON.parse(raw);return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}catch{return {};}};
  const read=key=>{try{return localStorage.getItem(key);}catch{return null;}};
  let state={settings:{new:10,review:10},days:{},...parse(read(key))};
  state.settings={new:10,review:10,...state.settings};
  for(const kind of ['new','review'])if(!choices.includes(Number(state.settings[kind])))state.settings[kind]=10;
  state.days=state.days&&typeof state.days==='object'?state.days:{};
  const cache=new Map();
  function data(collection){
    const raw=read(keys[collection]);
    if(cache.get(collection)?.raw===raw)return cache.get(collection).value;
    const saved=parse(raw),records=saved.cards||{};
    const rows=[...window.WORDROOM_HOME_INDEX.rows[collection].map(row=>({id:row[0]})),...(Array.isArray(saved.custom)?saved.custom:[])];
    const value={records,rows};cache.set(collection,{raw,value});return value;
  }
  function status(record){return record?.status??(record?.mastered?'known':!record?'new':record.stage<0?'learning':'review');}
  function reviewPool(collection){
    const {records,rows}=data(collection);
    return rows.filter(item=>['learning','review'].includes(status(records[item.id]))).map(item=>item.id);
  }
  function candidates(kind,collection){
    const {records,rows}=data(collection),today=date();
    if(kind==='review')return reviewPool(collection).filter(id=>records[id]?.due&&records[id].due<=today)
      .sort((a,b)=>(records[a].due||'').localeCompare(records[b].due||''));
    return rows.filter(item=>{
      const record=records[item.id],value=status(record);
      return value==='new';
    }).map(item=>item.id);
  }
  function save(){
    for(const old of Object.keys(state.days).sort().slice(0,-8))delete state.days[old];
    let saved=true;try{localStorage.setItem(key,JSON.stringify(state));}catch{saved=false;}
    window.dispatchEvent(new CustomEvent('wordroom:plan-change'));
    return saved;
  }
  function configure(kind,limit){
    if(!['new','review'].includes(kind)||!choices.includes(Number(limit)))return;
    state.settings[kind]=Number(limit);save();
  }
  function introduce(value){
    if(value?.kind!=='new')return false;
    const saved=parse(read(keys[value.collection]));saved.cards??={};
    const pending=value.entries.filter(entry=>!entry.reviewIntroduced&&!entry.skipped&&
      (entry.started||entry.steps.some(Boolean))&&!['known','paused'].includes(status(saved.cards[entry.id])));
    if(!pending.length)return false;
    const tomorrow=new Date();tomorrow.setDate(tomorrow.getDate()+1);
    const due=[tomorrow.getFullYear(),String(tomorrow.getMonth()+1).padStart(2,'0'),String(tomorrow.getDate()).padStart(2,'0')].join('-');
    for(const entry of pending){
      const previous=saved.cards[entry.id]||{};
      saved.cards[entry.id]={...previous,first:previous.first||date(),introduced:true,status:status(saved.cards[entry.id])==='new'?'learning':status(previous),
        stage:previous.stage??-1,due:previous.due||due,reviewReason:previous.reviewReason||'introduced'};
    }
    try{localStorage.setItem(keys[value.collection],JSON.stringify(saved));}catch{return false;}
    for(const entry of pending)entry.reviewIntroduced=true;
    window.dispatchEvent(new CustomEvent('wordroom:progress'));
    return true;
  }
  function batch(kind,collection,create=false){
    if(!titles[kind]?.[collection])return null;
    const day=state.days[date()];
    let value=day?.[kind]?.[collection];
    if(!create)return value;
    state.days[date()]??={};state.days[date()][kind]??={};
    if(!value)value=state.days[date()][kind][collection]={date:date(),kind,collection,entries:[],index:0,step:0};
    const limit=Number(state.settings[kind]);
    const eligible=new Set(candidates(kind,collection));
    for(const entry of value.entries)if(!entry.started&&!entry.steps.some(Boolean)&&!eligible.has(entry.id))entry.skipped=true;
    // Keep today's selected words stable after answers change their status.
    if(value.entries.length>limit)value.entries=value.entries.slice(0,Math.max(limit,value.entries.filter(e=>e.started||e.steps.some(Boolean)||e.skipped).length));
    const used=new Set(value.entries.map(e=>e.id));
    for(const id of candidates(kind,collection)){
      if(value.entries.length>=limit)break;
      if(!used.has(id)){value.entries.push({id,steps:[null,null,null,null]});used.add(id);}
    }
    value.index=Math.min(value.index,value.entries.length);
    introduce(value);save();return value;
  }
  const complete=entry=>Boolean(entry.skipped||entry.steps.every(Boolean));
  function translationIds(value){
    if(!value)return [];
    const {records,rows}=data(value.collection),existing=new Set(rows.map(row=>row.id));
    return [...new Set(value.entries.filter(entry=>existing.has(entry.id)&&!entry.skipped&&
      (entry.started||entry.steps.some(Boolean))&&!['known','paused'].includes(status(records[entry.id]))).map(entry=>entry.id))];
  }
  function translationSummary(value){
    const ids=translationIds(value),valid=new Set(ids),pairs=value?.translation?.pairs||{};
    const done=ids.filter(id=>valid.has(pairs[id])).length;
    return {total:ids.length,done,remaining:ids.length-done,complete:!ids.length||Boolean(value?.translation?.finished&&done===ids.length)};
  }
  function summary(kind,collection){
    const value=batch(kind,collection),limit=Number(state.settings[kind]),{records,rows}=data(collection);
    const entries=value?.entries??[],used=new Set(entries.map(e=>e.id));
    const additional=Math.min(Math.max(0,limit-entries.length),candidates(kind,collection).filter(id=>!used.has(id)).length);
    const eligible=new Set(candidates(kind,collection));
    const done=entries.filter(e=>complete(e)||['known','paused'].includes(status(records[e.id]))||!e.started&&!e.steps.some(Boolean)&&!eligible.has(e.id)).length;
    const future=kind==='review'?reviewPool(collection).filter(id=>records[id]?.due>date()).length:0;
    const remaining=entries.length+additional-done,translation=translationSummary(value);
    return {total:entries.length+additional,done,remaining,available:candidates(kind,collection).length,future,limit,translation,
      translationPending:!remaining&&!translation.complete};
  }
  const api={key,keys,choices,names,titles,date,status,save,configure,batch,summary,candidates,reviewPool,complete,introduce,translationIds,translationSummary,settings:()=>({...state.settings}),reload(){state={...state,...parse(read(key))};cache.clear();}};
  window.WORDROOM_PLAN=api;
  let introduced=false;
  for(const value of Object.values(state.days[date()]?.new||{}))introduced=introduce(value)||introduced;
  if(introduced)save();
  function render(){
    const root=document.getElementById('daily-plan-groups');if(!root)return;
    const due=Object.keys(names).reduce((sum,collection)=>sum+candidates('review',collection).length,0);
    root.innerHTML=`<aside class="memory-method-guide" aria-labelledby="memory-method-heading"><div><span class="memory-method-label">Как заниматься</span><h3 id="memory-method-heading">Вспомнить. Применить. Вернуться позже.</h3></div><ol><li><strong>Начни с повтора.</strong> ${due?`На сегодня подошло записей: ${due}.`:'Сегодня обязательных повторов пока нет.'} Вспомни английский ответ до открытия карточки.</li><li><strong>Добавляй понемногу.</strong> Начни с 5–10 новых слов или фраз всего за день. Не обязательно проходить все три подборки.</li><li><strong>Запоминай в связке.</strong> Прочитай сочетание и контекст, сохрани свой пример, затем пройди упражнения.</li></ol><p>После верного ответа по памяти в другой день: <strong>1 · 3 · 7 · 14 · 30 дней</strong> до следующего повтора. Ошибка возвращает слово на сегодня. Открытый заранее ответ и упражнения сразу после карточки не увеличивают интервал. «Повторить» всегда назначает завтра.</p></aside>`+['new','review'].map(kind=>{
      const limit=state.settings[kind];
      return `<section class="daily-plan-group" aria-labelledby="plan-${kind}-title"><header class="daily-plan-heading"><div><span class="daily-plan-kicker">${kind==='new'?'Знакомство и закрепление':'Вернуться к изученному'}</span><h3 id="plan-${kind}-title">${kind==='new'?'Новые':'Повтор'}</h3></div><label class="daily-plan-limit">В каждой подборке<select data-plan-limit="${kind}" aria-label="${kind==='new'?'Количество новых':'Количество для повтора'}">${choices.map(n=>`<option value="${n}"${n===Number(limit)?' selected':''}>${n}</option>`).join('')}</select></label></header><p class="daily-plan-help">${kind==='new'?`Только ещё не изучавшиеся записи. Лимит ${limit} действует отдельно для каждой подборки: до ${Number(limit)*3} записей, если пройти все три. Без «Знаю» изученное остаётся в общем пуле повтора.`:'Сначала самые ранние назначенные повторы. Правильный английский ответ до открытия карточки увеличивает интервал, если наступил день повторения. «Не знаю» — сегодня. «Повторить» — завтра.'}</p><div class="daily-plan-grid">${Object.keys(names).map(collection=>{
        const stats=summary(kind,collection),started=stats.done>0||Boolean(batch(kind,collection)?.entries.some(e=>e.started||e.steps.some(Boolean)));
        const label=stats.remaining?(started?'Продолжить':'Начать'):stats.translationPending?'Проверить перевод':stats.total?'Результат':'Пока пусто';
        const finished=stats.total&&!stats.remaining&&!stats.translationPending;
        return `<button type="button" class="daily-plan-card${finished?' is-complete':''}" data-plan-kind="${kind}" data-plan-collection="${collection}"${stats.total?'':' disabled'}><span class="daily-plan-icon" aria-hidden="true">${collection==='words'?'Aa':collection==='phrasal'?'get up':'▧'}</span><h4>${titles[kind][collection]}</h4><span class="daily-plan-amount">${stats.remaining?stats.remaining+' к занятию':stats.translationPending?'Осталась проверка перевода':stats.total?stats.total+' пройдено':'Нет слов на сегодня'}</span><span class="daily-plan-sequence">Карточка → тест → spelling → предложение<br>В конце — сопоставление переводов</span><progress value="${stats.done}" max="${stats.total||1}" aria-label="Пройдено ${stats.done} из ${stats.total}"></progress><span class="daily-plan-footer"><span>${stats.translationPending?'Пар: '+stats.translation.done+' из '+stats.translation.total:stats.total?stats.done+' из '+stats.total:stats.future?'Запланировано позже: '+stats.future:'Всё актуально'}</span><strong>${label} ${finished?'✓':'↗'}</strong></span></button>`;
      }).join('')}</div>${kind==='review'?`<div class="review-pool"><h4>Общий пул повтора</h4><p class="daily-plan-help">Все изучаемые слова без отметки «Знаю», независимо от даты следующего повторения. Можно открыть весь пул без дневного лимита.</p><div class="review-pool-links">${Object.entries(names).map(([collection,name])=>{const size=reviewPool(collection).length;return `<button type="button" class="review-pool-link" data-review-pool="${collection}"${size?'':' disabled'}><span>${name}</span><span>${size} ↗</span></button>`;}).join('')}</div></div>`:''}</section>`;
    }).join('');
    const label=document.getElementById('plan-today-date');if(label)label.textContent=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long'}).format(new Date());
  }
  let scheduled=false;
  const schedule=()=>{if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;render();});};
  document.addEventListener('change',event=>{if(event.target.dataset.planLimit){configure(event.target.dataset.planLimit,event.target.value);}});
  document.addEventListener('click',event=>{
    const pool=event.target.closest('[data-review-pool]');
    if(pool&&!pool.disabled){window.WORDROOM_DASHBOARD_BRIDGE?.openReviewPool(pool.dataset.reviewPool);return;}
    const button=event.target.closest('[data-plan-kind][data-plan-collection]');
    if(button&&!button.disabled)window.WORDROOM_DASHBOARD_BRIDGE?.startPlan(button.dataset.planKind,button.dataset.planCollection);
  });
  for(const event of ['wordroom:progress','wordroom:plan-change'])window.addEventListener(event,schedule);
  window.addEventListener('storage',event=>{if([key,...Object.values(keys)].includes(event.key)){api.reload();schedule();}});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule();});
  api.render=render;render();
})();
