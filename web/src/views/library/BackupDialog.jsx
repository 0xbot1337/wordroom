// «Экспорт и импорт»: JSON backup of all learner data, restore with last-writer-wins merge,
// CSV of the learner's word list.
import { useRef, useState } from 'preact/hooks';
import { Download, Upload, FileSpreadsheet } from 'lucide-preact';
import { Button, Dialog } from '../../components/index.js';
import * as store from '../../lib/store.js';
import { countLabel, formatNumber, WORD_FORMS } from '../../lib/labels.js';
import { formatDay } from '../../lib/date.js';
import { toastError, toastSuccess } from '../../lib/toast.js';
import {
  currentBackup, parseBackup, previewImport, applyBackup, buildCsv, downloadText, backupFileName, csvFileName, BackupError,
} from './backup.js';
import { loadEntries, collectionsFor } from './entries.js';
import { ankiPackage, ankiRows, ankiText } from './anki.js';
import { getLevel } from '../../lib/data.js';
import { LEVELS } from '../../lib/labels.js';
import { loadCollection } from '../../study/adapters.js';

const REVIEW_LOG_FORMS = ['запись', 'записи', 'записей'];

/** Dictionary lookup for the CSV: loads the collections the learner's items belong to. */
async function csvLookup() {
  const map = new Map();
  const cols = collectionsFor(store.progress.value, (p) => p.c !== 'custom');
  const loaded = await Promise.allSettled(cols.map((c) => loadEntries(c)));
  for (const r of loaded) if (r.status === 'fulfilled') for (const e of r.value) map.set(e.key, e);
  return (key) => map.get(key) ?? null;
}

/** Rows for Anki: with transcription and an example, so whole level files are read instead of the search list. */
async function loadAnkiRows() {
  const items = [...store.progress.value.values()];
  const map = new Map();
  const cols = collectionsFor(store.progress.value, (p) => p.c !== 'custom');
  for (const c of cols) {
    if (c === 'words') {
      const files = await Promise.all(LEVELS.map((l) => getLevel(l, { dictionary: true })));
      for (const f of files) for (const w of f.words ?? f) map.set(`words:${w.id}`, w);
    } else for (const it of (await loadCollection(c)).items) map.set(`${c}:${it.id}`, it);
  }
  return ankiRows(items, (key) => map.get(key) ?? null);
}

