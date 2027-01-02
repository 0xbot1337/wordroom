// «Что нового в Wordroom 2» — the old «С возвращением» dialog rewritten for version 2.
// Opening it sets focus.seenIntro (the old flag), so a «new» dot can be hidden by the shell.
// The sync item is shown only where a server exists (no claims about missing features).
import { useEffect } from 'preact/hooks';
import { CalendarCheck, BookOpen, Orbit, CloudDownload, RefreshCw, ClipboardCheck, Headphones, History, Palette } from 'lucide-preact';
import { Button, Dialog } from '../../components/index.js';
import { focus, updateFocus } from '../../lib/store.js';
import { serverAvailable } from '../../lib/api.js';
import './focus.css';

export const WHATS_NEW = [
  { id: 'plan', icon: CalendarCheck, title: 'Одно занятие в день', text: 'На главной — план на сегодня: повторения и новые слова одной кнопкой. Каждое новое слово проходит знакомство, выбор перевода, аудирование и написание.' },
  { id: 'fsrs', icon: History, title: 'Умные повторения', text: 'Интервалы считает метод FSRS: слово возвращается, когда ты вот-вот его забудешь. В настройках можно выбрать, насколько надёжно помнить слова.' },
  { id: 'dictionary', icon: BookOpen, title: 'Словарь A1–C2', text: 'У слов появились определения, примеры с переводом, формы, синонимы и «не путать». Свои слова, заметки и списки остались.' },
  { id: 'map', icon: Orbit, title: 'Карта слов', text: 'Слова, связанные по смыслу, собраны в созвездия: открой карту и иди от слова к слову.' },
  { id: 'placement', icon: ClipboardCheck, title: 'Тест уровня', text: 'За несколько минут покажет, с какого уровня начать.' },
  { id: 'offline', icon: CloudDownload, title: 'Работает без интернета', text: 'Сайт можно установить как приложение и скачать уровни с озвучкой в разделе «Офлайн-режим».' },
  { id: 'v2', icon: Palette, title: 'Оформление «Wordroom 2.0»', text: 'Своя главная со стеклянными панелями и шапка с таймером и музыкой. Включается в разделе «Оформление», вернуть прежний вид можно там же.' },
  { id: 'sync', icon: RefreshCw, title: 'Вход и синхронизация', text: 'Войди по почте или через Telegram — прогресс будет на всех твоих устройствах. Без входа всё по-прежнему хранится на этом устройстве.', needsServer: true },
  { id: 'focus', icon: Headphones, title: 'Фокус рядом, но не мешает', text: 'Музыка, таймер и заметки живут в панели «Фокус». Во время занятия она скрыта, а музыка звучит тише, чтобы было слышно слова.' },
];

/** Items to show: the sync item only when a server is (or may be) available. */
export const whatsNewItems = (server = serverAvailable.value) => WHATS_NEW.filter((i) => !i.needsServer || server !== false);

export function WhatsNewDialog({ open, onClose }) {
  useEffect(() => {
    if (open && !focus.value.seenIntro) updateFocus({ seenIntro: true });
  }, [open]);
  const items = whatsNewItems();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Что нового в Wordroom 2"
      description="Твой прогресс, свои слова и заметки со старого сайта перенесены автоматически."
      footer={<Button onClick={onClose}>Понятно</Button>}
    >
      <ul class="fx-news">
        {items.map(({ id, icon: Icon, title, text }) => (
          <li key={id} class="fx-news__item">
            <span class="fx-news__icon" aria-hidden="true"><Icon /></span>
            <div class="fx-news__text">
              <p class="fx-news__title">{title}</p>
              <p class="muted">{text}</p>
            </div>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

export default WhatsNewDialog;
