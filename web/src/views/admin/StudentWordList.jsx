// Rows of a student's words with a tick for the lesson. Shared by the words, folders and overview tabs.
import { Chip, LevelChip } from '../../components/index.js';
import { formatDay } from '../../lib/date.js';
import { countLabel } from '../../lib/labels.js';
import { isGerman } from './StudentData.js';

const STATUSES = { learning: ['Учит', 'warn'], review: ['Повторяет', 'accent'], known: ['Знает', 'good'], paused: ['Отложено', 'neutral'] };
const ASSIGNED = { new: 'Назначено, ученик ещё не ответил', added: 'Назначено и добавлено', dismissed: 'Назначено, ученик отказался' };

/** picked: Map key → word; onToggle(word). `recent` and `weak` say why a word was offered for the lesson. */
export function StudentWordList({ words, picked, onToggle, empty }) {
  if (!words.length) return <p>{empty}</p>;
  return (
    <ul class="st-words">
      {words.map((w) => (
        <li key={w.key} class="st-word">
          <label class="st-word__pick">
            <input type="checkbox" checked={picked.has(w.key)} onChange={() => onToggle(w)} />
            <span class="st-word__text">
              <span class="st-word__en" lang={isGerman(w.key) ? 'de' : 'en'}>{w.en}</span>
              {w.ru && <span class="st-word__ru">{w.ru}</span>}
            </span>
          </label>
          <div class="st-word__meta">
            {w.level && <LevelChip level={w.level} size="s" />}
            {w.key.startsWith('custom:') && <Chip size="s">Своё слово</Chip>}
            {STATUSES[w.status] && <Chip size="s" tone={STATUSES[w.status][1]}>{STATUSES[w.status][0]}</Chip>}
            {w.recent && <Chip size="s" tone="accent">Недавнее</Chip>}
            {w.weak && <Chip size="s" tone="warn">Слабое</Chip>}
            {w.hard && <Chip size="s" tone="bad">Трудное</Chip>}
            {w.fav && <Chip size="s">В избранном</Chip>}
            {w.waiting && <Chip size="s">Ещё не начато</Chip>}
            {w.firstSeen && <small>{w.waiting ? 'Добавлено' : 'Начато'} {formatDay(w.firstSeen)}</small>}
            {w.lapses > 0 && <small>{countLabel(w.lapses, ['раз забыто', 'раза забыто', 'раз забыто'])}</small>}
            {w.fails > 0 && <small>{countLabel(w.fails, ['ошибка', 'ошибки', 'ошибок'])} за 90 дней</small>}
            {w.usedOn && <small>На уроке {formatDay(w.usedOn)}{w.times > 1 ? `, всего ${countLabel(w.times, ['раз', 'раза', 'раз'])}` : ''}</small>}
            {w.assigned && <small>{ASSIGNED[w.assigned]}</small>}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** «Назад / Дальше» of a paged list, or nothing when one page is enough. */
export function StudentPager({ page, pageSize, total, onPage, disabled }) {
  const pages = Math.ceil(total / pageSize);
  if (pages < 2) return null;
  return (
    <div class="desk-row">
      <button type="button" disabled={disabled || !page} onClick={() => onPage(page - 1)}>Назад</button>
      <span>{page + 1} из {pages}</span>
      <button type="button" disabled={disabled || page + 1 >= pages} onClick={() => onPage(page + 1)}>Дальше</button>
    </div>
  );
}