export function BackupDialog({ open, onClose }) {
  const fileRef = useRef(null);
  const [pending, setPending] = useState(null); // { backup, preview, name }
  const [error, setError] = useState('');
  const [csvBusy, setCsvBusy] = useState(false);

  const close = () => { setPending(null); setError(''); onClose?.(); };

  const exportJson = () => {
    const data = currentBackup();
    downloadText(JSON.stringify(data), backupFileName(), 'application/json');
    toastSuccess(`Резервная копия сохранена: ${backupFileName()}`);
  };

  const exportCsv = async () => {
    setCsvBusy(true);
    try {
      const lookup = await csvLookup();
      downloadText(buildCsv(store.progress.value.values(), lookup), csvFileName(), 'text/csv');
      toastSuccess(`Список слов сохранён: ${csvFileName()}`);
    } catch {
      toastError('Не получилось собрать список слов. Проверь соединение и попробуй ещё раз.');
    } finally {
      setCsvBusy(false);
    }
  };

  const [ankiBusy, setAnkiBusy] = useState(false);
  const anki = async (how) => {
    setAnkiBusy(true);
    try {
      const rows = await loadAnkiRows();
      if (!rows.length) { toastError('Пока нечего выгружать: начни учить слова или добавь их в избранное.'); return; }
      if (how === 'copy') {
        await navigator.clipboard.writeText(ankiText(rows));
        toastSuccess(`Скопировано: ${countLabel(rows.length, WORD_FORMS)}`);
      } else {
        downloadText(await ankiPackage(rows), 'wordroom.apkg', 'application/octet-stream');
        toastSuccess(`Колода сохранена: ${countLabel(rows.length, WORD_FORMS)}`);
      }
    } catch { toastError('Не получилось собрать колоду. Проверь соединение и попробуй ещё раз.'); } finally { setAnkiBusy(false); }
  };

  const pick = () => { setError(''); fileRef.current?.click(); };

  const onFile = async (e) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    try {
      const backup = parseBackup(await file.text());
      const preview = previewImport(backup, {
        progress: store.progress.value, german: store.german.value, theory: store.theory.value, settings: store.settings.value, daily: store.daily.value, focus: store.focus.value, reviews: store.reviews.value,
      });
      setPending({ backup, preview, name: file.name });
    } catch (err) {
      setPending(null);
      setError(err instanceof BackupError ? err.message : 'Не получилось прочитать файл. Попробуй выбрать его ещё раз.');
    }
  };

  const restore = () => {
    if (!pending) return;
    const res = applyBackup(pending.backup);
    const parts = [];
    if (res.items) parts.push(countLabel(res.items, WORD_FORMS));
    if (res.de) parts.push('немецких записей — '+res.de);
    if (res.theory) parts.push('уроки и маршрут');
    if (res.settings) parts.push('настройки');
    if (res.focus) parts.push('заметки «Фокуса»');
    if (res.reviews) parts.push(`${countLabel(res.reviews, REVIEW_LOG_FORMS)} истории`);
    toastSuccess(parts.length ? `Восстановлено: ${parts.join(', ')}.` : 'На устройстве уже всё новее, чем в копии: ничего не изменилось.');
    setPending(null);
    onClose?.();
  };

  const p = pending?.preview;
  const changes = p ? p.added + p.newer : 0;

  return (
    <Dialog open={open} onClose={close} title="Экспорт и импорт" description="Сохрани свой прогресс в файл или перенеси его на другое устройство без входа в аккаунт." class="bk-dialog">
      {!pending && (
        <div class="bk-list">
          <section class="bk-item" aria-labelledby="bk-json">
            <div class="bk-item__text">
              <h3 id="bk-json" class="bk-item__title">Резервная копия</h3>
              <p class="bk-item__desc">Прогресс английского и немецкого, свои слова, заметки, грамматика, разговор, маршрут, настройки и история повторений. В JSON нет аккаунта, серверных папок и публикаций, временных черновиков и офлайн-файлов. Храни файл в безопасном месте.</p>
            </div>
            <Button variant="secondary" icon={Download} onClick={exportJson}>Скачать резервную копию</Button>
          </section>
          <section class="bk-item" aria-labelledby="bk-restore">
            <div class="bk-item__text">
              <h3 id="bk-restore" class="bk-item__title">Восстановить из файла</h3>
              <p class="bk-item__desc">Данные объединятся: для каждого слова останется более новая версия — из файла или с устройства.</p>
            </div>
            <Button variant="secondary" icon={Upload} onClick={pick}>Выбрать файл</Button>
            <input ref={fileRef} type="file" accept="application/json,.json" class="visually-hidden" tabIndex={-1} aria-hidden="true" onChange={onFile} />
            {error && <p class="bk-error" role="alert">{error}</p>}
          </section>
          <section class="bk-item" aria-labelledby="bk-csv">
            <div class="bk-item__text">
              <h3 id="bk-csv" class="bk-item__title">Список слов для таблицы</h3>
              <p class="bk-item__desc">Слова, которые ты учишь, знаешь, отметил или добавил сам, — файл CSV для Excel или Google Таблиц. Восстановить из него прогресс нельзя.</p>
            </div>
            <Button variant="secondary" icon={FileSpreadsheet} loading={csvBusy} onClick={exportCsv}>Скачать CSV</Button>
          </section>
          <section class="bk-item" aria-labelledby="bk-anki">
            <div class="bk-item__text">
              <h3 id="bk-anki" class="bk-item__title">Колода Anki</h3>
              <p class="bk-item__desc">Те же слова с транскрипцией и примером, по две карточки на слово. Прогресс не переносится: в Anki слова начнутся как новые. Скопированный текст сохрани в файл .txt и открой через «Импорт».</p>
            </div>
            <div class="row"><Button variant="secondary" icon={Download} loading={ankiBusy} onClick={() => anki('file')}>Скачать .apkg</Button><Button variant="ghost" disabled={ankiBusy} onClick={() => anki('copy')}>Скопировать для Anki</Button></div>
          </section>
        </div>
      )}
      {pending && (
        <div class="bk-confirm" role="group" aria-labelledby="bk-confirm-title">
          <h3 id="bk-confirm-title" class="bk-item__title">Восстановить из «{pending.name}»?</h3>
          {pending.backup.exportedAt && <p class="muted">Копия от {formatDay(new Date(pending.backup.exportedAt))}.</p>}
          <ul class="bk-summary" role="list">
            <li>Немецких записей — {p.de}, добавится или обновится {p.deChanged}.</li>
            {p.theory && <li>Копия уроков и маршрута новее. Текущая история будет заменена.</li>}
            <li>В файле EN {countLabel(p.total, WORD_FORMS)}{p.custom ? `, из них своих — ${formatNumber(p.custom)}` : ''}.</li>
            <li>Добавятся или обновятся: {countLabel(changes, WORD_FORMS)}. Останутся как на устройстве: {formatNumber(p.older)}.</li>
            {p.reviews > 0 && <li>История повторений: {countLabel(p.reviews, REVIEW_LOG_FORMS)} добавится.</li>}
            {p.settings && <li>Настройки из файла новее и заменят текущие.</li>}
          </ul>
          <div class="row bk-confirm__actions">
            <Button variant="secondary" onClick={exportJson}>Скачать текущую копию</Button>
            <Button onClick={restore}>Восстановить</Button>
            <Button variant="secondary" onClick={() => setPending(null)}>Отмена</Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
