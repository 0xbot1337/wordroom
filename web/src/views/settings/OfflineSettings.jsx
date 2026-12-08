// «Офлайн-режим» (/settings/offline): download a level (level file + detail chunks + neural
// voice clips) into the caches the service worker reads, watch progress, remove it again;
// storage used / available; ask the browser to keep the data (persist).
import { useEffect, useRef, useState } from 'preact/hooks';
import { CloudDownload, Check, X, Trash2, ShieldCheck, ArrowLeft, HardDrive, TriangleAlert, CloudOff } from 'lucide-preact';
import { Button, Card, Toggle, ProgressBar, ConfirmDialog, LevelChip, Skeleton, ErrorState, EmptyState } from '../../components/index.js';
import { settings, offlineMeta, online, updateOfflineMeta } from '../../lib/store.js';
import { getManifest } from '../../lib/data.js';
import { useAsync } from '../../lib/hooks.js';
import { LEVEL_NAMES, countLabel, WORD_FORMS, formatNumber } from '../../lib/labels.js';
import { formatDay } from '../../lib/date.js';
import { toast } from '../../lib/toast.js';
import { NEURAL_VOICES } from '../../lib/speech.js';
import {
  offlineSupported, downloadLevel, removeLevel, storageEstimate, requestPersist, isPersisted, formatBytes, clearOfflineCaches, levelOutdated,
} from '../../lib/offline.js';
import { downloadVoice, recordedVoice, percentDone, usageShare } from './offline-logic.js';
import './settings.css';

function StorageCard({ refreshKey }) {
  const [est, setEst] = useState(undefined);
  const [persisted, setPersisted] = useState(null);
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    let alive = true;
    storageEstimate().then((e) => { if (alive) setEst(e); });
    isPersisted().then((p) => { if (alive) setPersisted(p); });
    return () => { alive = false; };
  }, [refreshKey]);
  const ask = async () => {
    setAsking(true);
    const ok = await requestPersist();
    setPersisted(ok);
    setAsking(false);
    toast(ok ? 'Браузер будет хранить данные, пока ты сам их не удалишь.' : 'Браузер не разрешил. Он решает сам: обычно разрешает, если сайт установлен как приложение или часто открывается.', { tone: ok ? 'success' : 'info', duration: 6000 });
  };
  const share = usageShare(est);
  return (
    <Card padding="l" class="set-card">
      <div class="set-storage">
        <HardDrive class="set-link__icon" aria-hidden="true" />
        <div class="stack stack--s set-storage__body">
          <p class="set-link__title">Память устройства</p>
          {est === undefined ? (
            <p class="muted">Считаем…</p>
          ) : est ? (
            <>
              <p class="muted">Занято {formatBytes(est.usage)} из доступных {formatBytes(est.quota)}.</p>
              {share !== null && <ProgressBar value={share * 100} max={100} label="Занято памяти" valueText={`${formatBytes(est.usage)} из ${formatBytes(est.quota)}`} />}
            </>
          ) : (
            <p class="muted">Браузер не сообщает, сколько места занято.</p>
          )}
        </div>
      </div>
      <div class="set-storage">
        <ShieldCheck class="set-link__icon" aria-hidden="true" />
        <div class="stack stack--s set-storage__body">
          <p class="set-link__title">Надёжное хранение</p>
          <p class="muted">
            {persisted
              ? 'Включено: браузер не удалит прогресс и скачанные уровни, даже если места мало.'
              : 'Без него браузер может удалить скачанные данные, когда на устройстве мало места. Прогресс тоже лучше защитить.'}
          </p>
        </div>
        {!persisted && <Button variant="secondary" loading={asking} onClick={ask}>Включить</Button>}
      </div>
    </Card>
  );
}

