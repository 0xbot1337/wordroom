import {it,expect} from 'vitest';
import {render} from 'preact';
import {act} from 'preact/test-utils';
import {SenseCards} from '../src/study/WordDetails.jsx';

it('compares a new pair without losing the other meanings', async()=>{
  const root=document.createElement('div');
  document.body.appendChild(root);
  const senses=['a seat','a position','a place'].map(def=>({def,pos:'noun',ex:[]}));
  try{
    await act(()=>render(<SenseCards senses={senses} item={{en:'seat'}} details={{}} level={1}/>,root));
    expect(root.querySelector('h2').textContent).toBe('Как меняется смысл');
    const cards=()=>[...root.querySelectorAll('.wd-sense__def')].map(e=>e.textContent);
    expect(cards()).toEqual(['a seat','a position']);
    await act(()=>root.querySelector('[role=combobox]').click());
    await act(()=>document.querySelectorAll('[role=option]')[2].click());
    expect(cards()).toEqual(['a place','a position']);
    await act(()=>[...root.querySelectorAll('button')].find(x=>x.textContent.includes('Все значения')).click());
    expect(cards()).toHaveLength(3);
  }finally{render(null,root);root.remove()}
});
