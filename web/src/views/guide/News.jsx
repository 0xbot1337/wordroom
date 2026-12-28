// A short note about the last big update, on «Сегодня» until it is closed (settings.readNews).
import { X } from 'lucide-preact';
import { IconButton } from '../../components/index.js';
import { settings, updateSettings } from '../../lib/store.js';
import { GERMAN_TOUR, TOUR_STEPS, startTour } from './tour.js';

export const release = 'more-2026-12-28';

export function News() {
  if (settings.value.readNews === release) return null;
  const read = () => updateSettings({ readNews: release });
  return (
    <aside class="wr-news" aria-label="Что нового">
      <div>
        <strong>Статистика стала подробнее</strong>
        <p>После входа в аккаунт сайт запоминает время, устройство и IP-адрес посещений, их видно в <a href="#/stats" onClick={read}>статистике</a>. 1-го числа придут итоги месяца. Обновлена <a href="./privacy.html">политика конфиденциальности</a>. Ещё появились <a href="#/history" onClick={read}>история английского</a>, <a href="#/settings/look" onClick={read}>старое оформление</a>, новые языки и колода для Anki.</p>
        <button type="button" class="wr-news__tour" onClick={() => { read(); startTour(settings.peek().course === 'de' ? GERMAN_TOUR : TOUR_STEPS); }}>Показать, что где</button>
      </div>
      <IconButton icon={X} label="Закрыть новости" onClick={read} />
    </aside>
  );
}
