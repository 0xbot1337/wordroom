(() => {
  'use strict';
  const surfaces = '.deck-card,.plan-card,#learning-space .level-card,#learning-space .image-deck,#learning-space .word-row,#learning-space .hero,.music-player';
  const controls = 'button:not(.flash):not(.deck-title-button):not(.lex-link):not(.goal-value):not(.logo),a.pill-button,.references-top>a,summary';
  const routes = '.deck-card,.plan-card,.image-deck,.word-row,.hero,.notes-panel';
  const interactive = 'button,a,input,select,textarea,label,summary,details,[contenteditable="true"]';
  let scheduled = false;
  let pointer = null;
  function tone(element, surface) {
    // Classify the component state, never a colour midway through a transition.
    if(surface&&element.matches('.featured,.hero,.music-player'))return 'blue';
    if(!surface){
      const face=element.closest('.flash-face');
      if(face){
        const blueFace=face.classList.contains('flash-back')!==(document.documentElement.dataset.theme==='dark');
        return blueFace?'light':'blue';
      }
      if(element.matches('.music-play,.duration.active'))return 'light';
      if(element.matches('.primary,.new-button,.timer-main,.rail-button.active,.favorite[aria-pressed="true"]'))return 'blue';
      if(element.matches('.collection-nav button[aria-pressed="true"],.practice-nav button[aria-current="page"],.tabs button[aria-pressed="true"]'))return 'blue';
      if(element.closest('.music-player,.schedule,.notes-panel,.focus-panel,.plan-card.featured'))return 'blue';
    }
    return document.documentElement.dataset.theme==='dark'?'blue':'light';
  }
  function target(card) {
    if(card.matches('.deck-card'))return card.querySelector('[data-module]');
    if(card.matches('.plan-card'))return card.querySelector('[data-start-task]');
    if(card.matches('.image-deck'))return card.querySelector('[data-action="open-deck"]');
    if(card.matches('.word-row'))return card.querySelector('[data-action="word-details"]');
    if(card.matches('.hero'))return card.querySelector('[data-action="daily"],[data-action="open-library"]');
    if(card.matches('.notes-panel'))return card.querySelector('#all-notes');
    return null;
  }
  function mark(element,surface) {
    const attribute=surface?'data-surface-tone':'data-control-tone';
    const next=tone(element,surface);
    if(element.getAttribute(attribute)!==next)element.setAttribute(attribute,next);
  }
  function refresh() {
    scheduled=false;
    document.querySelectorAll('.focus-panel,.notes-panel,.note-goal,.note-paper,.home-daily-settings,.flash-face,#learning-space .lex-block,#learning-space .stat,dialog').forEach(element=>element.removeAttribute('data-surface-tone'));
    document.querySelectorAll('.deck-title-button,.flash,.lex-link,.goal-value,input,select,textarea').forEach(element=>element.removeAttribute('data-control-tone'));
    document.querySelectorAll(surfaces).forEach(element=>mark(element,true));
    document.querySelectorAll(controls).forEach(element=>mark(element,false));
    document.querySelectorAll(routes).forEach(card=>{
      if(target(card))card.setAttribute('data-card-route','');
    });
  }
  function schedule() {if(!scheduled){scheduled=true;requestAnimationFrame(refresh);}}
  document.addEventListener('pointerdown',event=>{pointer={x:event.clientX,y:event.clientY,time:performance.now()};},{passive:true});
  document.addEventListener('click',event=>{
    if(event.defaultPrevented||event.button!==0||!(event.target instanceof Element))return;
    if(event.target.closest(interactive))return;
    if(pointer&&performance.now()-pointer.time<3000&&Math.hypot(event.clientX-pointer.x,event.clientY-pointer.y)>8)return;
    if(window.getSelection()?.toString())return;
    const card=event.target.closest(routes);
    if(!card)return;
    const button=target(card);
    if(!button||button.disabled)return;
    button.click();
  });
  const observer=new MutationObserver(schedule);
  observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['class','aria-pressed','aria-current','data-theme']});
  refresh();
})();
