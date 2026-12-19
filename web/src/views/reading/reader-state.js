import {createStore,get,set,del} from 'idb-keyval';
import {user} from '../../lib/store.js';
let db;
const local=()=>db??=createStore('wordroom-books','documents');
export const owner=()=>String(user.peek()?.id??'guest');
export function saveBook(book){return set(owner(),book,local())}
export async function savedBook(){return get(owner(),local())}
export async function dropBook(){return del(owner(),local())}
export function position(value) {
 const key='wr-read-2:'+owner();
 try{
   if(value===null)sessionStorage.removeItem(key);
   else if(value)sessionStorage.setItem(key,JSON.stringify(value));
   else return JSON.parse(sessionStorage.getItem(key)||'null');
 }catch{}
}
