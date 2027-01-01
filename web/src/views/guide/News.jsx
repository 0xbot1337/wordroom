// A short note about the last big update, on «Сегодня» until it is closed (settings.readNews).
import { X } from 'lucide-preact';
import { IconButton } from '../../components/index.js';
import { settings, updateSettings } from '../../lib/store.js';
import { GERMAN_TOUR, TOUR_STEPS, startTour } from './tour.js';

export const release = 'ct-2027-01-01';

export function News() {
  if (settings.value.readNews === release) return null;
  const read = () => updateSettings({ readNews: release });
  return (
    <aside class="wr-news" aria-label="Что нового">
      <div>
        <strong>Подготовка к ЦТ и ЦЭ стала цельной</strong>
        <p>Назови дату экзамена, и появится <a href="#/exams/ct/plan" onClick={read}>план по дням</a>. <a href="#/exams/ct/map" onClick={read}>Карта готовности</a> покажет слабые места, <a href="#/exams/ct/errors" onClick={read}>ошибки</a> вернутся в новых предложениях, а полный вариант можно решить строго по времени или без спешки.</p>
        <button type="button" class="wr-news__tour" onClick={() => { read(); startTour(settings.peek().course === 'de' ? GERMAN_TOUR : TOUR_STEPS); }}>Показать, что где</button>
      </div>
      <IconButton icon={X} label="Закрыть новости" onClick={read} />
    </aside>
  );
}
