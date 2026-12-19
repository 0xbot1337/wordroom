import {lessonDraft, user, saveLesson} from '../lib/store.js';
import {dayKey} from '../lib/date.js';

export function draftForToday(){
  const saved=lessonDraft.value;
  return saved?.v===1 && saved.date===dayKey() && saved.owner===(user.value?.id ?? null)
    && Array.isArray(saved.session?.queue) && Array.isArray(saved.session?.log) && saved.session.words
    ? saved : null;
}
export function checkpoint(session, {quiet=false,activities=[],id}){
  if (!session) return;
  saveLesson({v:1,date:dayKey(),owner:user.peek()?.id??null,id,session,quiet,activities});
}
export const planHelp='Число слов — ориентир. Учитываем время, повторы и твой темп. Каждое слово считаем один раз, затем закрепляем в заданиях.';
