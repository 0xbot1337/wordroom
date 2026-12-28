// First-visit guard, called by the shell (src/shell/effects.js) once before the first render
// (firstRun: true) and after every path change. Returns a path to redirect to (replace), or null.
//   guard({ route, settings, progress, firstRun }) → string | null
// Sends a new learner to /onboarding until onboarding is finished. Learners who already have
// progress (migrated from the old site or synced from the account) are never redirected.
// The level test, the sources page, the subscription, the page for tutors, sign-in and the links from mail (reset, verify) stay reachable before onboarding.

import { SHARED_PATHS, coursePath, soonCourses } from '../../lib/courses.js';

export const OPEN_PATHS = ['/onboarding', '/placement', '/sources', '/account', '/reset', '/verify', '/partner', '/plus'];

const isOpen = (path) => OPEN_PATHS.some((p) => path === p || path.startsWith(`${p}/`));

export function hasProgress(progress) {
  if (!progress) return false;
  if (typeof progress.size === 'number') return progress.size > 0;
  return Object.keys(progress).length > 0;
}

export default function guard({ route, settings, progress } = {}) {
  if (!route || route.path==='/de'||route.path?.startsWith('/de/')||route.path==='/folders'||route.path?.startsWith('/c/')) return null;
  const soon=soonCourses.find(c=>c.id===settings?.course);
  if (soon && SHARED_PATHS.includes(route.path)) return null;
  if (soon && route.path==='/') return coursePath(soon.id);
  if (settings?.course==='de' && SHARED_PATHS.includes(route.path)) return null;
  if (route.path==='/' && settings?.course==='de') return '/de';
  if (settings?.onboardingDone) return null;
  if (hasProgress(progress)) return null;
  if (isOpen(route.path || '/')) return null;
  return '/onboarding';
}
