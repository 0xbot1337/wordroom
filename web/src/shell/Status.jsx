// Offline badge and sync status (ARCHITECTURE.md §8: "App shows an offline badge").
import { WifiOff, RefreshCw, CloudCheck, CloudOff } from 'lucide-preact';
import { online, isSignedIn } from '../lib/store.js';
import { syncStatus, syncNow } from '../lib/sync.js';
import { cx } from '../components/index.js';

const timeOf = (t) => new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

const OFFLINE_TEXT = 'Нет соединения. Прогресс сохранён на устройстве и синхронизируется, когда интернет появится.';

/** compact: icon-only (tablet rail, phone top bar) with the text as tooltip + label. */
export function StatusBadge({ compact = false }) {
  if (!online.value) {
    return (
      <span class={cx('status-pill', 'status-pill--offline')} role="status" title={OFFLINE_TEXT}>
        <WifiOff aria-hidden="true" />
        <span class={cx(compact && 'visually-hidden')}>Офлайн</span>
        <span class="visually-hidden">. {OFFLINE_TEXT}</span>
      </span>
    );
  }
  if (!isSignedIn.value) return null;
  const s = syncStatus.value;
  if (s.state === 'syncing') {
    return (
      <span class={cx('status-pill', 'status-pill--syncing')} role="status" title="Синхронизация…">
        <RefreshCw aria-hidden="true" />
        <span class={cx(compact && 'visually-hidden')}>Синхронизация</span>
      </span>
    );
  }
  if (s.state === 'error') {
    const text = `${s.error?.message || 'Синхронизация не удалась.'} Нажми, чтобы повторить.`;
    return (
      <button type="button" class={cx('status-pill', 'status-pill--error')} title={text} onClick={() => syncNow({ manual: true })}>
        <CloudOff aria-hidden="true" />
        <span class={cx(compact && 'visually-hidden')}>Не синхронизировано</span>
        <span class="visually-hidden">. {text}</span>
      </button>
    );
  }
  if (s.state === 'idle' && s.lastSync && !compact) {
    const text = `Синхронизировано в ${timeOf(s.lastSync)}`;
    return (
      <span class="status-pill" title={text}>
        <CloudCheck aria-hidden="true" />
        <span>{text}</span>
      </span>
    );
  }
  return null;
}
