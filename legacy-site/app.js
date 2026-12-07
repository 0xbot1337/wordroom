(() => {
  "use strict";
  const basicScope = "A1-A2";
  const levels = {
    [basicScope]: ["Базовый", "Слова уровней A1 и A2"],
    B1: ["Средний", "Работа, поездки, общение"],
    B2: ["Выше среднего", "Мнения, работа, общество"]
  };
  const exerciseScopes = { [basicScope]: "A1–A2", B1: "B1", B2: "B2", all: "Все уровни" };
  const scopes = { ...exerciseScopes, "only-A1": "Только A1", "only-A2": "Только A2" };
  const exerciseScope = scope => Object.hasOwn(exerciseScopes, scope) ? scope : basicScope;
  const scopeLevels = { [basicScope]: ["A1", "A2"], "only-A1": ["A1"], "only-A2": ["A2"] };
  const previousScopes = { A1: basicScope, A2: basicScope, bridge: "B1" };
  const names = { home: "Сегодня", cards: "Карточки", tests: "Тесты", spelling: "Spelling", sentences: "Предложения", library: "Словарь", favorites: "Избранное", difficult: "Трудные" };
  const sections = Object.keys(names);
  const labels = { [basicScope]: "violet", A1: "violet", A2: "violet", B1: "green", B2: "peach" };
  const statuses = { new: "Новое", learning: "Учу", review: "Повторяю", known: "Знаю", paused: "Отложено" };
  const ratings = { again: "Не знаю", hard: "Повторить" };
  const lists = { all: "Все", review: "Пул повтора", favorites: "Избранное", difficult: "Трудные" };
  const noteFields = { association: "Моя ассоциация", memory: "Как запомнить", personalExample: "Мой пример из жизни", source: "Где встретил" };
  const lexicalLists = { collocations: "Коллокации", synonyms: "Синонимы", antonyms: "Антонимы", family: "Однокоренные слова" };
  const grammarChoices = { "": "Выбери вариант", "Разделяемый": "Разделяемый", "Неразделяемый": "Неразделяемый", "Без прямого дополнения": "Без прямого дополнения", "Зависит от значения": "Зависит от значения" };
  const libraryViews = { library: "all", favorites: "favorites", difficult: "difficult" };
  const searchFields = { all: "Везде", word: "Слово", translation: "Перевод", example: "Пример", note: "Заметка", tag: "Тег" };
  const registers = ["formal", "informal", "slang", "BrE", "AmE"];
  const lexicon = window.WORDROOM_LEXICON ?? {};
  const phraseNotes = window.WORDROOM_PHRASE_NOTES ?? {};
  const wordCounts = { 10: "10", 20: "20", 30: "30", 40: "40", 50: "50", 100: "100" };
  const key = "wordroom-progress-v1";
  const phraseKey = "wordroom-phrasal-progress-v1";
  const phraseData = window.WORDROOM_PHRASAL ?? { groups: { particles: {}, verbs: {} }, entries: [] };
  const imageData = window.WORDROOM_IMAGE_MATERIALS ?? { entries: [], decks: [], categories: {}, comparisons: [], corrections: {} };
  const imageDecks = Object.fromEntries(imageData.decks.map(deck => [deck.id, deck]));
  const imageCategories = Object.fromEntries([...new Set(imageData.decks.map(deck => deck.category))].map(topic => ["category:" + topic, topic]));
  const phraseGroups = { ...phraseData.groups.particles, ...phraseData.groups.verbs };
  const collectionNames = { words: "Слова", phrasal: "Фразовые глаголы", images: "С картинок" };
  let collection = "words";
  let words;
  let byId;
  let byHead;
  const isPhrasal = () => collection === "phrasal";
  const isImage = () => collection === "images";
  const storageKey = () => isImage() ? "wordroom-image-progress-v1" : isPhrasal() ? phraseKey : key;
  const levelLabel = () => isImage() ? "Подборка" : isPhrasal() ? "Группа" : "Уровень";
  const ownDeck = () => isPhrasal() ? "Мои фразовые глаголы" : "Мои слова";
  const scopeName = scope => {
    if (scope === "custom") return ownDeck();
    if (isImage()) return imageDecks[scope]?.title ?? imageCategories[scope] ?? "Все материалы";
    return isPhrasal() ? (phraseGroups[scope]?.[0] ?? "Все глаголы") : scopes[scope];
  };
  const pageSize = 40;
  const $ = id => document.getElementById(id);
  const content = $("content");
  const number = new Intl.NumberFormat("ru-RU");
  const count = n => number.format(n);
  const escape = value => String(value ?? "").replace(/[&<>"']/g, symbol =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[symbol]);
  const norm = value => String(value).normalize("NFC").trim().toLowerCase()
    .replaceAll("ё", "е").replace(/[’‘]/g, "'").replace(/\s+/g, " ");

  function dateKey(date = new Date()) {
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map(number => String(number).padStart(2, "0")).join("-");
  }

  function after(days) {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return dateKey(date);
  }

  let storageProblem = false;
  function readProgress() {
    const defaults = { cards: {}, details: {}, custom: [], level: isImage() || isPhrasal() ? "all" : basicScope, limit: 10, quizSize: 10, dailyTag: "" };
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey()));
      if (saved?.cards && typeof saved.cards === "object") {
        const level = saved.level === "custom" ? "custom" : isImage() ?
          (Object.hasOwn(imageDecks, saved.level) || Object.hasOwn(imageCategories, saved.level) ? saved.level : "all") : isPhrasal() ? (Object.hasOwn(phraseGroups, saved.level) ? saved.level : "all") :
          exerciseScope(previousScopes[saved.level] ?? saved.level);
        const limit = Object.hasOwn(wordCounts, saved.limit) ? Number(saved.limit) : defaults.limit;
        const quizSize = Object.hasOwn(wordCounts, saved.quizSize) ? Number(saved.quizSize) : defaults.quizSize;
        return { ...defaults, ...saved, level, limit, quizSize, details: saved.details ?? {},
          custom: Array.isArray(saved.custom) ? saved.custom : [] };
      }
    } catch {
      storageProblem = true;
    }
    return defaults;
  }

  let progress = readProgress();
  rebuildCollection();
  let view = "home";
  let displayedDay = "";
  let noticeTimer;
  let cardsScope = progress.level;
  let cardsDirection = "en";
  let cardsList = "all";
  let cardsTag = "";
  let quizScope = progress.level;
  let quizType = "choice";
  let quizPool = "all";
  let quizList = "all";
  let quizTag = "";
  const clozeCache = new Map();
  let libraryScope = "all";
  let libraryStatus = "all";
  let libraryQuery = "";
  let libraryField = "all";
  let libraryList = "all";
  let libraryTag = "";
  let libraryRegister = "";
  let libraryPage = 1;

  let planSession=null,planPrepared='';
  const planModes=['cards','tests','spelling','sentences'];
  const planStepNames=['Карточка','Тест','Spelling','Предложение'];
  const planModel=()=>window.WORDROOM_PLAN;
  const planEntry=()=>planSession?.entries[planSession.index];
  function openPlanSession(kind,nextCollection=collection){
    planSession=null;planPrepared='';
    openCollection(nextCollection);
    progress=readProgress();rebuildCollection();
    planSession=planModel().batch(kind,collection,true);
    if(!planSession)return;
    progress=readProgress();rebuildCollection();
    const unfinished=planSession.entries.findIndex(entry=>!planModel().complete(entry)&&canStudy(entry.id));
    if(unfinished<0)planSession.index=planSession.entries.length;
    else if(!planEntry()||planModel().complete(planEntry())||!canStudy(planEntry().id)){
      planSession.index=unfinished;
      planSession.step=planEntry().steps.findIndex(answer=>!answer);
    }
    cardsDirection='en';quizType='choice';
    preparePlan();render();
    $('main').focus({preventScroll:true});
  }
  function preparePlan(){
    if(!planSession)return;
    if(planSession.date!==dateKey()){planSession=null;planPrepared='';view='home';return;}
    while(planEntry()&&(planEntry().skipped||!byId.has(planEntry().id)||!canStudy(planEntry().id))){planEntry().skipped=true;planSession.index++;planSession.step=0;planModel().save();}
    const entry=planEntry();
    view=planModes[planSession.step]||'cards';
    if(!entry){cards=quiz=null;view=planModel().translationIds(planSession).length?'tests':'cards';return;}
    const current=[planSession.date,collection,planSession.kind,entry.id,planSession.step].join(':');
    if(current===planPrepared)return;
    planPrepared=current;
    if(planSession.step===0){
      const rated=Boolean(entry.steps[0]&&!entry.steps[0].skipped&&entry.steps[0].value!=='recall');
      cards={entries:[{id:entry.id,rated}],index:0,mode:'daily',total:1,assessed:new Set(rated?[entry.id]:[]),known:0,attempts:new Map(),turned:Boolean(entry.recall?.turned)};quiz=null;
    }else{
      const word=byId.get(entry.id);
      const question=makeQuestion(word,words);
      if(planSession.step===1){
        entry.choices??=question.choices;question.choices=entry.choices;
      }
      if(planSession.step===3&&!question.exercise){
        const sample={en:`The English word for «${word.ru}» is “${word.en}”.`,ru:`По-английски «${word.ru}» — «${word.en}».`};
        question.exercise={parts:[`The English word for «${word.ru}» is “`,'”.'],answer:word.en,sample};
      }
      const saved=entry.steps[planSession.step];
      question.answer=saved&&!saved.skipped?saved:undefined;
      question.draft=entry.drafts?.[planSession.step]??'';
      quiz={questions:[question],index:0};cards=null;
    }
  }
  function planPage(){
    const batch=planSession,entry=planEntry(),done=batch.entries.filter(planModel().complete).length;
    const title=planModel().titles[batch.kind][collection];
    const skipped=batch.entries.reduce((total,item)=>total+item.steps.filter(step=>step?.skipped).length,0);
    if(!entry)return translationPage(title,done,skipped);
    const nextText=batch.step===3?(batch.index+1===batch.entries.length?'К проверке перевода →':'Следующее слово →'):'Далее: '+planStepNames[batch.step+1].toLowerCase()+' →';
    let body=batch.step===0?cardsPage():testsPage();
    if(batch.step>0)body=body.replace(/<div class="inline-actions pager"[^>]*>[\s\S]*?<\/div>/g,'');
    body=body.replace(/<h1 class="view-title">[\s\S]*?<\/h1><p class="muted view-desc">[\s\S]*?<\/p>/,'');
    body=body.replace(batch.step===0?/<div class="session-head">[\s\S]*?<\/div>\s*<\/div>/:/<div class="session-head">[\s\S]*?<\/div>/,'');
    body=body.replace(/<progress class="session-bar"[^>]*><\/progress>/,'');
    const guidance=batch.kind==='new'?'Сначала вспомни перевод, затем переверни карточку. «Далее: тест» продолжит изучение. «Знаю» исключает слово из занятия.':'Сначала вспомни английский ответ без подсказки: успешная проверка в другой день увеличивает интервал. «Не знаю» — в конец очереди, «Повторить» — завтра, «Знаю» — исключить.';
    return `<div class="plan-session"><header class="plan-session-header"><div class="plan-session-heading"><h1>${escape(title)}</h1>${button('← К плану','plan-home','quiet')}</div><p class="plan-session-kicker">Слово ${batch.index+1} из ${batch.entries.length} · этап ${batch.step+1} из 4</p><div class="plan-session-steps" aria-label="Этапы изучения слова">${planStepNames.map((label,i)=>`<span${i===batch.step?' class="active" aria-current="step"':entry.steps[i]&&!entry.steps[i].skipped?' class="done"':''}${entry.steps[i]?.skipped?' title="Этап пропущен"':''}>${entry.steps[i]?.skipped?'— ':entry.steps[i]?'✓ ':''}${i+1}. ${label}</span>`).join('')}</div><progress value="${batch.index*4+batch.step}" max="${batch.entries.length*4}" aria-label="Ход занятия"></progress></header>${body}${batch.step===0?`<p class="plan-session-guidance">${guidance}</p>`:`<nav class="plan-session-nav" aria-label="Шаги занятия">${button('← Назад','plan-prev','quiet')}${button(nextText,'plan-next','primary')}</nav>`}</div>`;
  }
  function movePlan(delta){
    if(!planSession)return;
    const entry=planEntry();
    if(delta>0&&!entry)return;
    if(delta<0&&planSession.index===0&&planSession.step===0)return leavePlan();
    if(entry&&planSession.step>0&&quiz?.questions[0]?.draft!==undefined){
      entry.drafts??=[];entry.drafts[planSession.step]=quiz.questions[0].draft;
    }
    if(delta>0&&entry){
      entry.started=true;
      if(!entry.steps[planSession.step])entry.steps[planSession.step]=planSession.step===0&&entry.recall?.answer?{...entry.recall.answer,value:'recall'}:{skipped:true};
      if(planModel().introduce(planSession))progress=readProgress();
    }
    window.WORDROOM_SPEECH?.stop();
    if(delta<0){
      if(planSession.step>0)planSession.step--;
      else if(planSession.index>0){planSession.index--;while(planSession.index>0&&planEntry().skipped)planSession.index--;planSession.step=3;}
    }else if(planSession.step<3)planSession.step++;
    else {planSession.index++;planSession.step=0;}
    planPrepared='';planModel().save();render();
    ($('write-answer')||$('flash')||$('main')).focus({preventScroll:true});
  }
  function ratePlan(action){
    const entry=planEntry();if(!entry||(action!=='master'&&entry.steps[0]&&!entry.steps[0].skipped&&entry.steps[0].value!=='recall'))return;
    saveCard(entry.id,action,planSession.kind==='new');
    entry.started=true;
    entry.steps[0]={value:action,correct:action!=='again'};
    if(action==='master'){entry.skipped=true;planSession.index++;planSession.step=0;}
    else if(action==='again'&&planSession.kind!=='new'){
      entry.steps[0]=null;
      planSession.entries.splice(planSession.index,1);
      planSession.entries.push(entry);
      planSession.step=0;
    }
    else planSession.step=1;
    if(planModel().introduce(planSession))progress=readProgress();
    planPrepared='';planModel().save();render();
    ($('write-answer')||$('main')).focus({preventScroll:true});
  }
  function knowPlanWord(){
    const entry=planEntry();if(!entry)return;
    saveCard(entry.id,'master');entry.skipped=true;
    planSession.index++;planSession.step=0;planPrepared='';planModel().save();render();
  }
  function leavePlan(){planSession=null;planPrepared='';window.WORDROOM_DASHBOARD_BRIDGE?.home();}

  function translationState(){
    const ids=planModel().translationIds(planSession).filter(id=>byId.has(id));
    let state=planSession.translation,changed=false;
    if(!state||state.version!==1){
      state=planSession.translation={version:1,ids:shuffle(ids),pairs:{},right:[],round:0,mistakes:0,finished:false,selected:null,feedback:null};changed=true;
    }
    const valid=new Set(ids),added=ids.filter(id=>!state.ids.includes(id));
    if(added.length||state.ids.some(id=>!valid.has(id))){
      state.ids=[...state.ids.filter(id=>valid.has(id)),...shuffle(added)];
      state.pairs=Object.fromEntries(Object.entries(state.pairs).filter(([en,ru])=>valid.has(en)&&valid.has(ru)));
      state.right=[];state.round=0;state.selected=state.feedback=null;
      if(added.length)state.finished=false;
      changed=true;
    }
    const maxRound=Math.max(0,Math.ceil(state.ids.length/5)-1);
    state.round=Math.min(maxRound,Math.max(0,state.round));
    const left=state.ids.slice(state.round*5,state.round*5+5);
    if(!state.right[state.round]){
      let right=shuffle(left);
      if(right.length>1&&right.every((id,i)=>id===left[i]))right=[...right.slice(1),right[0]];
      state.right[state.round]=right;changed=true;
    }
    if(changed)planModel().save();
    return state;
  }
  function translationPage(title,done,skipped){
    const state=translationState(),total=state.ids.length,matched=Object.keys(state.pairs).length;
    const header=`<header class="plan-session-header"><div class="plan-session-heading"><h1>${escape(title)}</h1>${button('← К плану','plan-home','quiet')}</div><p class="plan-session-kicker">${total?`Итоговая проверка перевода · пары ${matched} из ${total}`:planSession.entries.length?'Занятие завершено':'На сегодня пока пусто'}</p>${total?`<progress value="${matched}" max="${total}" aria-label="Правильно сопоставлено ${matched} из ${total} пар"></progress>`:''}</header>`;
    if(!total)return `<section class="plan-translation">${header}${empty(planSession.entries.length?'Подборка на сегодня пройдена':'На сегодня пока пусто',planSession.entries.length?'Все доступные упражнения завершены. Слова со статусом «Знаю» или «Отложено» не включаются в проверку.':'Подходящих слов для этой подборки пока нет.',button('← К плану','plan-home','primary'))}</section>`;
    if(state.finished&&matched===total)return `<section class="plan-translation">${header}<div class="panel translation-result"><span class="translation-result-icon" aria-hidden="true">✓</span><h2>Проверка перевода пройдена</h2><p>Все ${count(total)} пар сопоставлены правильно. Ошибок в процессе: ${count(state.mistakes)}.</p><p class="muted">Упражнения: ${count(done)} из ${count(planSession.entries.length)}.${skipped?` Пропущено этапов: ${count(skipped)}; они не засчитываются как правильные ответы.`:''} Слова остаются в общем пуле повтора, пока не отмечены «Знаю».</p><details><summary>Все слова этой подборки</summary><dl class="translation-results">${state.ids.map(id=>`<div><dt lang="en">${escape(byId.get(id).en)}</dt><dd>${escape(byId.get(id).ru)}</dd></div>`).join('')}</dl></details></div><nav class="plan-session-nav" aria-label="После проверки перевода">${button('← Назад','plan-prev','quiet')}${button('К плану →','plan-home','primary')}</nav></section>`;
    const left=state.ids.slice(state.round*5,state.round*5+5),roundDone=left.every(id=>state.pairs[id]);
    const used=new Set(Object.values(state.pairs));
    const choice=(id,side)=>{
      const word=byId.get(id),correct=side==='en'?Boolean(state.pairs[id]):used.has(id);
      const selected=state.selected?.side===side&&state.selected.id===id;
      const wrong=state.feedback?.correct===false&&(side==='en'?state.feedback.en===id:state.feedback.ru===id);
      return `<button type="button" class="btn translation-choice${correct?' is-matched':''}${selected?' is-selected':''}${wrong?' is-error':''}" data-action="translation-pick" data-side="${side}" data-value="${escape(id)}" aria-pressed="${selected}"${correct?' disabled':''}><span class="translation-mark" aria-hidden="true">${correct?'✓':selected?'●':'○'}</span><span lang="${side==='en'?'en':'ru'}">${escape(side==='en'?word.en:word.ru)}</span></button>`;
    };
    const message=state.feedback?(state.feedback.correct?'Верно! Пара найдена.':'Эти слова не пара. Попробуй ещё раз.'): 'Выбери слово и его перевод. Можно начинать с любой колонки.';
    return `<section class="plan-translation">${header}<div class="panel translation-panel"><div class="translation-intro"><h2>Сопоставь слова и переводы</h2><span class="muted">Раунд ${state.round+1} из ${Math.ceil(total/5)}</span></div><p class="muted">Здесь только слова из этой сегодняшней подборки. Чтобы завершить проверку, найди все пары. Отмеченные «Знаю» слова исключены.</p><div class="translation-columns"><section aria-labelledby="translation-en-title"><h3 id="translation-en-title">Английский</h3><div class="translation-list">${left.map(id=>choice(id,'en')).join('')}</div></section><section aria-labelledby="translation-ru-title"><h3 id="translation-ru-title">Русский перевод</h3><div class="translation-list">${state.right[state.round].map(id=>choice(id,'ru')).join('')}</div></section></div><p class="translation-feedback${state.feedback?state.feedback.correct?' is-correct':' is-error':''}" role="status" aria-live="polite">${message}</p><nav class="plan-session-nav" aria-label="Раунды проверки перевода">${button('← Назад','translation-back','quiet')}${button(state.round+1===Math.ceil(total/5)?'Завершить проверку ✓':'Следующие пары →','translation-next','primary','',!roundDone)}</nav></div></section>`;
  }
  function pickTranslation(side,id){
    if(!planSession||planEntry()||!['en','ru'].includes(side))return;
    const state=translationState(),round=state.ids.slice(state.round*5,state.round*5+5);
    if(state.finished||!round.includes(id)||(side==='en'?state.pairs[id]:Object.values(state.pairs).includes(id)))return;
    if(!state.selected||state.selected.side===side){
      state.selected=state.selected?.side===side&&state.selected.id===id?null:{side,id};state.feedback=null;
    }else{
      const en=side==='en'?id:state.selected.id,ru=side==='ru'?id:state.selected.id;
      const english=byId.get(en),translation=byId.get(ru);
      const correct=en===ru||norm(english.ru)===norm(translation.ru)||norm(english.en)===norm(translation.en);
      state.selected=null;state.feedback={correct,en,ru};
      if(correct)state.pairs[en]=ru;
      else state.mistakes++;
      saveCard(en,correct?'correct':'again',planSession.kind==='new');
    }
    planModel().save();render();
    if(Object.keys(state.pairs).length&&round.every(id=>state.pairs[id]))content.querySelector('[data-action="translation-next"]')?.focus({preventScroll:true});
    else{
      const controls=[...content.querySelectorAll('[data-action="translation-pick"]')];
      (controls.find(control=>!control.disabled&&control.dataset.side===side&&control.dataset.value===id)||controls.find(control=>!control.disabled))?.focus({preventScroll:true});
    }
  }
  function moveTranslation(delta){
    if(!planSession||planEntry())return;
    const state=translationState(),round=state.ids.slice(state.round*5,state.round*5+5);
    if(delta<0&&state.round===0)return movePlan(-1);
    if(delta>0){
      if(!round.every(id=>state.pairs[id]))return;
      if((state.round+1)*5>=state.ids.length)state.finished=true;
      else state.round++;
    }else state.round--;
    state.selected=state.feedback=null;planModel().save();render();$('main').focus({preventScroll:true});
  }

  let cards = null;
  let quiz = null;
  let deckView = "particles";
  let imageTopic = "all";
  const inLibrary = () => Object.hasOwn(libraryViews, view);

  const record = id => progress.cards[id];
  const details = id => progress.details[id] ?? {};
  const wordStatus = id => {
    const card = record(id);
    return card?.status ?? (card?.mastered ? "known" : !card ? "new" : card.stage < 0 ? "learning" : "review");
  };
  const mastered = id => wordStatus(id) === "known";
  const canStudy = id => !["known", "paused"].includes(wordStatus(id));
  const active = deck => deck.filter(word => canStudy(word.id));
  const matchesScope = (word, scope) => scope === "all" || (scope === "custom" && word.custom) ||
    (isImage() ? scope.startsWith("category:") ? word.tags?.includes(scope.slice(9)) : word.groups?.includes(scope) :
      isPhrasal() ? word.groups.includes(scope) : (scopeLevels[scope]?.includes(word.level) ?? (word.level === scope)));
  const inScope = scope => words.filter(word => matchesScope(word, scope));
  const isDue = (word, today = dateKey()) => wordStatus(word.id) !== "new" && Boolean(record(word.id)?.due && record(word.id).due <= today);
  const mistakeCount = id => record(id)?.mistakes ?? 0;
  const wordTags = word => [...new Set([...(word.topic ? [word.topic] : []), ...(word.tags ?? []), ...(details(word.id).tags ?? [])])];
  const matchesTag = (word, value) => !value || wordTags(word).some(tag => norm(tag) === norm(value));
  const matchesList = (word, value) => value === "all" || (value === "review" ? ['learning','review'].includes(wordStatus(word.id)) : value === "favorites" ? details(word.id).favorite : mistakeCount(word.id) > 0);
  const difficultyOrder = (a, b) => mistakeCount(b.id) - mistakeCount(a.id) ||
    mistakeCount(b.id) / (record(b.id)?.attempts || 1) - mistakeCount(a.id) / (record(a.id)?.attempts || 1) || a.en.localeCompare(b.en, "en");

  function rebuildCollection() {
    const original = isImage() ? imageData.entries : isPhrasal() ? phraseData.entries : window.WORDROOM_WORDS;
    words = [...original.map(word => lexicon[word.id]?.editorial ? { ...word, ...lexicon[word.id].editorial } : word), ...progress.custom];
    byId = new Map(words.map(word => [word.id, word]));
    byHead = new Map();
    for (const word of words) if (!byHead.has(norm(word.en))) byHead.set(norm(word.en), word);
  }

  function store() {
    try {
      localStorage.setItem(storageKey(), JSON.stringify(progress));
      storageProblem = false;
    } catch {
      storageProblem = true;
    }
    if (typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") window.dispatchEvent(new CustomEvent("wordroom:progress"));
  }

  function toast(text) {
    clearTimeout(noticeTimer);
    $("notice").textContent = text + (storageProblem ? " Прогресс не сохраняется в этом браузере." : "");
    noticeTimer = setTimeout(() => { $("notice").textContent = ""; }, 4000);
  }

  function dailyPlan() {
    const today = dateKey();
    const deck = inScope(progress.level).filter(word => matchesTag(word, progress.dailyTag));
    const started = deck.filter(word => record(word.id)?.first === today && record(word.id).introduced).length;
    const available = active(deck);
    const due = available.filter(word => isDue(word, today))
      .sort((a, b) => record(a.id).due.localeCompare(record(b.id).due));
    const fresh = available.filter(word => wordStatus(word.id) === "new").slice(0, Math.max(0, progress.limit - started));
    return { due, fresh };
  }

  function saveCard(id, action, fromDaily = false, assessment = {}) {
    const previous = record(id);
    const first = previous?.first || dateKey();
    const stage = previous?.stage ?? -1;
    const next = { ...previous, first, introduced: Boolean(previous?.introduced || (wordStatus(id) === "new" && fromDaily)), stage };
    delete next.mastered;
    if (Object.hasOwn(ratings, action) || action === "correct") next.attempts = (previous?.attempts ?? 0) + 1;
    if (action === "again") next.mistakes = mistakeCount(id) + 1;
    if(action==="again"||action==="hard")next.reviewReason=action;
    if(action==="master")delete next.reviewReason;
    if (action === "master") {
      next.status = "known";
      delete next.due;
    } else if (action === "correct") {
      next.status = wordStatus(id) === "new" ? "learning" : wordStatus(id);
      next.due ??= after(1);
    } else if (action === "again") {
      next.status = "learning";
      next.stage = -1;
      next.due = dateKey();
    } else if (action === "hard") {
      next.status = "review";
      next.stage = Math.max(0, stage);
      next.due = after(1);
    }
    Object.assign(next,window.WORDROOM_MEMORY.schedule(previous,action,assessment));
    progress.cards[id] = next;
    store();
  }

  function setWordStatus(id, status) {
    if (!byId.has(id) || !Object.hasOwn(statuses, status) || status === wordStatus(id)) return;
    const next = { ...record(id), status };
    delete next.mastered;
    if (status === "new") {
      delete next.first;
      delete next.introduced;
      delete next.due;
      next.stage = -1;
    } else if (status === "known" || status === "paused") {
      delete next.due;
    } else {
      next.first ??= dateKey();
      next.stage = status === "learning" ? -1 : Math.max(0, next.stage ?? 0);
      next.due = dateKey();
    }
    progress.cards[id] = next;
    store();
  }

  function go(destination, focus = true) {
    planSession=null;planPrepared="";
    view = destination;
    if (inLibrary()) libraryList = libraryViews[view];
    render();
    if (focus) {
      $("main").focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }

  function openCollection(next) {
    planSession=null;planPrepared="";
    if (next === collection || !Object.hasOwn(collectionNames, next)) return;
    window.WORDROOM_SPEECH?.stop();
    collection = next;
    storageProblem = false;
    progress = readProgress();
    rebuildCollection();
    cards = quiz = null;
    cardsScope = quizScope = progress.level;
    cardsDirection = "en";
    cardsList = quizList = libraryList = "all";
    cardsTag = quizTag = libraryTag = libraryRegister = "";
    quizType = "choice";
    quizPool = libraryScope = libraryStatus = "all";
    libraryQuery = "";
    libraryField = "all";
    libraryPage = 1;
    clearTimeout(noticeTimer);
    $("notice").textContent = "";
    go("home", false);
    window.scrollTo(0, 0);
  }

  const button = (label, action, extra = "", value = "", disabled = false) =>
    `<button type="button" class="btn ${extra}" data-action="${action}"${value ? ` data-value="${escape(value)}"` : ""}${disabled ? " disabled" : ""}>${label}</button>`;
  const pager = (action, label, canGoBack, canGoForward = true, nextLabel = "Вперёд →") =>
    `<div class="inline-actions pager" role="group" aria-label="${label}">
      ${button("← Назад", action, "quiet", "-1", !canGoBack)}
      ${button(nextLabel, action, "quiet", "1", !canGoForward)}
    </div>`;
  const options = (choices, selected) => Object.entries(choices).map(([value, label]) =>
    `<option value="${escape(value)}"${value === String(selected) ? " selected" : ""}>${escape(label)}</option>`).join("");
  const scopeOptions = (selected, full = false) => isImage() ?
    options({ all: "Все материалы", custom: ownDeck() }, selected) + `<optgroup label="По теме">${options(imageCategories, selected)}</optgroup>` +
    `<optgroup label="По исходной картинке">${options(Object.fromEntries(imageData.decks.map(deck => [deck.id, deck.title])), selected)}</optgroup>` : isPhrasal() ?
    options({ all: "Все глаголы", custom: ownDeck() }, selected) +
    Object.entries({ particles: "По частице", verbs: "По главному глаголу" }).map(([key, label]) =>
      `<optgroup label="${label}">${options(Object.fromEntries(Object.entries(phraseData.groups[key]).map(([id, group]) => [id, group[0]])), selected)}</optgroup>`).join("") :
    options({ ...(full ? scopes : exerciseScopes), custom: ownDeck() }, selected);
  const tagOptions = selected => options({ "": "Все теги", ...Object.fromEntries([...new Set(words.flatMap(wordTags))]
    .sort((a, b) => a.localeCompare(b, "ru")).map(tag => [tag, tag])) }, selected);
  const listFields = (prefix, list, selectedTag) => `<label>Список<select id="${prefix}-list">${options(lists, list)}</select></label>
    <label>Тег<select id="${prefix}-tag">${tagOptions(selectedTag)}</select></label>`;
  const tag = level => `<span class="tag ${labels[level]}">${scopes[level] ?? level}</span>`;
  const phraseTag = label => `<span class="tag violet">${escape(label)}</span>`;
  const entryTag = word => isImage() ? phraseTag(word.tags?.[0] ?? "Моя карточка") : isPhrasal() ? phraseTag(phraseGroups[word.groups[0]]?.[0] ?? "Фразовый глагол") : tag(word.level);
  const heading = (title, subtitle) => `<h1 class="view-title">${title}</h1><p class="muted view-desc">${subtitle}</p>`;
  const empty = (title, body, buttons) => `<div class="panel empty"><h2>${title}</h2><p class="muted">${body}</p><div class="inline-actions">${buttons}</div></div>`;

  function render() {
    preparePlan();
    const known = words.filter(word => mastered(word.id)).length;
    $("mastered-count").textContent = count(known);
    $("total-count").textContent = `из ${count(words.length)}`;
    const progressLabel = isPhrasal() ? "глаголов отмечено выученными" : "слов отмечено выученными";
    $("mastered-label").textContent = progressLabel;
    $("all-progress").max = words.length || 1;
    $("all-progress").value = known;
    $("all-progress").setAttribute("aria-label", progressLabel);
    displayedDay = dateKey();
    $("date-label").textContent = new Intl.DateTimeFormat("ru-RU", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
    $("breadcrumb").textContent = `${collectionNames[collection]} / ${names[view]}`;
    const sectionIndex = sections.indexOf(view);
    $("section-prev").disabled = sectionIndex === 0;
    $("section-next").disabled = sectionIndex === sections.length - 1;
    for (const nav of document.querySelectorAll(".collection-nav button")) {
      nav.setAttribute("aria-pressed", String(nav.dataset.collection === collection));
    }
    for (const nav of document.querySelectorAll(".practice-nav button")) {
      if (nav.dataset.view === view) nav.setAttribute("aria-current", "page");
      else nav.removeAttribute("aria-current");
    }
    const pages = { home: homePage, cards: cardsPage, tests: testsPage, spelling: testsPage, sentences: testsPage,
      library: libraryView, favorites: libraryView, difficult: libraryView };
    content.innerHTML = planSession ? planPage() : pages[view]();
    if (inLibrary()) renderLibrary();
    announceStudy();
  }

  function homePage() {
    const fresh=planModel().summary('new',collection),repeat=planModel().summary('review',collection);
    const label=(stats,name)=>stats.remaining?name+' · '+stats.remaining:stats.translationPending?name+' · проверить перевод':name+' · результат';
    return `<section class="hero"><div class="hero-copy"><span class="kicker">Твоя ежедневная практика</span><h1>${collectionNames[collection]}</h1><p>Карточка → тест → spelling → предложение для каждого слова. В конце — сопоставление всех переводов.</p><div class="inline-actions">${button(label(fresh,'Новые'),'plan-new','primary','',!fresh.total)}${button(label(repeat,'Повтор'),'plan-review','quiet','',!repeat.total)}${button('＋ Добавить слово','add-word','quiet')}</div></div></section><section class="plan-mini"><h2>План на сегодня</h2><p class="muted">Новые: ${fresh.done} из ${fresh.total} пройдено. Повтор: ${repeat.done} из ${repeat.total} пройдено.</p><p class="muted">Количество настраивается отдельно для новых и повторения на главной странице и применяется к каждой из трёх подборок. Изучаемые новые слова остаются в общем пуле повтора, пока не отмечены «Знаю».</p>${button('← К общему плану','plan-home','quiet')}</section>${homeDecks()}`;
  }

  function homeDecks() {
    if (isImage()) return imageHome();
    const decks = isPhrasal() ? phraseData.groups[deckView] : levels;
    return `<section class="section" aria-labelledby="levels-title">
      <div class="section-head"><h2 id="levels-title">${isPhrasal() ? "Колоды глаголов" : "Колоды по уровням"}</h2><span class="muted">${count(words.length)} ${isPhrasal() ? "глаголов" : "слов и выражений"}</span></div>
      ${isPhrasal() ? `<div class="inline-actions deck-views" role="group" aria-label="Группировка колод">
        ${Object.entries({ particles: "По частице", verbs: "По главному глаголу" }).map(([value, label]) =>
          `<button type="button" class="btn quiet deck-view" data-action="deck-view" data-value="${value}" aria-pressed="${value === deckView}">${label}</button>`).join("")}
      </div>` : ""}
      <div class="levels">${Object.entries(decks).map(([level, [title, description]]) => {
        const deck = inScope(level);
        const learnt = deck.filter(word => mastered(word.id)).length;
        return `<button type="button" class="level-card" data-action="open-deck" data-value="${escape(level)}">
          ${isPhrasal() ? "" : tag(level)}<span class="level-arrow" aria-hidden="true">↗</span><h3>${escape(title)}</h3>
          ${description ? `<p class="muted">${escape(description)}</p>` : ""}
          <progress value="${learnt}" max="${deck.length || 1}" aria-label="Выучено ${count(learnt)} из ${count(deck.length)}"></progress>
          <p class="muted">${count(learnt)} из ${count(deck.length)}</p></button>`;
      }).join("")}</div>
    </section>`;
  }

  function stat(symbol, color, value, label) {
    return `<div class="stat"><span class="stat-icon ${color}" aria-hidden="true">${symbol}</span><div><strong>${count(value)}</strong><small>${label}</small></div></div>`;
  }

  function imageHome() {
    const decks = imageData.decks.filter(deck => imageTopic === "all" || deck.category === imageTopic);
    return `<section class="section" aria-labelledby="images-title">
      <div class="section-head"><h2 id="images-title">Твои подборки с картинок</h2><span class="muted">22 картинки · ${count(imageData.entries.length)} уникальных слов и выражений</span></div>
      <div class="panel image-intro"><p>Начни с одной темы и 10 новых карточек в день. Произнеси фразу вслух, прочитай оба примера и придумай свой. Затем проверь себя в Spelling и предложениях.</p>
        <p class="muted">Одинаковые выражения в этих подборках имеют общий прогресс. В исходниках есть редкие слова и неточные пары; пояснения помогают различать значения. Подборки не привязаны к уровню CEFR.</p>
        <label>Тема<select id="image-topic">${options({ all: "Все темы", ...Object.fromEntries(Object.values(imageCategories).map(topic => [topic, topic])) }, imageTopic)}</select></label>
      </div>
      <div class="image-decks">${decks.map(deck => {
        const entries = inScope(deck.id);
        const learnt = entries.filter(word => mastered(word.id)).length;
        const notes = imageData.corrections[deck.id.slice(6)] ?? [];
        return `<article class="panel image-deck"><span class="kicker">${escape(deck.category)}</span><h3>${escape(deck.title)}</h3>
          <p class="muted">${count(entries.length)} слов и выражений · выучено ${count(learnt)}</p>
          <progress value="${learnt}" max="${entries.length || 1}" aria-label="Выучено ${learnt} из ${entries.length}"></progress>
          <div class="inline-actions">${button("Карточки", "open-deck", "primary", deck.id)}${button("Тест", "image-quiz", "quiet", deck.id)}${button("Список", "image-library", "quiet", deck.id)}</div>
          ${notes.length ? `<details class="source-notes"><summary>Что важно учесть</summary><ul>${notes.map(note => `<li>${escape(note)}</li>`).join("")}</ul></details>` : ""}
          <details class="source-image"><summary>Оригинальная картинка</summary><a href="photos/${escape(deck.image)}" target="_blank" rel="noopener"><img src="photos/${escape(deck.image)}" alt="Исходная подборка: ${escape(deck.title)}" loading="lazy"></a></details>
        </article>`;
      }).join("")}</div>
    </section>`;
  }

  function imageComparisons(word) {
    if (!isImage() || !word.comparisons?.length) return "";
    const rows = word.comparisons.map(index => imageData.comparisons[index]);
    const row = comparison => `<div class="image-comparison"><span class="muted">${escape(imageDecks["photo:" + comparison.source]?.title)}</span>
      <dl class="sense-grid">${comparison.members.map(id => byId.get(id)).filter(Boolean).map(entry => `<div><dt lang="en">${linkedWord(entry.en)}</dt><dd>${escape(entry.ru)}</dd></div>`).join("")}</dl></div>`;
    return `<section class="lex-block panel"><h3>Сравни слова из подборки</h3><p class="muted">Смотри на значение и контекст: близкие слова могут различаться по употреблению и части речи.</p>
      ${rows.slice(0, 3).map(row).join("")}${rows.length > 3 ? `<details><summary>Ещё сравнения (${rows.length - 3})</summary>${rows.slice(3).map(row).join("")}</details>` : ""}</section>`;
  }

  function startCards(deck, mode, randomized = false) {
    const ids = active(deck).map(word => word.id);
    const entries = (randomized ? shuffledQueue(ids) : ids).map(id => ({ id, rated: false }));
    cards = { entries, index: 0, mode, total: ids.length, assessed: new Set(), known: 0, attempts: new Map(), turned: false };
    go("cards");
  }

  const currentCard = () => cards?.entries[cards.index];

  function example(word, cite = true) {
    if (!word.example) return "";
    return `<span class="face-example"><span lang="en">${escape(word.example)}</span>${word.exampleRu ? `<br>${escape(word.exampleRu)}` : ""}
      ${cite && word.exampleId ? ` <a class="credit-link" href="sources.html#examples" aria-label="Авторы примера на Tatoeba">↗</a>` : ""}</span>`;
  }

  function exampleCredit(word) {
    if (!word.exampleId) return "";
    return `Tatoeba · <a href="https://tatoeba.org/en/sentences/show/${word.exampleId}" target="_blank" rel="noopener">${escape(word.author || "пример")}</a>
      ${word.exampleRuId ? ` / <a href="https://tatoeba.org/en/sentences/show/${word.exampleRuId}" target="_blank" rel="noopener">${escape(word.authorRu || "перевод")}</a>` : ""}`;
  }

  const wordData = word => word.lexical ?? lexicon[word.id] ?? {};
  const personalLexicon = word => details(word.id).lexical ?? {};
  const registerOf = word => details(word.id).register ?? wordData(word).register ?? [];
  function examplesOf(word) {
    const originals = wordData(word).examples ?? (word.example ? [{ en: word.example, ru: word.exampleRu, id: word.exampleId,
      ruId: word.exampleRuId, author: word.author, authorRu: word.authorRu }] : []);
    const userExamples = personalLexicon(word).examples ?? [];
    return [...new Map([...originals, ...userExamples].map(sample => [norm(sample.en), sample])).values()]
      .sort((a, b) => Number(userExamples.includes(b)) - Number(userExamples.includes(a))).slice(0, 5);
  }
  const posText = word => word.pos ? `<span class="part-of-speech">(${escape(word.pos)})</span>` : "";

  function pronunciation(word) {
    const marked = personalLexicon(word).stress || wordData(word).stress;
    const ipa = wordData(word).ipa;
    const sounds = marked ? escape(marked) : ipa?.map(sound => `/${escape(sound)}/`).join(" · ");
    return sounds ? `<p class="word-ipa"><span class="sr-only">Ударение </span><span lang="en">${sounds.replaceAll("ˈ", '<b class="stress-mark">ˈ</b>')}</span><small>ˈ перед ударным слогом</small></p>` :
      button("Указать ударение", "word-stress", "quiet word-stress-edit", word.id);
  }

  function linkedWord(text) {
    const match = byHead.get(norm(text));
    return match ? `<button type="button" class="lex-link" data-action="word-details" data-value="${escape(match.id)}">${escape(text)}</button>` : escape(text);
  }

  function notePreview(word) {
    const note = details(word.id).notes ?? {};
    const filled = Object.entries(noteFields).filter(([key]) => note[key]);
    return `<section class="lex-block panel personal-note"><div class="lex-heading"><h3>Мои заметки</h3>
      ${button(filled.length ? "Редактировать" : "Добавить заметку", "word-notes", "quiet", word.id)}</div>
      ${filled.length ? `<dl class="lex-forms">${filled.map(([key, label]) => `<div><dt>${label}</dt><dd>${escape(note[key])}</dd></div>`).join("")}</dl>` : ""}</section>`;
  }

  function memoryPractice(word){
    const data=wordData(word),personal=personalLexicon(word),prefs=details(word.id);
    const authored=[...(personal.collocations||[]),...(phraseNotes.usage?.[word.en]||[]),...(data.collocations||[])].filter(value=>typeof value==='string'&&value.trim());
    const combinations=[...new Set(authored.length?authored:contextChunks(word,examplesOf(word)))].slice(0,3);
    const samples=examplesOf(word).filter(sample=>sample.en&&sample.ru);
    const sample=samples.find(sample=>prefs.practicePhrase&&norm(sample.en).includes(norm(prefs.practicePhrase)))||samples[0];
    const phrase=prefs.practicePhrase||combinations[0]||word.en;
    return `<section class="lex-block panel memory-practice" aria-labelledby="memory-practice-title"><h3 id="memory-practice-title">Запоминаем в связке</h3><p>Прочитай сочетание и пример вслух, затем составь одну фразу о своей жизни.</p>${combinations.length?`<div class="memory-combinations" lang="en">${combinations.map(text=>`<span>${escape(text)}</span>`).join('')}</div>`:''}${sample?`<blockquote class="memory-context"><p lang="en">${escape(sample.en)}</p><p>${escape(sample.ru)}</p></blockquote>`:''}<form id="personal-practice-form" data-word="${escape(word.id)}"><label for="memory-phrase">Сочетание, которое хочу запомнить<input id="memory-phrase" name="phrase" lang="en" maxlength="160" value="${escape(phrase)}"></label><label for="memory-example">Мой пример из жизни<textarea id="memory-example" name="personalExample" lang="en" maxlength="1000" rows="3" placeholder="Напиши своё предложение на английском">${escape(prefs.notes?.personalExample)}</textarea></label><div class="inline-actions"><button type="submit" class="btn quiet">Сохранить мой пример</button><span id="personal-practice-status" role="status"></span></div></form></section>`;
  }
  function savePersonalPractice(id,phrase,personalExample){
    if(!byId.has(id))return;
    const previous=details(id);
    progress.details[id]={...previous,practicePhrase:String(phrase||'').trim().slice(0,160),notes:{...previous.notes,personalExample:String(personalExample||'').trim().slice(0,1000)}};
    clozeCache.delete(id);store();$('personal-practice-status').textContent='Пример сохранён';
  }
  const retrievalMode=()=>Boolean(cards&&(planSession?.kind==='review'||cards.mode==='free'&&cardsList==='review'));
  const recallEntry=()=>planSession?planEntry():currentCard();
  function recallPanel(word){
    if(!retrievalMode())return '';
    const recall=recallEntry().recall||{},answer=recall.answer;
    return `<section class="panel memory-recall"><h2>Вспомни по-английски</h2><p>Скажи ответ вслух и введи его без подсказки. Затем проверь себя.</p>${answer?`<p class="memory-recall-feedback ${answer.correct?'is-correct':'is-error'}" role="status">${answer.correct?'Верно':'Нужно повторить'}: <strong lang="en">${escape(word.en)}</strong>${answer.hinted?' · Ответ был открыт до проверки; это тренировочная попытка.':''}</p>`:`<form id="recall-form"><label class="sr-only" for="recall-answer">Английский ответ по памяти</label><input id="recall-answer" name="answer" lang="en" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="240" value="${escape(recall.draft)}" placeholder="Английское слово или фраза" required><button type="submit" class="btn primary">Проверить</button></form><p class="memory-recall-help">${recall.revealed?'Ответ уже был открыт. Попробуй воспроизвести его снова; интервал увеличится после самостоятельного вспоминания в другой день.':'Можно перевернуть карточку в любой момент. Вспоминание до открытия ответа помогает проверить память.'}</p>`}</section>`;
  }
  function answerRecall(value){
    if(!retrievalMode()||!String(value||'').trim())return;
    const entry=recallEntry(),word=byId.get(entry.id);entry.recall??={};
    if(entry.recall.answer)return;
    const normalize=value=>norm(value).replace(/\.{3}|…/g,'...').replace(/[.!?]+$/,'').trim();
    const correct=[word.en,...(word.variants||[])].some(text=>normalize(text)===normalize(value));
    const hinted=Boolean(entry.recall.revealed);
    entry.recall.answer={value:String(value).trim(),correct,hinted};entry.recall.turned=true;cards.turned=true;
    if(planSession)planSession.entries[planSession.index].started=true;
    saveCard(word.id,correct?'correct':'again',false,{recall:true,hinted});
    if(planSession)planModel().save();render();
    content.querySelector('[data-action="plan-next"],[data-action="card-page"][data-value="1"]')?.focus({preventScroll:true});
  }

  function lexicalPanel(word) {
    const data = wordData(word);
    const personal = personalLexicon(word);
    const examples = examplesOf(word);
    const grammar = phraseNotes.grammar?.[word.en];
    const comparisons = phraseNotes.senses?.[word.en];
    const particle = personal.particle || word.particleNote || grammar?.[1];
    const structure = personal.structure || word.structure || grammar?.[0];
    const models = phraseNotes.usage?.[word.en] ?? [];
    const collocations = [...new Set([...(personal.collocations ?? []), ...models, ...(data.collocations ?? [])])].slice(0, 8);
    const forms = personal.forms ? [["Мои формы", personal.forms]] : data.forms;
    const confusing = personal.confusing || data.confusing;
    return `<div class="lexical-panel">
      ${word.symbol ? `<section class="lex-block panel symbol-panel"><strong class="symbol-display" aria-label="Символ">${escape(word.symbol)}</strong><span>${escape(word.ru)}</span></section>` : ""}
      ${word.studyNote ? `<aside class="lex-block panel study-note"><h3>Как употреблять</h3><p>${escape(word.studyNote)}</p></aside>` : ""}
      ${examples.length ? `<section class="lex-block panel"><h3>Примеры</h3><ol class="lex-examples">${examples.map(sample => `<li>
        <span lang="en">${escape(sample.en)}</span>${sample.ru ? `<span class="muted">${escape(sample.ru)}</span>` : ""}
        ${sample.id ? `<small class="lex-credit"><a href="https://tatoeba.org/en/sentences/show/${Number(sample.id)}" target="_blank" rel="noopener">Tatoeba · ${escape(sample.author || "пример")}</a>
        ${sample.ruId ? ` · <a href="https://tatoeba.org/en/sentences/show/${Number(sample.ruId)}" target="_blank" rel="noopener">${escape(sample.authorRu || "перевод")}</a>` : ""}</small>` : ""}
      </li>`).join("")}</ol></section>` : ""}
      ${word.pos === "фразовый глагол" ? `<section class="lex-block panel"><h3>Порядок слов и значение частицы</h3><dl class="lex-forms">
        <div><dt>Разделяемость</dt><dd>${escape(structure || "Можно указать в своей карточке.")}</dd></div>
        <div><dt>Что даёт частица</dt><dd>${escape(particle || "Можно указать в своей карточке.")}</dd></div></dl></section>` : ""}
      <section class="lex-block panel"><h3>Коллокации и сочетания</h3>
        ${collocations.length ? `<ul class="lex-items" lang="en">${collocations.map(item => `<li>${escape(item)}</li>`).join("")}</ul>` : ""}
        ${!collocations.length ? contextsPanel(word, examples) : ""}
      </section>
      ${comparisonPanel(word, comparisons)}
      ${imageComparisons(word)}
      <section class="lex-block panel lex-grid">
        <div><h3>Формы слова</h3>${forms ? `<dl class="lex-forms">${forms.map(([label, text]) => `<div><dt>${escape(label)}</dt><dd lang="en">${escape(text)}</dd></div>`).join("")}</dl>` : '<p class="muted">Словарная форма указана на карточке.</p>'}</div>
        ${Object.entries(lexicalLists).filter(([field]) => field !== "collocations").map(([field, label]) => {
          const items = [...new Set([...(personal[field] ?? []), ...(data[field] ?? [])])].slice(0, 8);
          const list = items.length ? `<ul class="lex-items" lang="en">${items.map(item => `<li>${linkedWord(item)}</li>`).join("")}</ul>` : '<p class="muted">Можно дописать в карточку.</p>';
          return `<div><h3>${label}</h3>${list}</div>`;
        }).join("")}
        <div><h3>Не путать с</h3><p${confusing ? "" : ' class="muted"'}>${escape(confusing || "Можно дописать свою пару.")}</p></div>
      </section>
    </div>`;
  }

  function contextChunks(word, examples) {
    const tokens = text => [...text.matchAll(/[\p{L}\d]+(?:['’-][\p{L}\d]+)*/gu)];
    const targets = sentenceForms(word).map(form => tokens(norm(form)).map(token => token[0])).filter(form => form.length);
    const results = new Set();
    for (const sample of examples) {
      const parts = tokens(sample.en);
      const lower = parts.map(part => norm(part[0]));
      const index = lower.findIndex((_, i) => targets.some(form => form.every((token, j) => token === lower[i + j])));
      if (index < 0) continue;
      const length = targets.filter(form => form.every((token, j) => token === lower[index + j])).reduce((max, form) => Math.max(max, form.length), 1);
      const start = Math.max(0, index - 2);
      const end = Math.min(parts.length - 1, index + length + 1);
      if (end <= start) continue;
      results.add(sample.en.slice(parts[start].index, parts[end].index + parts[end][0].length));
    }
    return [...results].slice(0,3);
  }
  function contextsPanel(word, examples) {
    const chunks=contextChunks(word,examples);
    return chunks.length ? `<p class="muted">Сочетания из примеров</p><ul class="lex-items context-items" lang="en">${chunks.map(item => `<li>${escape(item)}</li>`).join("")}</ul>` :
      '<p class="muted">Можно дописать сочетания в карточку.</p>';
  }

  function comparisonPanel(word, curated) {
    if (word.pos !== "глагол" && word.pos !== "фразовый глагол") return "";
    const mainVerb = word.en.split(" ")[0];
    const senses = personalLexicon(word).senses?.map(meaning => [meaning]) ?? curated ?? word.ru.split(";").map(meaning => [meaning.trim()]);
    const family = phraseData.entries.filter(entry => entry.en.startsWith(`${mainVerb} `) && entry.en !== word.en);
    if (senses.length < 2 && !family.length) return "";
    const familyRows = entries => `<dl class="sense-grid">${entries.map(entry =>
      `<div><dt lang="en">${linkedWord(entry.en)}</dt><dd>${escape(entry.ru)}</dd></div>`).join("")}</dl>`;
    return `<section class="lex-block panel"><h3>Сравни значения</h3>
      ${senses.length > 1 ? `<dl class="sense-grid">${senses.map(([meaning, text, ru]) => `<div><dt>${escape(meaning)}</dt>
        ${text ? `<dd lang="en">${escape(text)}</dd>` : ""}${ru ? `<dd class="muted">${escape(ru)}</dd>` : ""}</div>`).join("")}</dl>` : ""}
      ${family.length ? `<h4 class="related-title">Сочетания с <span lang="en">${escape(mainVerb)}</span></h4>${familyRows(family.slice(0, 4))}` : ""}
      ${family.length > 4 ? `<details class="related-verbs"><summary>Ещё ${count(family.length - 4)} в этой группе</summary>${familyRows(family.slice(4))}</details>` : ""}
      </section>`;
  }

  function favoritesButton(word) {
    const favorite = Boolean(details(word.id).favorite);
    return `<button type="button" class="btn quiet favorite" data-action="favorite" data-value="${escape(word.id)}" aria-pressed="${favorite}">${favorite ? "★ В избранном" : "☆ В избранное"}</button>`;
  }

  function cardsDeck() {
    const deck = active(inScope(cardsScope)).filter(word => matchesList(word, cardsList) && matchesTag(word, cardsTag));
    return cardsList === "difficult" ? deck.sort(difficultyOrder) : deck;
  }

  function cardsPage() {
    if (!cards) {
      const size = cardsDeck().length;
      return `<section class="view">${heading("Карточки", "Вспомни ответ и нажми на карточку, чтобы увидеть перевод.")}
        <div class="panel test-panel"><div class="toolbar">
          <label>${levelLabel()}<select id="cards-level">${scopeOptions(cardsScope)}</select></label>
          <label>Как показывать<select id="cards-direction">${options({ en: "Английский → русский", ru: "Русский → английский" }, cardsDirection)}</select></label>
          ${listFields("cards", cardsList, cardsTag)}
        </div><p class="muted view-desc">Доступно карточек: ${count(size)}.</p>
        <div class="inline-actions">${size ? button("Открыть карточки →", "free-cards", "primary") : button("Открыть словарь", "open-library")}
        ${size > 1 ? button("Перемешать и начать", "free-shuffled") : ""}</div></div></section>`;
    }
    const entry = currentCard();
    const word = byId.get(entry?.id);
    const title = cards.mode==='free'&&cardsList==='review'?'Общий пул повтора':{ daily: "Занятие на сегодня", free: "Карточки", mistakes: "Работа над ошибками" }[cards.mode];
    const skipped = cards.total - cards.assessed.size;
    if (!word) return `<section class="view">${heading(title, "Карточки закончились.")}
      ${empty("Занятие завершено", `Оценено: ${count(cards.assessed.size)}. Отмечено выученными: ${count(cards.known)}.${skipped ? ` Без оценки: ${count(skipped)}.` : ""}`,
        (cards.entries.length ? button("← Назад", "card-page", "quiet", "-1") : "") +
        button("На сегодня", "home", "primary") + button("Перейти к тестам", "open-tests"))}</section>`;

    const ruFirst = retrievalMode() || cardsDirection === "ru" && cards.mode === "free";
    const flipped = cards.turned;
    const englishVisible = !ruFirst || flipped;
    const canShuffle = !entry.rated && cards.entries.slice(cards.index).filter(card => !card.rated).length > 1;
    const navigation = planSession
      ? `<nav class="inline-actions pager" aria-label="Шаги занятия у карточки">${button('← Назад','plan-prev','quiet')}${button('Далее: тест →','plan-next','primary')}</nav>`
      : pager("card-page", "Листать карточки", cards.index > 0, true, "Далее →");
    const face = (back, english) => {
      const visible = back === flipped;
      const text = english ? word.en : word.ru;
      const instruction = back ? "Перевернуть обратно" : ruFirst ? "Показать английский вариант" : "Показать перевод";
      return `<div class="flash-face ${back ? "flash-back" : "flash-front"}" data-card-face="${back ? "back" : "front"}" aria-hidden="${!visible}"${visible ? "" : " inert"}>
        <div class="card-title-row">
          <button type="button" class="flash" id="${back ? "flash-back" : "flash"}" data-action="flip" aria-pressed="${flipped}" aria-controls="card-explanation" aria-label="${escape(text)}. ${instruction}">
            ${posText(word)}<strong class="face-word" lang="${english ? "en" : "ru"}">${escape(text)}</strong>
          </button>
          ${english ? speechButton(word) : ""}
        </div>
        ${back && !english ? `<div class="card-title-row"><span class="card-answer-word" lang="en">${escape(word.en)}</span>${speechButton(word)}</div>` : ""}
        ${english || back ? pronunciation(word) : ""}
        <p class="face-hint card-reveal">${back ? "Нажми на карточку, чтобы вернуться" : ruFirst ? "Нажми на карточку, чтобы увидеть английский вариант" : "Нажми на карточку, чтобы увидеть перевод"}</p>
        ${english || back ? wordLabels(word) : ""}
      </div>`;
    };
    return `<section class="view">${heading(title, "Нажми на карточку или используй пробел.")}
      <div class="session-head"><span>${entryTag(word)} <span class="muted">${statuses[wordStatus(word.id)]}</span></span>
      <div class="inline-actions session-tools">
        <span class="muted">${count(cards.index + 1)} / ${count(cards.entries.length)}</span>
        ${button("Перемешать", "shuffle-cards", "quiet", "", !canShuffle)}
      </div></div>
      <progress class="session-bar" value="${cards.assessed.size}" max="${cards.total}" aria-label="Карточек оценено"></progress>
      <div class="recall-card-layout${retrievalMode()?' has-recall':''}"><div class="card-stage${flipped ? " is-flipped" : ""}">
        <div class="flash-rotor">${face(false, !ruFirst)}${face(true, ruFirst)}</div>
      </div>
      ${recallPanel(word)}</div>
      <div class="card-actions">
        <div class="inline-actions">
          ${planSession?.kind==='new' ? button("Знаю", "master-card", "known") : entry.rated ? '<span class="muted">Оценка сохранена</span>' :
            Object.entries(ratings).map(([action, label]) => button(label, "rate-card", action === "hard" ? "primary" : "", action)).join("") +
              button("Знаю", "master-card", "known")}
        </div>
        ${navigation}
      </div>
      <div class="inline-actions word-controls">
        ${favoritesButton(word)}
        <span id="card-notes-button"${englishVisible ? "" : " hidden"}>${button("Заметки и теги", "word-notes", "quiet", word.id)}</span>
        <label class="status-control">Статус <select data-status-word="${escape(word.id)}">${options(statuses, wordStatus(word.id))}</select></label>
        ${record(word.id)?.due ? `<span class="muted next-review">Повторение <time datetime="${escape(record(word.id).due)}">${escape(record(word.id).due.split("-").reverse().join("."))}</time>${record(word.id).memory?.interval>0?` · интервал ${record(word.id).memory.interval} дн.`:''}</span>` : ""}
      </div>
      <div id="card-explanation"${flipped ? "" : " hidden"}>${memoryPractice(word)}${lexicalPanel(word)}${notePreview(word)}</div>
    </section>`;
  }

  function flip() {
    if (!currentCard()) return;
    cards.turned = !cards.turned;
    if(retrievalMode()){
      const entry=recallEntry();entry.recall??={};entry.recall.turned=cards.turned;
      if(cards.turned&&!entry.recall.answer)entry.recall.revealed=true;
      if(planSession)planModel().save();
    }
    if(planSession?.kind==='new'){
      planEntry().started=true;
      if(planModel().introduce(planSession))progress=readProgress();
      planModel().save();
      const statusControl=content.querySelector('[data-status-word]');
      if(statusControl)statusControl.value=wordStatus(planEntry().id);
    }
    const stage = content.querySelector(".card-stage");
    if (!stage) return;
    stage.classList.toggle("is-flipped", cards.turned);
    for (const face of stage.querySelectorAll("[data-card-face]")) {
      const active = (face.dataset.cardFace === "back") === cards.turned;
      face.inert = !active;
      face.setAttribute("aria-hidden", String(!active));
      face.querySelector(".flash").setAttribute("aria-pressed", String(cards.turned));
    }
    $("card-explanation").hidden = !cards.turned;
    $("card-notes-button").hidden = (retrievalMode()||cardsDirection === "ru" && cards.mode === "free") && !cards.turned;
    if(retrievalMode()){
      const panel=content.querySelector('.memory-recall');if(panel)panel.outerHTML=recallPanel(byId.get(currentCard().id));
    }
    stage.querySelector('[aria-hidden="false"] .flash')?.focus({ preventScroll: true });
  }

  function moveCard(delta) {
    if(planSession)return movePlan(delta);
    const index = cards.index + delta;
    if (index < 0 || index > cards.entries.length) return;
    window.WORDROOM_SPEECH?.stop();
    cards.index = index;
    cards.turned = false;
    render();
    ($("flash") || $("main")).focus({ preventScroll: true });
  }

  function nextCard(action) {
    if(planSession)return ratePlan(action);
    const entry = currentCard();
    if (!entry || entry.rated) return;
    const { id } = entry;
    saveCard(id, action, cards.mode === "daily");
    cards.assessed.add(id);
    entry.rated = true;
    const repeats = cards.attempts.get(id) ?? 0;
    if (action === "again") {
      cards.attempts.set(id, repeats + 1);
      cards.entries.push({ id, rated: false });
    }
    if (action === "master") {
      cards.known++;
      cards.index = cards.entries.slice(0, cards.index).filter(card => card.id !== id).length;
      cards.entries = cards.entries.filter(card => card.id !== id);
      moveCard(0);
      toast(`«${byId.get(id).en}» отмечено выученным`);
    } else moveCard(1);
  }

  function speechButton(word) {
    return window.WORDROOM_SPEECH?.available || "speechSynthesis" in window ?
      `<button type="button" class="pronounce" data-action="say" data-value="${escape(word.id)}" aria-label="Прослушать ${escape(word.en)}" title="Прослушать"><span aria-hidden="true">🔊</span> Прослушать</button>` : "";
  }

  function say(id) {
    const word = byId.get(id);
    if (word && window.WORDROOM_SPEECH) {
      window.WORDROOM_SPEECH.play(word, toast);
      return;
    }
    if (!word || !("speechSynthesis" in window)) return;
    const phrase = new SpeechSynthesisUtterance(word.en);
    phrase.lang = registerOf(word).includes("BrE") ? "en-GB" : "en-US";
    phrase.rate = .85;
    phrase.onerror = event => { if (!["interrupted", "canceled"].includes(event.error)) toast("Озвучка недоступна в этом браузере."); };
    speechSynthesis.cancel();
    speechSynthesis.speak(phrase);
  }

  function shuffle(list) {
    const result = [...list];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  function shuffledQueue(queue) {
    const result = shuffle(queue);
    if (result.length > 1 && result[0] === queue[0]) {
      const index = 1 + Math.floor(Math.random() * (result.length - 1));
      [result[0], result[index]] = [result[index], result[0]];
    }
    return result;
  }

  function shuffleCards() {
    const upcoming = cards.entries.slice(cards.index);
    const remaining = upcoming.filter(entry => !entry.rated);
    if (currentCard()?.rated || remaining.length < 2) return;
    const mixed = shuffledQueue(remaining);
    let index = 0;
    cards.entries.splice(cards.index, upcoming.length, ...upcoming.map(entry => entry.rated ? entry : mixed[index++]));
    cards.turned = false;
    render();
    content.querySelector('[data-action="shuffle-cards"]').focus({ preventScroll: true });
    toast("Оставшиеся карточки перемешаны");
  }

  function testDeck() {
    return active(inScope(quizScope)).filter(word =>
      (quizPool !== "studied" || wordStatus(word.id) !== "new") && (view !== "sentences" || cloze(word)) &&
      matchesList(word, quizList) && matchesTag(word, quizTag));
  }

  const glosses = word => word.ru.split(";").map(norm);

  function makeQuestion(word, deck) {
    if (view === "sentences") return { id: word.id, choices: [], typed: true, exercise: cloze(word) };
    if (view === "spelling" || quizType === "typed") return { id: word.id, choices: [], typed: true };
    const answers = new Set(glosses(word));
    const different = shuffle(deck).filter(candidate => candidate.id !== word.id);
    const comparable = different.filter(candidate => candidate.pos === word.pos);
    const distractors = [];
    for (const candidate of [...comparable, ...different]) {
      const meanings = glosses(candidate);
      if (meanings.some(meaning => answers.has(meaning))) continue;
      for (const meaning of meanings) answers.add(meaning);
      distractors.push(candidate.id);
      if (distractors.length === 3) break;
    }
    return { id: word.id, choices: shuffle([word.id, ...distractors]), typed: distractors.length < 2 };
  }

  function startQuiz() {
    const deck = testDeck();
    if (!deck.length) return;
    const questions = shuffle(deck).slice(0, progress.quizSize).map(word => makeQuestion(word, deck));
    quiz = { questions, index: 0 };
    go(view);
    $("write-answer")?.focus();
  }

  function sentenceForms(word) {
    const forms = wordData(word).forms ?? [];
    const base = forms.find(([label]) => label === "Базовая")?.[1];
    const inflections = !base || norm(base) === norm(word.en) ? forms.flatMap(([, value]) => value.replace(/\s*\([^)]*\)/g, "").split(" / ")) : [];
    return [...new Set([word.en, word.sentenceAnswer, ...(word.variants ?? []), ...(word.practiceForms ?? []), ...inflections].filter(Boolean))];
  }

  function cloze(word) {
    const rotating=planSession?.kind==='review';
    if (!rotating&&clozeCache.has(word.id)) return clozeCache.get(word.id);
    const original = { en: word.example, ru: word.exampleRu, id: word.exampleId, ruId: word.exampleRuId, author: word.author, authorRu: word.authorRu };
    const own=details(word.id).notes?.personalExample;
    let samples = [...(own?[{en:own}]:[]),...(personalLexicon(word).examples ?? []), original, ...examplesOf(word)].filter(sample => sample.en);
    const seen=new Set();samples=samples.filter(sample=>{if(seen.has(sample.en))return false;seen.add(sample.en);return true;});
    if(rotating&&samples.length>1){
      const seed=Math.floor(Date.parse(planSession.date+'T12:00:00Z')/86400000)+[...word.id].reduce((sum,char)=>sum+char.charCodeAt(0),0),offset=seed%samples.length;
      samples=[...samples.slice(offset),...samples.slice(0,offset)];
    }
    const pattern = sentenceForms(word).sort((a, b) => b.length - a.length).map(form =>
      form.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/['’]/g, "['’]")).join("|");
    const matchForm = new RegExp(`(?<![\\p{L}\\p{N}'’-])(?:${pattern})(?![\\p{L}\\p{N}'’-])`, "iu");
    let exercise = null;
    for (const sample of samples) {
      if (sample === original && word.sentenceParts) {
        exercise = { parts: word.sentenceParts, answer: word.sentenceAnswer, sample, split: true };
        break;
      }
      if (sample.cloze) {
        exercise = { ...sample.cloze, sample };
        break;
      }
      const match = matchForm.exec(sample.en);
      if (!match) continue;
      exercise = { parts: [sample.en.slice(0, match.index), sample.en.slice(match.index + match[0].length)], answer: match[0], sample };
      break;
    }
    if(!rotating)clozeCache.set(word.id, exercise);
    return exercise;
  }

  function testsPage() {
    const sentences = view === "sentences";
    const spelling = view === "spelling";
    const typedFormat = isPhrasal() ? "Ввод фразового глагола" : "Ввод английского слова";
    if (!quiz) {
      const available = testDeck().length;
      const actualSize = Math.min(available, progress.quizSize);
      const availability = available ?
        `${sentences ? "Заданий" : "Вопросов"} будет ${count(actualSize)} из ${count(available)} доступных.` :
        "Для этого набора пока нет заданий. Выбери другую колоду или всю колоду вместо изученных слов.";
      return `<section class="view">${sentences ?
        heading("Предложения", isPhrasal() ? "Вставляй пропущенные фразовые глаголы. Контекст и перевод помогут вспомнить нужный глагол." :
          "Вставляй пропущенные английские слова. Контекст и русская подсказка помогут вспомнить нужное слово.") :
        spelling ? heading("Spelling", "По русскому переводу напиши английское слово или фразовый глагол. Подсказок по буквам нет.") :
        heading("Тесты", "Проверь, что можешь вспомнить без карточки. Ошибки попадут в повторение на сегодня.")}
        <div class="panel test-panel">
          <div class="toolbar">
            <label>${levelLabel()}<select id="quiz-level">${scopeOptions(quizScope)}</select></label>
            ${sentences || spelling ? "" : `<label>Формат<select id="quiz-type">${options({ choice: "Выбор перевода", typed: typedFormat }, quizType)}</select></label>`}
            <label>${isPhrasal() ? "Глаголы" : "Слова"}<select id="quiz-pool">${options({ all: "Вся колода", studied: "Уже встречались в занятиях" }, quizPool)}</select></label>
            ${listFields("quiz", quizList, quizTag)}
            <label>Количество ${sentences ? "заданий" : isPhrasal() ? "глаголов" : "слов"}<select id="quiz-size">${options(wordCounts, progress.quizSize)}</select></label>
          </div>
          <p class="muted view-desc">${availability}</p>
          <button class="btn primary" type="button" data-action="start-quiz"${available ? "" : " disabled"}>${sentences || spelling ? "Начать практику →" : "Начать тест →"}</button>
        </div></section>`;
    }

    const question = quiz.questions[quiz.index];
    const total = quiz.questions.length;
    const answered = quiz.questions.filter(item => item.answer);
    if (!question) {
      const right = answered.filter(item => item.answer.correct).length;
      const mistakes = quizMistakes();
      const skipped = total - answered.length;
      const message = mistakes.length ? `${isPhrasal() ? "Глаголов" : "Слов"} для работы над ошибками: ${mistakes.length}.` : "Очередь ошибок пуста.";
      return `<section class="view">${heading(sentences || spelling ? "Результат практики" : "Результат теста", "Здесь учитываются ответы с первой попытки.")}
        ${empty(`${right} из ${total}`, message + (skipped ? ` Без ответа: ${skipped}.` : ""),
          button("← Назад", "quiz-page", "quiet", "-1") +
          (mistakes.length ? button("Повторить ошибки", "quiz-mistakes", "primary") : "") +
          button(sentences || spelling ? "Новая практика" : "Новый тест", "quiz-reset"))}</section>`;
    }

    const word = byId.get(question.id);
    const answer = question.answer;
    const exercise = sentences ? question.exercise : (question.typed && !isPhrasal() && !spelling) ? cloze(word) : null;
    const sentence = exercise?.parts;
    const correctText = sentences ? exercise.answer : word.en;
    const hint = word.sentenceHint || word.ru;
    const sample = sentences ? exercise.sample : null;
    const creditWord = sample ? { exampleId: sample.id, exampleRuId: sample.ruId, author: sample.author, authorRu: sample.authorRu } : null;
    const gap = '<span class="cloze-gap" role="img" aria-label="пропуск">···</span>';
    return `<section class="view">${heading(sentences ? "Предложения" : spelling ? "Spelling" : "Тест", sentences ?
      (isPhrasal() ? "Впиши фразовый глагол, который подходит в пропуск." : "Впиши слово или выражение, которое подходит в пропуск.") :
      question.typed ? (isPhrasal() ? "Введи фразовый глагол из колоды." : "Введи английское слово из колоды.") : "Выбери русский перевод.")}
      <div class="session-head">${entryTag(word)}<span class="muted">${sentences ? "Задание" : "Вопрос"} ${quiz.index + 1} из ${total}</span></div>
      <progress class="session-bar" value="${answered.length}" max="${total}" aria-label="Дано ответов"></progress>
      <div class="panel test-panel">
        ${sentences ? `<p class="test-prompt sentence-prompt" lang="en">${sentence.map(escape).join(gap)}</p>
          <p class="muted view-desc">Подсказка · ${escape(hint)} · первая буква <span lang="en">${escape(correctText[0].toLowerCase())}</span>${exercise.split ? "<br>Введи пропущенные части по порядку через пробел." : ""}</p>` :
          `<div class="test-prompt">${posText(word)} <span lang="${question.typed ? "ru" : "en"}">${escape(question.typed ? word.ru : word.en)}</span></div>
           ${question.typed && !spelling ? `<p class="muted view-desc">${sentence ? `<span lang="en">${sentence.map(escape).join("___")}</span> · ` : ""}Первая буква <span lang="en">${escape(word.en[0])}</span></p>` : ""}`}
        ${question.typed && !sentences && word.en.includes("...") ? '<p class="muted">Напиши английский шаблон; на месте переменных частей оставь многоточие (...).</p>' : ""}
        ${question.typed ? `<form id="test-form" class="practice-form">
          <label class="sr-only" for="write-answer">Ответ на английском</label>
          <input id="write-answer" lang="en" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Ответ на английском" value="${escape(answer?.value ?? question.draft)}"${answer ? " disabled" : " required"}>
          ${answer ? "" : '<button class="btn primary" type="submit">Проверить</button>'}
          ${answer ? "" : button(sentences ? "Показать ответ" : "Не знаю", "reveal-answer", "quiet")}</form>`
        : `<div class="choices">${question.choices.map(id => {
          const outcome = answer && id === word.id ? " correct" : answer?.value === id ? " wrong" : "";
          return `<button class="btn choice${outcome}" type="button" data-action="pick" data-value="${escape(id)}"${answer ? " disabled" : ""}>${escape(byId.get(id).ru)}</button>`;
        }).join("")}</div>`}
        ${answer ? `<div class="feedback ${answer.correct ? "correct" : "wrong"}" role="status">
          <strong>${answer.correct ? "Верно" : "Правильный ответ"}</strong> · <span lang="en">${escape(correctText)}</span> — ${escape(sentences ? word.sentenceHint || word.ru : word.ru)}
          ${sample ? `<br><span class="face-example"><span lang="en">${escape(sample.en)}</span>${sample.ru ? `<br>${escape(sample.ru)}` : ""}</span>` : word.example ? `<br>${example(word)}` : ""}</div>
          ${creditWord?.exampleId ? `<p class="quiz-credit">${exampleCredit(creditWord)}</p>` : ""}` : ""}
        <div class="card-actions">
          ${answer ? `<div class="inline-actions">${mastered(word.id) ? '<span class="status">✓ Знаю</span>' : button("✓ Знаю", "master-quiz", "known")}
            ${favoritesButton(word)}${button("Заметки и теги", "word-notes", "quiet", word.id)}</div>` : ""}
          ${pager("quiz-page", sentences ? "Листать задания" : "Листать вопросы", quiz.index > 0, true,
            quiz.index + 1 === total ? "Показать результат →" : "Вперёд →")}
        </div>
      </div>${sentences&&answer?memoryPractice(word):''}</section>`;
  }

  function answerQuiz(value, reveal = false) {
    const question = quiz?.questions[quiz.index];
    if (!question || question.answer || (!reveal && !value.trim())) return;
    const word = byId.get(question.id);
    const acceptable = view === "sentences" ? [question.exercise.answer] : [word.en, ...(word.variants || [])];
    const normalizeAnswer = answer => isImage() ? norm(answer).replace(/\.{3}|…/g, "...").replace(/[.!?]+$/, "").trim() : norm(answer);
    const correct = !reveal && (question.typed ?
      acceptable.some(answer => normalizeAnswer(answer) === normalizeAnswer(value)) : value === word.id);
    question.answer = { value, correct };
    if(planSession){planEntry().steps[planSession.step]=question.answer;planModel().save();}
    saveCard(word.id, correct ? "correct" : "again",false,{recall:!planSession&&view==='spelling',hinted:reveal});
    render();
    content.querySelector('[data-action="quiz-page"][data-value="1"]')?.focus({ preventScroll: true });
  }

  function quizMistakes() {
    return quiz.questions.filter(question => question.answer?.correct === false && canStudy(question.id));
  }

  function moveQuiz(delta) {
    if(planSession)return movePlan(delta);
    const index = quiz.index + delta;
    if (index < 0 || index > quiz.questions.length) return;
    quiz.index = index;
    render();
    const target = content.querySelector('#write-answer:enabled, .choice:enabled') ||
      content.querySelector('[data-action="quiz-page"][data-value="1"]') || $("main");
    target.focus({ preventScroll: true });
  }

  function libraryView() {
    return `<section class="view">
      <div class="library-title"><h1 class="view-title">${names[view]}</h1>${button(isPhrasal() ? "＋ Добавить глагол" : "＋ Добавить слово", "add-word", "primary")}</div>
      <div class="inline-actions library-lists" role="group" aria-label="Список слов">${Object.entries(lists).map(([value, label]) =>
        `<button type="button" class="btn quiet deck-view" data-action="library-list" data-value="${value}" aria-pressed="${libraryList === value}">${label}</button>`).join("")}</div>
      ${libraryList === "difficult" ? '<p class="muted view-desc">Сначала слова с наибольшим числом ошибок и отметок «Не знаю».</p>' : ""}
      <div class="toolbar library-toolbar">
        <label class="search">${isPhrasal() ? "Найти глагол" : "Найти слово"}<input type="search" id="library-query" value="${escape(libraryQuery)}" placeholder="${isPhrasal() ? "Например, give up или сдаваться" : "Например, opportunity или возможность"}"></label>
        <label>Искать по<select id="library-field">${options(searchFields, libraryField)}</select></label>
        <label>${levelLabel()}<select id="library-level">${scopeOptions(libraryScope, true)}</select></label>
        <label>Статус<select id="library-status">${options({ all: "Все статусы", ...statuses }, libraryStatus)}</select></label>
        <label>Тег<select id="library-tag">${tagOptions(libraryTag)}</select></label>
        <label>Пометка<select id="library-register">${options({ "": "Все пометки", ...Object.fromEntries(registers.map(label => [label, label])) }, libraryRegister)}</select></label>
      </div>
      <div id="library-results"></div>
      ${isImage() ? `<details class="settings"><summary>О подборках</summary><p class="muted">Материалы из 22 твоих картинок объединены по темам. Одно выражение может входить в несколько колод; его прогресс внутри раздела общий. Исходные изображения и исправления доступны на странице «Сегодня». <a href="sources.html">Источники и лицензии</a></p></details>` : isPhrasal() ? `<details class="settings"><summary>О списке</summary>
        <p class="muted">Глаголы и переводы собраны из списка «Фразовые глаголы.txt». Прогресс и заметки привязаны к глаголу во всех его колодах. <a href="sources.html">Источники и лицензии</a></p>
      </details>` : `<details class="settings"><summary>Список и источники</summary>
        <p class="muted">Уровни слов взяты из CEFR-J. Порядок учитывает частоту в английских субтитрах. Колода A1–A2 объединяет оба уровня, а рядом с каждым словом указан его отдельный уровень.</p>
        <p class="muted">Скачать <a href="wordroom.csv" download>весь список слов с переводами (CSV)</a> · <a href="sources.html">Источники и лицензии</a></p>
      </details>`}
    </section>`;
  }

  function libraryResults() {
    const query = norm(libraryQuery);
    const results = inScope(libraryScope).filter(word => {
      if (!matchesList(word, libraryList) || !matchesTag(word, libraryTag)) return false;
      if (libraryStatus !== "all" && libraryStatus !== wordStatus(word.id)) return false;
      if (libraryRegister && !registerOf(word).includes(libraryRegister)) return false;
      if (!query) return true;
      const notes = details(word.id).notes ?? {};
      const texts = {
        word: [word.en, ...(word.variants ?? [])], translation: [word.ru],
        example: [...examplesOf(word).flatMap(sample => [sample.en, sample.ru]), notes.personalExample],
        note: Object.values(notes), tag: wordTags(word)
      };
      return (libraryField === "all" ? Object.values(texts).flat() : texts[libraryField]).some(value => value && norm(value).includes(query));
    });
    if (libraryList === "difficult") return results.sort(difficultyOrder);
    if (query && ["all", "word"].includes(libraryField)) {
      const rank = word => norm(word.en) === query ? 0 : norm(word.en).startsWith(query) ? 1 : 2;
      results.sort((a, b) => rank(a) - rank(b));
    }
    return results;
  }

  function wordLabels(word) {
    const labels = [...new Set([...registerOf(word), ...wordTags(word)])];
    return labels.length ? `<div class="word-labels">${labels.map(value => `<span class="tag">${escape(value)}</span>`).join("")}</div>` : "";
  }

  function renderLibrary() {
    const results = libraryResults();
    const pages = Math.max(1, Math.ceil(results.length / pageSize));
    libraryPage = Math.max(1, Math.min(libraryPage, pages));
    const offset = (libraryPage - 1) * pageSize;
    const shown = results.slice(offset, offset + pageSize);
    $("library-results").innerHTML = `<div class="library-page-head">
      <p class="muted library-status" id="library-page-status" tabindex="-1" role="status">${shown.length ?
        `Страница ${count(libraryPage)} из ${count(pages)} · ${count(offset + 1)}–${count(offset + shown.length)} из ${count(results.length)}` : "Найдено: 0"}</p>
      ${results.some(word => canStudy(word.id)) ? button("Учить этот список", "study-library", "quiet") : ""}
      ${pager("library-page", "Листать словарь", libraryPage > 1, libraryPage < pages)}
      </div>
      ${shown.length ? `<div class="wordlist">${shown.map(word => {
        const state = wordStatus(word.id);
        const sample = examplesOf(word)[0];
        return `<article class="panel word-row"><div>${posText(word)} <strong lang="en">${escape(word.en)}</strong> ${entryTag(word)} <span class="status">${statuses[state]}</span>
          <p class="translation">${escape(word.ru)}</p>${sample ? `<p class="example muted" lang="en">${escape(sample.en)}</p>` : ""}
          ${libraryList === "difficult" ? `<p class="example muted">Ошибки: ${count(mistakeCount(word.id))} из ${count(record(word.id)?.attempts ?? 0)}</p>` : ""}
          ${wordLabels(word)}</div>
          <div class="inline-actions word-actions">${favoritesButton(word)}${button("Подробнее", "word-details", "quiet", word.id)}
            ${canStudy(word.id) ? "" : button("Вернуть в повторение", "restore-word", "quiet", word.id)}</div></article>`;
      }).join("")}</div>` : `<div class="panel empty"><p class="muted">${emptyListMessage()}</p></div>`}`;
  }

  function emptyListMessage() {
    if (libraryList === "favorites" && !words.some(word => matchesList(word, "favorites"))) return "Отметь слово звёздочкой в карточке или словаре, чтобы оно появилось здесь.";
    if (libraryList === "difficult" && !words.some(word => mistakeCount(word.id))) return "Сюда попадут слова после ошибки в упражнении или отметки «Не знаю».";
    return "По этим фильтрам ничего не нашлось.";
  }

  const wordDialog = $("word-dialog");
  const registerInputs = (selected = []) => `<fieldset class="entry-register"><legend>Пометки</legend>${registers.map(label =>
    `<label><input type="checkbox" name="register" value="${label}"${selected.includes(label) ? " checked" : ""}> ${label}</label>`).join("")}</fieldset>`;
  const lexicalInput = (field, label, value = "", example = "") => `<label>${label}<input name="lex-${field}" maxlength="300" value="${escape(value)}" placeholder="${escape(example)}"></label>`;
  const lexicalTextarea = (field, label, value = "", example = "") => `<label>${label}<textarea name="lex-${field}" rows="2" maxlength="950" placeholder="${escape(example)}">${escape(value)}</textarea></label>`;
  const stressInput = (label, value) => `<div class="entry-stress">${lexicalInput("stress", label, value, "deˈcide или /dɪˈsaɪd/")}
    ${button("Вставить ˈ", "insert-stress", "quiet")}</div>`;

  function lexicalEditor(personal, phrasal, includeStress = true) {
    return `<details class="entry-lexical"><summary>Дополнить словарные поля</summary><div class="entry-fields">
      ${includeStress ? stressInput("Ударение", personal.stress) : ""}
      ${lexicalInput("forms", "Формы слова", personal.forms, "go, went, gone")}
      ${Object.entries(lexicalLists).map(([field, label]) => lexicalInput(field, `${label} через точку с запятой`, personal[field]?.join("; "))).join("")}
      ${lexicalTextarea("confusing", "Не путать с", personal.confusing, "affect — влиять, effect — эффект")}
      ${lexicalTextarea("senses", "Разные значения, по одному на строку", personal.senses?.join("\n"))}
      ${lexicalTextarea("examples", "Примеры, по одному на строку", personal.examples?.map(example => [example.en, example.ru].filter(Boolean).join(" — ")).join("\n"), "I decided to wait. — Я решил подождать.")}
      ${phrasal ? `<label>Разделяемость<select name="lex-structure">${options(grammarChoices, personal.structure ?? "")}</select></label>
        ${lexicalTextarea("particle", "Что даёт частица", personal.particle)}` : ""}
    </div></details>`;
  }

  function openWordDetails(id, openNotes = false) {
    const word = byId.get(id);
    if (!word) return;
    const prefs = details(id);
    const notes = `<form id="word-details-form" class="panel entry-form" data-id="${escape(id)}">
        <h3>Заметки и теги</h3>
        <div class="entry-fields">${Object.entries(noteFields).map(([key, label]) =>
          `<label>${label}<textarea name="${key}" maxlength="1000" rows="2">${escape(prefs.notes?.[key])}</textarea></label>`).join("")}
          <label>Теги через запятую<input name="tags" maxlength="180" placeholder="работа, путешествия" value="${escape(prefs.tags?.join(", "))}"></label>
          <label>Статус<select name="status">${options(statuses, wordStatus(id))}</select></label>
          ${registerInputs(registerOf(word))}
        </div>
        ${lexicalEditor(personalLexicon(word), word.pos === "фразовый глагол")}
        <p class="form-error" role="alert"></p>
        <button class="btn primary" type="submit">Сохранить</button>
      </form>`;
    wordDialog.innerHTML = `<header class="dialog-title"><h2 id="word-dialog-title" tabindex="-1">${posText(word)} <span lang="en">${escape(word.en)}</span> ${speechButton(word)}</h2>${button("Закрыть", "close-word-dialog", "quiet")}</header>
      <div class="inline-actions">${pronunciation(word)}${favoritesButton(word)}</div>
      <p class="dialog-translation">${escape(word.ru)}</p>${wordLabels(word)}
      ${openNotes ? notes + lexicalPanel(word) : notePreview(word) + lexicalPanel(word) + notes}`;
    if (!wordDialog.open) wordDialog.showModal();
    wordDialog.scrollTop = 0;
    $("word-dialog-title").focus({ preventScroll: true });
  }

  function openAddWord() {
    const parts = [...new Set(window.WORDROOM_WORDS.map(word => word.pos))].sort((a, b) => a.localeCompare(b, "ru"));
    wordDialog.innerHTML = `<header class="dialog-title"><h2 id="word-dialog-title">${isPhrasal() ? "Добавить фразовый глагол" : "Добавить слово"}</h2>${button("Закрыть", "close-word-dialog", "quiet")}</header>
      <form id="add-word-form" class="panel entry-form">
        <div class="entry-fields">
          <label>На английском<input name="en" lang="en" maxlength="100" required autofocus></label>
          <label>Перевод<input name="ru" maxlength="240" required></label>
          ${isPhrasal() ? "" :
            `<label>Часть речи<select name="pos">${options(Object.fromEntries(parts.map(part => [part, part])), "существительное")}</select></label>
            <label>Уровень<select name="level">${options({ A1: "A1", A2: "A2", B1: "B1", B2: "B2" }, "A2")}</select></label>`}
          ${stressInput("Ударение для нового слова", "")}
          <label>Теги через запятую<input name="tags" maxlength="180"></label>
          ${registerInputs()}
        </div>
        ${lexicalEditor({}, isPhrasal(), false)}
        <p class="muted entry-tip">Знак ˈ ставится перед ударным слогом. Для знакомого словарю слова ударение подставится автоматически.</p>
        <p class="form-error" role="alert"></p>
        <button class="btn primary" type="submit">Добавить</button>
      </form>`;
    wordDialog.showModal();
  }

  function parseTags(text) {
    const normalized = new Map();
    for (const raw of text.split(/[;,]/)) {
      const tag = raw.trim().replace(/\s+/g, " ").slice(0, 35);
      if (tag && !normalized.has(norm(tag))) normalized.set(norm(tag), tag);
    }
    return [...normalized.values()].slice(0, 12);
  }

  function readLexicalFields(data) {
    const read = field => String(data.get(`lex-${field}`) ?? "").trim();
    const lexical = {};
    for (const field of ["stress", "forms", "confusing", "structure", "particle"]) {
      if (read(field)) lexical[field] = read(field);
    }
    for (const field of Object.keys(lexicalLists)) {
      const items = read(field).split(";").map(text => text.trim()).filter(Boolean);
      if (items.length) lexical[field] = [...new Set(items)].slice(0, 8);
    }
    const senses = read("senses").split(/\r?\n/).map(text => text.trim()).filter(Boolean).slice(0, 5);
    if (senses.length) lexical.senses = senses;
    const examples = read("examples").split(/\r?\n/).map(line => {
      const [en, ...translation] = line.split(" — ");
      return { en: en.trim(), ru: translation.join(" — ").trim() };
    }).filter(sample => sample.en).slice(0, 5);
    if (examples.length) lexical.examples = examples;
    return lexical;
  }

  const validStress = value => /ˈ[\p{L}]/u.test(value);

  function reopenAfterChange(id, advance = false) {
    if (!canStudy(id)) {
      if (view === "cards" && cards?.entries.some(card => card.id === id)) {
        const wasCurrent = currentCard()?.id === id;
        cards.index = cards.entries.slice(0, cards.index).filter(card => card.id !== id).length;
        cards.entries = cards.entries.filter(card => card.id !== id);
        if (mastered(id)) cards.known++;
        cards.assessed.add(id);
        if (wasCurrent) {
          moveCard(0);
          return;
        }
      }
      if (["tests", "spelling", "sentences"].includes(view) && quiz) removeUnavailableFromQuiz(id);
    }
    render();
    if (advance) content.querySelector('[data-action="word-details"]')?.focus({ preventScroll: true });
  }

  function removeUnavailableFromQuiz(id) {
    const keep = question => question.id !== id || question.answer;
    quiz.index = quiz.questions.slice(0, quiz.index).filter(keep).length;
    quiz.questions = quiz.questions.filter(keep);
    const deck = testDeck();
    for (const question of quiz.questions) {
      if (!question.answer && question.choices.includes(id)) {
        Object.assign(question, makeQuestion(byId.get(question.id), deck));
      }
    }
  }

  function saveWordDetails(form) {
    const id = form.dataset.id;
    if (!byId.has(id)) return;
    const data = new FormData(form);
    const lexical = readLexicalFields(data);
    if (lexical.stress && !validStress(lexical.stress)) {
      form.querySelector(".form-error").textContent = "Поставь ˈ перед ударным слогом, например deˈcide.";
      return;
    }
    const notes = Object.fromEntries(Object.keys(noteFields).map(key => [key, data.get(key).trim()]));
    progress.details[id] = { ...details(id), notes, tags: parseTags(data.get("tags")), register: data.getAll("register"), lexical };
    clozeCache.delete(id);
    setWordStatus(id, data.get("status"));
    store();
    wordDialog.close();
    reopenAfterChange(id, true);
    toast("Карточка сохранена");
  }

  function saveNewWord(form) {
    const data = new FormData(form);
    const read = name => String(data.get(name) ?? "").trim();
    const en = read("en").replace(/\s+/g, " ");
    const ru = read("ru");
    const pos = isPhrasal() ? "фразовый глагол" : read("pos");
    const duplicate = words.find(word => norm(word.en) === norm(en) && norm(word.ru) === norm(ru) && word.pos === pos);
    const error = form.querySelector(".form-error");
    if (!en || !ru || !/[a-z]/i.test(en) || (isPhrasal() && !en.includes(" "))) {
      error.textContent = isPhrasal() ? "Введи фразовый глагол латиницей и его перевод." : "Введи слово латиницей и его перевод.";
      return;
    }
    if (duplicate) {
      error.textContent = "Такая карточка уже есть в словаре.";
      return;
    }
    const source = words.find(word => norm(word.en) === norm(en) && word.pos === pos);
    const inherited = source ? wordData(source) : {};
    const lexical = readLexicalFields(data);
    if (lexical.stress ? !validStress(lexical.stress) : !inherited.ipa?.length && !inherited.stress) {
      error.textContent = "Укажи ударение. Поставь ˈ перед ударным слогом, например deˈcide.";
      return;
    }
    const id = `custom:${crypto.randomUUID()}`;
    const word = { id, en, ru, pos, lexical: inherited, custom: true, example: lexical.examples?.[0]?.en };
    if (isPhrasal()) {
      word.groups = source?.groups ?? [];
    } else {
      word.level = read("level");
    }
    const tags = parseTags(read("tags"));
    progress.details[id] = { tags, lexical, register: data.getAll("register") };
    progress.custom.push(word);
    store();
    rebuildCollection();
    wordDialog.close();
    libraryScope = "custom";
    libraryList = libraryField = libraryStatus = "all";
    libraryTag = libraryQuery = libraryRegister = "";
    libraryPage = 1;
    go("library");
    toast(`«${en}» добавлено`);
  }

  function openSection(destination) {
    if (!destination) return;
    if (destination === "cards") cards = null;
    if (["tests", "spelling", "sentences"].includes(destination)) quiz = null;
    if (Object.hasOwn(libraryViews, destination)) {
      libraryScope = libraryStatus = libraryField = "all";
      libraryQuery = libraryTag = libraryRegister = "";
      libraryPage = 1;
    }
    go(destination);
  }

  function moveLibrary(delta) {
    libraryPage += delta;
    renderLibrary();
    const target = content.querySelector(`[data-action="library-page"][data-value="${delta}"]:enabled`) ||
      $("library-page-status");
    target.focus({ preventScroll: true });
  }

  const actions = {
    "translation-pick":(id,control)=>pickTranslation(control.dataset.side,id),
    "translation-back":()=>moveTranslation(-1),"translation-next":()=>moveTranslation(1),
    "plan-prev":()=>movePlan(-1),"plan-next":()=>movePlan(1),"plan-home":leavePlan,
    "plan-new":()=>window.WORDROOM_DASHBOARD_BRIDGE?.startPlan("new",collection),
    "plan-review":()=>window.WORDROOM_DASHBOARD_BRIDGE?.startPlan("review",collection),
    "review-pool":()=>window.WORDROOM_DASHBOARD_BRIDGE?.openReviewPool(collection),
    "section-prev": () => openSection(sections[sections.indexOf(view) - 1]),
    "section-next": () => openSection(sections[sections.indexOf(view) + 1]),
    "deck-view": value => {
      deckView = value;
      render();
      content.querySelector('.deck-view[aria-pressed="true"]')?.focus({ preventScroll: true });
    },
    daily:()=>window.WORDROOM_DASHBOARD_BRIDGE?.startPlan("new",collection),
    "free-cards": () => startCards(cardsDeck(), "free"),
    "free-shuffled": () => startCards(cardsDeck(), "free", true),
    "shuffle-cards": shuffleCards,
    "open-deck": scope => {
      cards = null;
      cardsScope = scope;
      cardsList = "all";
      cardsTag = "";
      go("cards");
    },
    "image-quiz": scope => { quiz = null; quizScope = scope; quizTag = ""; quizList = "all"; quizPool = "all"; go("tests"); },
    "image-library": scope => { libraryScope = scope; libraryQuery = ""; libraryTag = ""; libraryStatus = "all"; libraryRegister = ""; libraryPage = 1; go("library"); },
    "open-library": () => openSection("library"),
    "open-tests": () => { quiz = null; go("tests"); },
    home: () => go("home"),
    flip,
    say,
    "rate-card": rating => { if (Object.hasOwn(ratings, rating)) nextCard(rating); },
    "master-card": () => nextCard("master"),
    "card-page": delta => moveCard(Number(delta)),
    "start-quiz": startQuiz,
    pick: value => answerQuiz(value),
    "reveal-answer": () => answerQuiz($("write-answer").value, true),
    "quiz-page": delta => moveQuiz(Number(delta)),
    "quiz-reset": () => { quiz = null; render(); $("quiz-level").focus(); },
    "quiz-mistakes": () => startCards(quizMistakes().map(question => byId.get(question.id)), "mistakes"),
    "master-quiz": () => {
      if(planSession)return knowPlanWord();
      const id = quiz.questions[quiz.index].id;
      saveCard(id, "master");
      removeUnavailableFromQuiz(id);
      render();
      content.querySelector('[data-action="quiz-page"][data-value="1"]')?.focus({ preventScroll: true });
      toast(`«${byId.get(id).en}» отмечено выученным`);
    },
    "library-page": delta => moveLibrary(Number(delta)),
    "library-list": value => {
      if (!Object.hasOwn(lists, value)) return;
      libraryPage = 1;
      go(value === "all" ? "library" : value, false);
      content.querySelector('.library-lists [aria-pressed="true"]')?.focus({ preventScroll: true });
    },
    "study-library": () => startCards(libraryResults(), "free"),
    "restore-word": id => {
      setWordStatus(id, "review");
      render();
      $("library-page-status")?.focus({ preventScroll: true });
      toast("Возвращено в повторение");
    },
    "word-details": id => openWordDetails(id),
    "word-notes": id => openWordDetails(id, true),
    "word-stress": id => {
      openWordDetails(id, true);
      const entry = wordDialog.querySelector(".entry-lexical");
      entry.open = true;
      entry.querySelector('[name="lex-stress"]').focus();
    },
    "insert-stress": (_, control) => {
      const input = control.closest(".entry-stress").querySelector("input");
      input.setRangeText("ˈ", input.selectionStart, input.selectionEnd, "end");
      input.focus();
    },
    "add-word": openAddWord,
    "close-word-dialog": () => wordDialog.close(),
    favorite: toggleFavorite
  };

  function toggleFavorite(id, control) {
    if (!byId.has(id)) return;
    const favorite = !details(id).favorite;
    progress.details[id] = { ...details(id), favorite };
    store();
    render();
    if (wordDialog.contains(control)) {
      control.setAttribute("aria-pressed", String(favorite));
      control.textContent = favorite ? "★ В избранном" : "☆ В избранное";
      return;
    }
    const replacement = [...content.querySelectorAll('[data-action="favorite"]')].find(item => item.dataset.value === id);
    (replacement || $("library-page-status"))?.focus({ preventScroll: true });
  }

  document.addEventListener("click", event => {
    const control = event.target.closest("button");
    if (!control || control.disabled) return;
    if (control.dataset.collection) openCollection(control.dataset.collection);
    else if (control.dataset.view) openSection(control.dataset.view);
    else actions[control.dataset.action]?.(control.dataset.value, control);
  });

  wordDialog.addEventListener("submit", event => {
    event.preventDefault();
    if (event.target.id === "add-word-form") saveNewWord(event.target);
    else if (event.target.id === "word-details-form") saveWordDetails(event.target);
  });

  content.addEventListener("submit", event => {
    if(event.target.id==='recall-form'){event.preventDefault();answerRecall($('recall-answer').value);return;}
    if(event.target.id==='personal-practice-form'){
      event.preventDefault();savePersonalPractice(event.target.dataset.word,$('memory-phrase').value,$('memory-example').value);return;
    }
    if (event.target.id !== "test-form") return;
    event.preventDefault();
    answerQuiz($("write-answer").value);
  });

  content.addEventListener("input", event => {
    if(event.target.id==='recall-answer'&&retrievalMode()){
      const entry=recallEntry();entry.recall??={};entry.recall.draft=event.target.value;
      if(planSession)planModel().save();return;
    }
    if (event.target.id === "write-answer") {
      quiz.questions[quiz.index].draft = event.target.value;
      return;
    }
    if (event.target.id !== "library-query") return;
    libraryQuery = event.target.value;
    libraryPage = 1;
    renderLibrary();
  });

  content.addEventListener("change", event => {
    const { id, value } = event.target;
    if (event.target.dataset.statusWord) {
      const word = event.target.dataset.statusWord;
      setWordStatus(word, value);
      reopenAfterChange(word);
      return;
    }
    const update = {
      "image-topic": () => { imageTopic = value; },
      "daily-level": () => {
        progress.level = value;
        quizScope = value;
        cardsScope = quizScope;
      },
      "daily-limit": () => { progress.limit = Number(value); },
      "daily-tag": () => { progress.dailyTag = value; },
      "cards-level": () => { cardsScope = value; },
      "cards-direction": () => { cardsDirection = value; },
      "cards-list": () => { cardsList = value; },
      "cards-tag": () => { cardsTag = value; },
      "quiz-level": () => { quizScope = value; },
      "quiz-type": () => { quizType = value; },
      "quiz-pool": () => { quizPool = value; },
      "quiz-list": () => { quizList = value; },
      "quiz-tag": () => { quizTag = value; },
      "quiz-size": () => { progress.quizSize = Number(value); store(); },
      "library-level": () => { libraryScope = value; libraryPage = 1; },
      "library-status": () => { libraryStatus = value; libraryPage = 1; },
      "library-field": () => { libraryField = value; libraryPage = 1; },
      "library-tag": () => { libraryTag = value; libraryPage = 1; },
      "library-register": () => { libraryRegister = value; libraryPage = 1; }
    }[id];
    if (!update) return;
    update();
    if (inLibrary()) {
      renderLibrary();
      return;
    }
    if (view === "home") store();
    render();
    $(id)?.focus({ preventScroll: true });
  });

  document.addEventListener("keydown", event => {
    if (document.getElementById("learning-space")?.hidden) return;
    if (view !== "cards" || wordDialog.open || $("voice-dialog")?.open || !currentCard() || event.code !== "Space") return;
    if (event.target.closest?.("button, input, select, a, textarea")) return;
    event.preventDefault();
    flip();
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && view === "home" && displayedDay !== dateKey()) render();
  });

  function dashboardSummary() {
    if(window.WORDROOM_HOME_PROGRESS)return window.WORDROOM_HOME_PROGRESS.summary({[collection]:progress});
    const sets = { words: window.WORDROOM_WORDS, phrasal: phraseData.entries, images: imageData.entries };
    const keys = {words:key, phrasal:phraseKey, images:"wordroom-image-progress-v1"};
    const summary = {};
    for (const [name, base] of Object.entries(sets)) {
      let data = name === collection ? progress : null;
      if (!data) {
        try { data = JSON.parse(localStorage.getItem(keys[name])); } catch { /* Use an empty collection. */ }
      }
      data = data && typeof data === "object" ? data : {};
      const records = data.cards ?? {};
      const items = [...base, ...(Array.isArray(data.custom) ? data.custom : [])];
      const status = id => records[id]?.status ?? (records[id]?.mastered ? "known" : !records[id] ? "new" : records[id].stage < 0 ? "learning" : "review");
      const scope = data.level === "custom" ? "custom" : name === "words" ? exerciseScope(previousScopes[data.level] ?? data.level ?? basicScope) : data.level || "all";
      const limit = Object.hasOwn(wordCounts, data.limit) ? Number(data.limit) : 10;
      const matches = item => scope === "all" || scope === "custom" && item.custom || (name === "words" ? scopeLevels[scope]?.includes(item.level) ?? item.level === scope : name === "images" && scope.startsWith("category:") ? item.tags?.includes(scope.slice(9)) : item.groups?.includes(scope));
      const eligible = items.filter(item => matches(item) && (!data.dailyTag || [...(item.tags ?? []), item.topic, ...(data.details?.[item.id]?.tags ?? [])].some(t => t && norm(t) === norm(data.dailyTag))));
      const activeItems = eligible.filter(item => !["known","paused"].includes(status(item.id)));
      const introduced = eligible.filter(item => records[item.id]?.first === dateKey() && records[item.id]?.introduced).length;
      const fresh = activeItems.filter(item => status(item.id) === "new").slice(0, Math.max(0,limit-introduced)).length;
      const due = activeItems.filter(item => status(item.id) !== "new" && records[item.id]?.due && records[item.id].due <= dateKey()).length;
      summary[name] = {total:items.length,known:items.filter(item => status(item.id)==="known").length,
        due,fresh,level:scope,limit,dailyTag:data.dailyTag || "",favorite:items.filter(item => data.details?.[item.id]?.favorite).length,
        difficult:items.filter(item => (records[item.id]?.mistakes || 0)>0).length};
    }
    return summary;
  }
  function studyState() {
    if(planSession)return {collection,view,scope:"all",finished:!planEntry()&&planModel().translationSummary(planSession).complete,sessionMode:"plan",plan:{kind:planSession.kind,index:planSession.index,step:planSession.step,id:planEntry()?.id,total:planSession.entries.length,phase:planEntry()?'practice':'translation'}};
    const finishedCards = view === "cards" && cards && !currentCard() && cards.assessed.size > 0;
    const finishedQuiz = ["tests","spelling","sentences"].includes(view) && quiz && !quiz.questions[quiz.index] && quiz.questions.some(q => q.answer);
    const scope = view === "cards" ? cardsScope : ["tests","spelling","sentences"].includes(view) ? quizScope : inLibrary() ? libraryScope : progress.level;
    return {collection,view,scope,finished:Boolean(finishedCards || finishedQuiz),sessionMode:cards?.mode,reviewPool:view==='cards'&&cardsList==='review'};
  }
  function announceStudy() {
    if (window.WORDROOM_STUDY && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function")
      window.dispatchEvent(new CustomEvent("wordroom:study-render", {detail:studyState()}));
  }
  window.WORDROOM_STUDY = {
    openPlan:({kind,collection:next=collection})=>openPlanSession(kind,next),
    closePlan(){planSession=null;planPrepared="";},
    summary:dashboardSummary,
    state:studyState,
    scopes(next) {
      if (next === "words") return {...exerciseScopes,custom:"Мои слова"};
      if (next === "phrasal") return {all:"Все глаголы",custom:"Мои глаголы",...Object.fromEntries(Object.entries(phraseGroups).map(([id,g])=>[id,g[0]]))};
      return {all:"Все материалы",custom:"Мои слова",...imageCategories,...Object.fromEntries(imageData.decks.map(d=>[d.id,d.title]))};
    },
    open({collection:next=collection,view:target="home",scope,action}={}) {
      if (Object.hasOwn(collectionNames,next)) openCollection(next);
      if (scope) { cardsScope=quizScope=scope; libraryScope=scope; }
      openSection(Object.hasOwn(names,target)?target:"home");
      if (action === "daily") actions.daily();
      else if (action === "add-word") openAddWord();
      else if (action === "review-pool") {cardsScope='all';cardsList='review';cardsTag='';startCards(cardsDeck(),'free',true);}
    },
    configureDaily(next, values) {
      if (!Object.hasOwn(collectionNames,next)) return;
      const selectedKey = next === "words" ? key : next === "phrasal" ? phraseKey : "wordroom-image-progress-v1";
      let data = next === collection ? progress : null;
      if (!data) { try { data=JSON.parse(localStorage.getItem(selectedKey)); } catch {} }
      data = data && typeof data === "object" ? data : {cards:{},details:{},custom:[]};
      if (Object.hasOwn(wordCounts,values.limit)) data.limit=Number(values.limit);
      if (values.level) data.level=next === "words" && values.level !== "custom" ? exerciseScope(values.level) : values.level;
      if (typeof values.dailyTag === "string") data.dailyTag=values.dailyTag;
      try { localStorage.setItem(selectedKey,JSON.stringify(data)); } catch { toast("Браузер не разрешает сохранить настройки."); }
      if (next === collection) { progress=data; cardsScope=quizScope=progress.level; render(); }
      window.dispatchEvent(new CustomEvent("wordroom:progress"));
    }
  };

  render();
  if (storageProblem) toast("Открой тренажёр в обычном окне браузера, чтобы сохранять прогресс.");
})();
