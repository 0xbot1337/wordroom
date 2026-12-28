// A short note about the last big update, on «Сегодня» until it is closed (settings.readNews).
import { X } from 'lucide-preact';
import { IconButton } from '../../components/index.js';
import { settings, updateSettings } from '../../lib/store.js';
import { GERMAN_TOUR, TOUR_STEPS, startTour } from './tour.js';

export const release = 'route-2026-12-28';

export function News() {
  if (settings.value.readNews === release) return null;
  const read = () => updateSettings({ readNews: release });
  return (
    <aside class="wr-news" aria-label="Что нового">
      <div>
        <strong>Один план на день вместо россыпи разделов</strong>
        <p>Укажи цель и время, и «Сегодня» само разделит минуты между словами, грамматикой, чтением, слухом и речью. Появились <a href="#/themes" onClick={read}>занятия по темам</a>, <a href="#/dialogs" onClick={read}>свободные диалоги</a>, <a href="#/writing" onClick={read}>письмо</a>, <a href="#/confusing" onClick={read}>похожие слова</a>, полка для книг EPUB и PDF, тетрадь ошибок к экзамену и <a href="#/report" onClick={read}>отчёт за неделю</a>. Меню можно включить на английском в <a href="#/settings" onClick={read}>настройках</a>.</p>
        <button type="button" class="wr-news__tour" onClick={() => { read(); startTour(settings.peek().course === 'de' ? GERMAN_TOUR : TOUR_STEPS); }}>Показать, что где</button>
      </div>
      <IconButton icon={X} label="Закрыть новости" onClick={read} />
    </aside>
  );
}
