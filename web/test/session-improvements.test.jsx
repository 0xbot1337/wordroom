import {it,expect,vi,afterEach} from 'vitest';
import {render} from 'preact';
import {act} from 'preact/test-utils';
import {CustomMinutes} from '../src/components/CustomMinutes.jsx';
import {translations} from '../src/study/text.js';
import {buildOptions} from '../src/study/distractors.js';
import {scanWords} from '../src/lib/scan-words.js';
import {api} from '../src/lib/api.js';
import {DURATIONS,minutesOf} from '../src/lib/daily-plan.js';
import {normalizeDuration} from '../src/views/focus/focus-logic.js';
afterEach(()=>{render(null,document.body);vi.unstubAllGlobals()});
it('keeps senses distinct, includes extra meanings and filters ambiguous answers',()=>{
 const a={key:'a',en:'bank',ru:'банк; берег'};
 expect(translations(a,{senses:[{ru:'Банк'},{ru:'отмель'}]})).toEqual(['банк','берег','отмель']);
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
 for(const n of [60,90,133])expect([minutesOf(n),normalizeDuration(n)]).toEqual([n,n]);
 const save=vi.fn();
 act(()=>render(<CustomMinutes value={15} choices={DURATIONS} onChange={save}/>,document.body));
 act(()=>document.querySelector('button').click());
 const field=document.querySelector('input');
 const type=value=>act(()=>{field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}))});
 type('241');expect(document.querySelector('button').disabled).toBe(true);
 type('73');expect(save).not.toHaveBeenCalled();
 act(()=>document.querySelector('button').click());expect(save).toHaveBeenCalledWith(73);
});
