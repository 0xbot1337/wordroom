import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { render } from 'preact';
import { configureData } from '../src/lib/data.js';
import { createStorage } from '../src/lib/storage.js';
import * as store from '../src/lib/store.js';
import { gapNumber, isRight } from '../src/views/exams/model.js';
import Exams from '../src/views/exams/Exams.jsx';
import Exam from '../src/views/exams/Exam.jsx';
import ExamTopic from '../src/views/exams/ExamTopic.jsx';
import { stepView } from '../src/views/exams/ExamPlan.jsx';

const read = file => JSON.parse(readFileSync('public/data/' + file, 'utf8'));
const index = read(read('manifest.json').files.exams);
const exam = id => index.exams.find(e => e.id === id);
const items = (id, topic) => read(exam(id).topics.find(t => t.id === topic).file).sets[0].items;

it('accepts unordered ENT choices but respects the order of pairs', () => {
  const [multi] = items('ent','multiple');
  expect(isRight(multi,'ca')).toBe(true);
  expect(isRight(multi,'A')).toBe(false);
  const [pair] = items('ent','pairs');
  expect(isRight(pair,'CA')).toBe(true);
  expect(isRight(pair,'AC')).toBe(false);
});

it('highlights all EGE gaps and accepts their keys', () => {
  let n = 19;
  for (const topic of ['forms','derivation','vocabulary']) {
    for (const q of items('ege',topic)) {
      expect(gapNumber(q.q)).toBe(n++);
      expect(isRight(q,q.type === 'choice' ? q.answer : q.answers[0])).toBe(true);
    }
  }
  expect(n).toBe(37);
});

it('opens published starter courses and every topic without dangling mock links', async () => {
  store.__resetStore({ storage: createStorage({ memory: true }) });
  await store.load();
  const base = 'http://test.local/data/';
  configureData({ base, fetch: async url => ({ ok:true, status:200, headers:{ get:()=> 'application/json' },
    json:async()=>read(String(url).replace(base,'')) }) });
  const root = document.body.appendChild(document.createElement('div'));
  const show = async (view,title) => {
    render(null,root);
    render(view,root);
    await vi.waitFor(() => expect(root.textContent).toContain(title), {interval:15});
  };
  try {
    await show(<Exams/>,exam('ent').title);
    expect(root.textContent).toContain(exam('ege').title);
    for(const id of ['ent','ege','oge','first','advanced','proficiency','det']) {
      const e = exam(id);
      await show(<Exam params={{exam:id}}/>, e.title);
      expect(root.textContent).not.toContain('Полные тесты');
      expect(stepView(e,{kind:'test'}).to).toContain('?view=practice');
      for(const t of e.topics) await show(<ExamTopic params={{exam:id,topic:t.id}}/>, t.title);
    }
  } finally { render(null,root); root.remove(); }
},15000);
