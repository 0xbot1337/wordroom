import {it,expect,vi,afterEach} from 'vitest';
import {render} from 'preact';
import {act} from 'preact/test-utils';
import {CustomMinutes} from '../src/components/CustomMinutes.jsx';
import {CountStepper} from '../src/components/CountStepper.jsx';
import {translations} from '../src/study/text.js';
import {buildOptions} from '../src/study/distractors.js';
import {scanWords} from '../src/lib/scan-words.js';
import {api} from '../src/lib/api.js';
import {DURATIONS,normalizeDuration} from '../src/views/focus/focus-logic.js';
afterEach(()=>{render(null,document.body);vi.unstubAllGlobals()});
it('keeps senses distinct, includes extra meanings and filters ambiguous answers',()=>{
 const a={key:'a',en:'bank',ru:'банк; берег'};
 expect(translations(a,{senses:[{ru:'Банк'},{ru:'отмель'}]},Infinity)).toEqual(['банк','берег','отмель']);
 const opts=buildOptions(a,[{key:'b',en:'shore',ru:'побережье; берег'},{key:'c',en:'chair',ru:'стул; кресло'}]);
 expect(opts.map(o=>o.text).sort()).toEqual(['банк; берег','стул; кресло']);
});
it('scans all pages locally, excluding known words and obvious identifiers',async()=>{
 expect(await scanWords([['Alex knows off-peak, blue99, and me@mail.com.'],['off-peak! https://some.site foo_bar notebook']],new Set(['knows','and']),new AbortController().signal)).toEqual(['off-peak','notebook']);
});
it('does not send session or source metadata for anonymous submissions',async()=>{
 const fetch=vi.fn(async()=>new Response('{"accepted":1}',{headers:{'content-type':'application/json'}}));
 vi.stubGlobal('fetch',fetch);
 await api.post('/api/word-suggestions/anonymous',{words:['sundialkit']},{anonymous:true});
 const request=fetch.mock.calls[0][1];
 expect(request.credentials).toBe('omit');
 expect(request.headers.Authorization).toBeUndefined();
 expect(request.referrerPolicy).toBe('no-referrer');
 expect(JSON.parse(request.body)).toEqual({words:['sundialkit']});
});
it('applies custom minutes only on confirmation and supports long sessions',()=>{
 expect(DURATIONS).toEqual(expect.arrayContaining([60,90]));
 for(const n of [60,90,133])expect(normalizeDuration(n)).toBe(n);
 const save=vi.fn();
 act(()=>render(<CustomMinutes value={15} choices={DURATIONS} onChange={save}/>,document.body));
 act(()=>document.querySelector('button').click());
 const field=document.querySelector('input');
 const type=value=>act(()=>{field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}))});
 type('241');expect(document.querySelector('button').disabled).toBe(true);
 type('73');expect(save).not.toHaveBeenCalled();
 act(()=>document.querySelector('button').click());expect(save).toHaveBeenCalledWith(73);
});
it('sets a number with buttons, by typing and with the arrows; the top one means «no limit»',async()=>{
 let value=10;
 const steps=[0,5,10,20,1000];
 const show=()=>act(()=>render(<CountStepper label="Повторений" value={value} steps={steps} all={1000} onChange={n=>{value=n;show()}}/>,document.body));
 show();
 const field=document.querySelector('input');
 const [less,more]=document.querySelectorAll('button');
 const type=text=>{act(()=>field.dispatchEvent(new Event('focus')));act(()=>{field.value=text;field.dispatchEvent(new Event('input',{bubbles:true}))});act(()=>field.dispatchEvent(new Event('blur')))};
 const key=name=>act(()=>field.dispatchEvent(new KeyboardEvent('keydown',{key:name,bubbles:true,cancelable:true})));
 more.click();expect(value).toBe(20);
 more.click();expect([value,field.value,more.getAttribute('aria-disabled')]).toEqual([1000,'Все','true']);more.click();expect(value).toBe(1000);
 type('7');expect([value,field.value]).toEqual([7,'7']);
 less.click();expect(value).toBe(5);
 key('ArrowUp');expect(value).toBe(10);
 type('99999');expect(value).toBe(1000); // never above the top
 type('');expect(value).toBe(1000); // an empty field changes nothing
 type('абв');expect(value).toBe(1000);
 type('0');expect([value,less.getAttribute('aria-disabled')]).toEqual([0,'true']);
 // a look into the field saves nothing: the settings of another device could be newer
 const before=value;value='untouched';act(()=>field.dispatchEvent(new Event('focus')));act(()=>field.dispatchEvent(new Event('blur')));expect(value).toBe('untouched');value=before;
 expect(document.querySelector('label').htmlFor).toBe(field.id);
});
