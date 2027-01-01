// What the day of the learner says about words: cards answered today, whatever page they were answered on.
import { daily } from '../../../lib/store.js';

export const wordsToday = (today) => { const d = daily.value; return d?.date === today ? (d.reviewsDone ?? 0) + (d.newDone ?? 0) : 0; };
