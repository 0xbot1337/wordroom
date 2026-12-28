// A section that is not filled yet: says so honestly and tells what will be here.
import { Hammer } from 'lucide-preact';
import { LANGUAGE_EXAMS } from './starter.js';
import './languages.css';

export const SoonBadge = () => <span class="soon-badge"><Hammer aria-hidden="true" />В разработке</span>;

const PLANS = {
  history: 'короткие главы об истории языка с переводом и вопросами.',
  practice: 'Карточки, выбор ответа, написание слов и предложения.', grammar: 'Короткие уроки с примерами и упражнениями по уровням.',
  reading: 'Тексты по уровням с вопросами и словами.', listening: 'Слова и фразы на слух и диктант.', speaking: 'Темы, вопросы, полезные фразы и диалоги.',
  coach: 'Слова и темы, в которых были ошибки.', library: 'Словарь с переводом, примерами и озвучкой.', folders: 'Списки слов по темам.',
  collocations: 'Какие слова ставят вместе.', prepositions: 'Слова, за которыми идёт свой предлог.', phrasal: 'Глаголы, которые меняют значение вместе с другим словом.',
  images: 'Слова по иллюстрациям, без перевода.', map: 'Как слова связаны между собой.', exams: 'Разбор заданий, тренировки и полные варианты.',
  learn: 'Повторение и новые слова каждый день.', stats: 'Повторения по дням, память и уровни.', test: 'Короткий тест, который подскажет уровень.',
};

export function Soon({ lang, section, home }) {
  return (
    <section class="card card--pad-l soon">
      <SoonBadge />
      <h2>Раздел ещё не заполнен</h2>
      <p>Что здесь появится: {PLANS[section] ?? 'материалы курса.'}</p>
      {section === 'exams' && LANGUAGE_EXAMS[lang] && <ul class="soon__list">{LANGUAGE_EXAMS[lang].map((e) => <li key={e}>{e}</li>)}</ul>}
      {home && <a class="btn btn--secondary" href={home}>На главную курса</a>}
    </section>
  );
}
