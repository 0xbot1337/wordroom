// Local voice recording for «Ответить вслух»: MediaRecorder, playback only. The audio never leaves
// the device: it lives in a Blob URL until the learner records again or leaves the page.

export const canRecord = () => typeof navigator !== 'undefined'
  && Boolean(navigator.mediaDevices?.getUserMedia)
  && typeof MediaRecorder !== 'undefined';

/** Russian explanation for a getUserMedia / MediaRecorder failure. */
export function micErrorMessage(err) {
  const name = err?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    return 'Нет доступа к микрофону. Разреши его в настройках браузера, если хочешь записать себя. Таймер работает и без записи.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'Микрофон не найден. Таймер работает и без записи.';
  if (name === 'NotReadableError') return 'Микрофон занят другим приложением. Таймер работает и без записи.';
  return 'Не получилось включить запись. Таймер работает и без неё.';
}

/**
 * Starts recording. Resolves to { stop(): Promise<Blob|null>, cancel() }; rejects with the
 * getUserMedia error (permission denied etc.).
 */
export async function startRecorder() {
  if (!canRecord()) throw Object.assign(new Error('MediaRecorder is not available'), { name: 'NotSupportedError' });
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const release = () => stream.getTracks().forEach((t) => { try { t.stop(); } catch { /* ignore */ } });
  let rec;
  try {
    rec = new MediaRecorder(stream);
  } catch (err) {
    release();
    throw err;
  }
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  rec.start();
  return {
    stop: () => new Promise((resolve) => {
      if (rec.state === 'inactive') { release(); resolve(chunks.length ? new Blob(chunks, { type: rec.mimeType || 'audio/webm' }) : null); return; }
      rec.onstop = () => {
        release();
        resolve(chunks.length ? new Blob(chunks, { type: rec.mimeType || 'audio/webm' }) : null);
      };
      try { rec.stop(); } catch { release(); resolve(null); }
    }),
    cancel: () => {
      rec.ondataavailable = null;
      rec.onstop = null;
      try { if (rec.state !== 'inactive') rec.stop(); } catch { /* ignore */ }
      release();
    },
  };
}