function LevelRow({ level, words, meta, version, progress, busyLevel, onDownload, onCancel, onRemove }) {
  const running = busyLevel === level;
  const downloaded = Boolean(meta) && !running;
  // The dictionary was rebuilt since: the saved files have other names and are not used offline.
  const outdated = downloaded && levelOutdated(meta, version);
  const pct = percentDone(progress);
  return (
    <li class="set-level">
      <div class="set-level__head">
        <LevelChip level={level} />
        <div class="set-level__text">
          <p class="set-link__title">{LEVEL_NAMES[level] || level}</p>
          <p class="muted">
            {countLabel(words, WORD_FORMS)}
            {downloaded && <>. Скачан {formatDay(new Date(meta.date))}{meta.voice && meta.voice !== 'none' ? ', с озвучкой' : ', без озвучки'}</>}
          </p>
          {outdated && (
            <p class="set-error"><TriangleAlert aria-hidden="true" class="set-inline-icon" /> Словарь обновился. Скачай уровень заново, чтобы он снова работал без интернета.</p>
          )}
          {downloaded && !outdated && meta.failed > 0 && (
            <p class="set-error"><TriangleAlert aria-hidden="true" class="set-inline-icon" /> Не скачалось файлов: {formatNumber(meta.failed)}. Скачай уровень ещё раз, когда связь будет лучше.</p>
          )}
        </div>
        <div class="set-level__actions">
          {running ? (
            <Button variant="secondary" icon={X} onClick={onCancel}>Отменить</Button>
          ) : outdated ? (
            <>
              <Button variant="secondary" icon={CloudDownload} disabled={Boolean(busyLevel) || !online.value} onClick={() => onDownload(level)} aria-label={`Скачать уровень ${level} заново`}>Есть обновление — скачать</Button>
              <Button variant="ghost" icon={Trash2} onClick={() => onRemove(level)} aria-label={`Удалить уровень ${level} с устройства`}>Удалить</Button>
            </>
          ) : downloaded ? (
            <>
              <span class="set-done"><Check aria-hidden="true" /> Скачан</span>
              <Button variant="ghost" icon={Trash2} onClick={() => onRemove(level)} aria-label={`Удалить уровень ${level} с устройства`}>Удалить</Button>
            </>
          ) : (
            <Button variant="secondary" icon={CloudDownload} disabled={Boolean(busyLevel) || !online.value} onClick={() => onDownload(level)} aria-label={`Скачать уровень ${level} для офлайна`}>Скачать</Button>
          )}
        </div>
      </div>
      {running && (
        <div class="set-level__progress" role="status" aria-live="polite">
          <ProgressBar value={pct} max={100} label={`Скачивание уровня ${level}`} valueText={`${pct}%`} />
          <p class="muted tabular">{progress?.total ? `${formatNumber(progress.done)} из ${formatNumber(progress.total)} файлов, ${formatBytes(progress.bytes)}` : 'Готовим список файлов…'}</p>
        </div>
      )}
    </li>
  );
}

