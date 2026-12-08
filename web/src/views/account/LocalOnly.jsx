// Static hosting (GitHub Pages) or unreachable server: progress lives on this device only.
import { useState } from 'preact/hooks';
import { HardDrive, Download, RefreshCw } from 'lucide-preact';
import { Button, Card } from '../../components/index.js';
import { storageKind } from '../../lib/storage.js';
import { BackupDialog } from '../library/BackupDialog.jsx';

export function LocalOnly({ reason = 'no_server', onRetry, retrying = false }) {
  const [backupOpen, setBackupOpen] = useState(false);
  const memory = storageKind.value === 'memory';
  return (
    <Card padding="l" class="acc-card acc-local">
      <div class="acc-local__head">
        <HardDrive class="acc-local__icon" aria-hidden="true" />
        <div class="stack stack--s">
          <h2 class="acc-card__title">Прогресс хранится на этом устройстве</h2>
          <p class="muted">
            {reason === 'offline'
              ? 'Нет соединения с сервером, поэтому вход и синхронизация сейчас недоступны. Учиться можно как обычно: всё сохраняется в этом браузере.'
              : 'У этой версии сайта нет сервера, поэтому входа и синхронизации здесь нет. Учиться можно как обычно: всё сохраняется в этом браузере.'}
          </p>
        </div>
      </div>
      {memory && (
        <p class="acc-warning" role="note">Браузер не разрешает сохранять данные (например, в приватном режиме). Прогресс пропадёт, когда закроешь вкладку — сохрани резервную копию.</p>
      )}
      <div class="stack stack--s">
        <h3 class="acc-sub">Как не потерять прогресс</h3>
        <ol class="acc-steps">
          <li>Время от времени скачивай резервную копию: «Словарь» → «Экспорт и импорт» → «Скачать резервную копию».</li>
          <li>Чтобы перенести прогресс на другое устройство или в другой браузер, открой там Wordroom и загрузи этот файл в том же окне.</li>
          <li>Не очищай данные сайта в настройках браузера — вместе с ними удалится прогресс.</li>
        </ol>
      </div>
      <div class="row">
        <Button icon={Download} onClick={() => setBackupOpen(true)}>Экспорт и импорт</Button>
        <Button variant="secondary" href="#/library">Открыть словарь</Button>
        {onRetry && reason === 'offline' && (
          <Button variant="ghost" icon={RefreshCw} loading={retrying} onClick={onRetry}>Проверить снова</Button>
        )}
      </div>
      <BackupDialog open={backupOpen} onClose={() => setBackupOpen(false)} />
    </Card>
  );
}
