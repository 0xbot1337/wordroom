// Study engine UI: exercises, session player, word details. See README.md in this folder.
//   import { SessionPlayer, loadCollection, WordDetails } from '../../study/index.js';
import './study.css';

export { SessionPlayer, queueLabel } from './SessionPlayer.jsx';
export { SessionSummary } from './SessionSummary.jsx';
export { IntroCard } from './IntroCard.jsx';
export { FlashCard, ratingOptions } from './FlashCard.jsx';
export { ChoiceExercise, OptionList, ListenButtons } from './ChoiceExercise.jsx';
export { TypeExercise, TypedAnswer, checkEnglish, isNearMiss } from './TypeExercise.jsx';
export { ListenExercise, listeningSentence } from './ListenExercise.jsx';
export { SentenceExercise, ClozeSentence } from './SentenceExercise.jsx';
export { WordDetails, WordDetailsView, LemmaLink, ExampleSource, srsSummary } from './WordDetails.jsx';
export { WordSheet } from './WordSheet.jsx';

export {
  COLLECTIONS, keyOf, parseKey, adaptWord, adaptPhrasal, adaptImage, adaptCustom, normalizeDetails,
  makeCollection, mergeCollections, loadCollection, resolveItem, resolveItems,
} from './adapters.js';
export { loadDetails, peekDetails, prefetchDetails, useDetails } from './details.js';
export { buildCloze, hasSentence, sentenceForms, fallbackCloze } from './cloze.js';
export { pickDistractors, buildOptions, buildSentenceOptions } from './distractors.js';
export {
  PRACTICE_STEPS, toSession, createPracticeSession, advance, stepView, practiceWrites, sessionStats,
  nextDueCounts, chooseExercise,
} from './engine.js';
export { persistEvents, persistTime } from './persist.js';
export { formatInterval, mainRu, otherRu } from './text.js';
