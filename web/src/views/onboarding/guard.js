// First-visit guard, called by the shell (src/shell/effects.js) once before the first render
// (firstRun: true) and after every path change. Return a path to redirect to (replace), or null.
//   guard({ route, settings, progress, firstRun }) → string | null | Promise<string | null>
// route: lib/router.js route value; settings: store settings; progress: Map of progress items.
// Placeholder: never redirects. The onboarding view decides the real rule, e.g.
//   if (firstRun && !settings.onboardingDone && route.name === 'today') return '/onboarding';
export default function guard() {
  return null;
}
