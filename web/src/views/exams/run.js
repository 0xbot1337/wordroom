// A running full test. Kept in localStorage of this device and never synced: it is written synchronously, so
// a reload in the middle of a question loses nothing. The key carries the account, like the progress keys.
// Shape: { v: 1, startedAt, endsAt, answers: { id: index | string }, flags: [id], at: index, doneAt?, auto? };
// a random variant also has { seed, sections }: its tasks as they were at the start.
// The clock is wall time: it keeps going while the page is closed, as in a real exam.
import { user } from '../../lib/store.js';

const PREFIX = 'wordroom:exam:run:v1:';
const memory = new Map(); // browsers without storage: the test lives as long as the tab

export const runKey = (exam, test) => PREFIX + JSON.stringify([String(user.value?.id ?? 'guest'), exam, test]);

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

function parse(text) {
  const r = JSON.parse(text);
  if (!isObj(r) || r.v !== 1 || !Number.isFinite(r.startedAt) || !(r.endsAt > r.startedAt) || !isObj(r.answers)) return null;
  return {
    ...r,
    flags: Array.isArray(r.flags) ? r.flags.filter((f) => typeof f === 'string') : [],
    at: Number.isInteger(r.at) && r.at >= 0 ? r.at : 0,
    sure: isObj(r.sure) ? r.sure : {},
    time: isObj(r.time) ? r.time : {},
    sections: Array.isArray(r.sections) && r.sections.length && r.sections.every((s) => Array.isArray(s?.items)) ? r.sections : undefined,
  };
}

/** The saved run or null. A copy in memory means that the last write failed, so localStorage holds older answers. */
export function readRun(key) {
  try {
    const text = memory.get(key) ?? globalThis.localStorage?.getItem(key);
    return text ? parse(text) : null;
  } catch {
    return null;
  }
}

/** Saves the run. False when only this tab remembers it. */
export function writeRun(key, run) {
  const text = JSON.stringify(run);
  try {
    localStorage.setItem(key, text);
    memory.delete(key);
    return true;
  } catch {
    memory.set(key, text);
    return false;
  }
}

export function clearRun(key) {
  memory.delete(key);
  try { localStorage.removeItem(key); } catch { /* storage blocked */ }
}

/** `free`: no limit of time, the clock counts only the minutes the page is open. */
export function newRun(minutes, now = Date.now(), { free = false } = {}) {
  return { v: 1, startedAt: now, endsAt: now + minutes * 60_000, answers: {}, flags: [], at: 0, ...(free ? { free: true } : {}), sure: {}, time: {} };
}
/** Seconds spent on every question, in ms altogether. */
export const spentOf = (run) => Object.values(run.time ?? {}).reduce((a, b) => a + b, 0) * 1000;

/** Time left in ms. A device clock moved back cannot give more time than the test has. */
export const timeLeft = (run, now = Date.now()) => (run.free ? Infinity : Math.min(run.endsAt - run.startedAt, run.endsAt - now));

/** 'none' | 'active' | 'expired' (time ran out while the page was closed) | 'done'. */
export function runState(run, now = Date.now()) {
  if (!run) return 'none';
  if (run.doneAt) return 'done';
  return timeLeft(run, now) > 0 ? 'active' : 'expired';
}
