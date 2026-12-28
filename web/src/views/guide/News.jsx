// A short note about the last big update, on «Сегодня» until it is closed (settings.readNews).
import { X } from 'lucide-preact';
import { IconButton } from '../../components/index.js';
import { settings, updateSettings } from '../../lib/store.js';
import { GERMAN_TOUR, TOUR_STEPS, startTour } from './tour.js';

export const release = 'look-2026-12-27';

export function News() {
  if (settings.value.readNews === release) return null;
  const read = () => updateSettings({ readNews: release });
  return (
    <aside class="wr-news" aria-label="Что нового">
      <div>
        <strong>Сайт стал проще</strong>
        <p>В меню всего несколько разделов, а статистика, настройки и гайд теперь в «Профиле». Ещё можно <a href="#/settings/look" onClick={read}>выбрать оформление</a> под себя.</p>
        <button type="button" class="wr-news__tour" onClick={() => { read(); startTour(settings.peek().course === 'de' ? GERMAN_TOUR : TOUR_STEPS); }}>Показать, что где</button>
      </div>
      <IconButton icon={X} label="Закрыть новости" onClick={read} />
    </aside>
  );
}