export default function OfflineSettings() {
  const manifest = useAsync(() => getManifest(), []);
  const levelsMeta = offlineMeta.value.levels || {};
  const withAudio = offlineMeta.value.audio !== false;
  const voice = settings.value.voice;
  const neural = NEURAL_VOICES.includes(voice);
  const [busyLevel, setBusyLevel] = useState(null);
  const [progress, setProgress] = useState(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const ctrl = useRef(null);

  useEffect(() => () => ctrl.current?.abort(), []);

  if (!offlineSupported()) {
    return (
      <div class="page set-page">
        <PageHead />
        <EmptyState icon={CloudOff} tone="bad" title="Офлайн-режим недоступен" text="Этот браузер не умеет сохранять данные сайта для работы без интернета. Попробуй свежую версию Chrome, Safari, Firefox или Edge." />
      </div>
    );
  }

  const download = async (level) => {
    ctrl.current = new AbortController();
    setBusyLevel(level);
    setProgress(null);
    try {
      const res = await downloadLevel(level, setProgress, { voice: downloadVoice(withAudio, voice), signal: ctrl.current.signal });
      if (res.failed) toast(`Уровень ${level} скачан не полностью: не скачалось файлов — ${formatNumber(res.failed)}. Попробуй ещё раз.`, { tone: 'error', duration: 7000 });
      else toast(`Уровень ${level} доступен офлайн.`, { tone: 'success' });
    } catch (err) {
      if (err?.name === 'AbortError') toast('Скачивание отменено. Уже скачанные файлы останутся и не будут скачиваться заново.');
      else toast(err?.message || 'Не получилось скачать уровень. Проверь соединение и попробуй ещё раз.', { tone: 'error', duration: 7000 });
    } finally {
      ctrl.current = null;
      setBusyLevel(null);
      setProgress(null);
      setRefreshKey((k) => k + 1);
    }
  };

  const remove = async (level) => {
    try {
      await removeLevel(level, recordedVoice(levelsMeta[level]));
      toast(`Уровень ${level} удалён с устройства. Прогресс по словам остался.`);
    } catch {
      toast('Не получилось удалить файлы. Попробуй ещё раз.', { tone: 'error' });
    }
    setRefreshKey((k) => k + 1);
  };

  const removeAll = async () => {
    setConfirmAll(false);
    try {
      for (const level of Object.keys(levelsMeta)) await removeLevel(level, recordedVoice(levelsMeta[level]));
      await clearOfflineCaches();
      updateOfflineMeta({ levels: {} });
      toast('Скачанные уровни и озвучка удалены. Прогресс остался.', { tone: 'success' });
    } catch {
      toast('Не получилось удалить всё. Попробуй ещё раз.', { tone: 'error' });
    }
    setRefreshKey((k) => k + 1);
  };

  const m = manifest.data;
  const levels = m?.levels || [];
  const anyDownloaded = Object.keys(levelsMeta).length > 0;

  return (
    <div class="page set-page">
      <PageHead />

      {!online.value && <p class="set-notice" role="status">Нет соединения. Скачивать уровни можно, когда интернет появится; уже скачанные работают.</p>}

      <section class="set-section" aria-labelledby="off-levels">
        <div class="set-section__head">
          <h2 id="off-levels" class="set-section__title">Уровни</h2>
          <p class="muted">Списки слов A1 и A2 сохраняются сами при первом открытии. Подробные карточки, поиск по словарю и озвучку любого уровня, в том числе A1 и A2, скачай здесь.</p>
        </div>
        <Card padding="l" class="set-card">
          <Toggle
            checked={withAudio && neural}
            disabled={!neural}
            onChange={(v) => updateOfflineMeta({ audio: v })}
            label="Скачивать озвучку слов"
            hint={neural ? 'Нейроголос занимает больше места: примерно 10–20 МБ на уровень A1–B1 и больше на старших уровнях.' : 'Выбран голос устройства: он работает без скачивания. Нейроголос можно выбрать в настройках.'}
          />
          {manifest.error ? (
            <ErrorState error={manifest.error} title="Не получилось загрузить список уровней" onRetry={manifest.reload} />
          ) : !m ? (
            manifest.slow ? <Skeleton lines={4} /> : null
          ) : (
            <ul class="set-levels" aria-label="Уровни для офлайна">
              {levels.map((l) => (
                <LevelRow
                  key={l}
                  level={l}
                  words={m.counts?.[l] ?? 0}
                  meta={levelsMeta[l]}
                  version={m.version}
                  progress={busyLevel === l ? progress : null}
                  busyLevel={busyLevel}
                  onDownload={download}
                  onCancel={() => ctrl.current?.abort()}
                  onRemove={remove}
                />
              ))}
            </ul>
          )}
        </Card>
      </section>

      <section class="set-section" aria-labelledby="off-storage">
        <div class="set-section__head">
          <h2 id="off-storage" class="set-section__title">Хранение</h2>
        </div>
        <StorageCard refreshKey={refreshKey} />
      </section>

      <section class="set-section" aria-labelledby="off-delete">
        <div class="set-section__head">
          <h2 id="off-delete" class="set-section__title">Удалить скачанное</h2>
        </div>
        <Card padding="l" class="set-card">
          <div class="set-danger">
            <p class="muted">Удалит скачанные уровни и сохранённую озвучку, чтобы освободить место. Прогресс, настройки и заметки останутся.</p>
            <Button variant="danger" icon={Trash2} disabled={Boolean(busyLevel)} onClick={() => setConfirmAll(true)}>Удалить скачанное</Button>
          </div>
          {!anyDownloaded && <p class="muted">Скачанных уровней пока нет, но в памяти может лежать озвучка, которую ты уже слушал.</p>}
        </Card>
      </section>

      <ConfirmDialog
        open={confirmAll}
        onClose={() => setConfirmAll(false)}
        onConfirm={removeAll}
        tone="danger"
        title="Удалить скачанные данные?"
        text="Уровни и озвучку придётся скачать заново, чтобы учить без интернета. Прогресс не пострадает."
        confirmLabel="Удалить"
      />
    </div>
  );
}

function PageHead() {
  return (
    <header class="page-head">
      <div class="page-head__text">
        <a class="set-back" href="#/settings"><ArrowLeft aria-hidden="true" /> Настройки</a>
        <h1>Офлайн-режим</h1>
        <p class="page-head__lead">Скачай уровень, чтобы учить слова без интернета: в дороге, в самолёте, на даче.</p>
      </div>
    </header>
  );
}
