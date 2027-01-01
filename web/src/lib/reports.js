// «Сообщить об ошибке». A remark that cannot be sent now stays on the device and goes later. The copy of the
// site without a server (GitHub Pages) sends remarks, without an account, to VITE_REPORTS_URL.
import { API_BASE, detectServer, request } from './api.js';

const STORE = 'wr_reports';
const MAX = 40;
const REMOTE = String(import.meta.env?.VITE_REPORTS_URL || '').replace(/\/+$/, '');

function load() {
  try { const v = JSON.parse(localStorage.getItem(STORE) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
function save(list) {
  try {
    if (list.length) localStorage.setItem(STORE, JSON.stringify(list.slice(-MAX)));
    else localStorage.removeItem(STORE);
    return true;
  } catch { return false; }
}
export const waitingReports = () => load().length;

async function post(report) {
  const here = await detectServer();
  if (!here && !REMOTE) throw new Error('no server');
  const options = here ? { base: API_BASE } : { base: REMOTE, anonymous: true };
  await request('POST', '/api/reports', report, options);
}

/** → 'sent' | 'saved' (kept on the device) | 'failed' (rejected, or the device keeps nothing) */
/** `exam`: { exam, group, item, category, version } for a task of an exam (server/src/routes/reports.js). */
export async function sendReport({ target, message, exam = null }) {
  const report = { target: target.slice(0, 400), message: message.trim().slice(0, 700), ...(exam ? { exam } : {}) };
  try { await post(report); } catch (error) {
    if (error?.status === 400) return 'failed';
    return save([...load(), report]) ? 'saved' : 'failed';
  }
  flushReports();
  return 'sent';
}

let flushing = null;
/** Sends what is waiting, oldest first, until the first failure. */
export function flushReports() {
  flushing ??= (async () => {
    while (load().length) {
      const [first] = load();
      try { await post(first); } catch (error) { if (error?.status !== 400) return; }
      const rest = load();
      const at = rest.findIndex((r) => r.target === first.target && r.message === first.message);
      if (at >= 0) rest.splice(at, 1);
      if (!save(rest)) return;
    }
  })().finally(() => { flushing = null; });
  return flushing;
}
