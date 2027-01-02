// Renders the view of the current route. A view remounts when the path changes
// (/word/a → /word/b); query changes (?q=…) only re-render it.
import { route } from '../lib/router.js';
import { loaderOf } from '../routes.js';
import { Skeleton } from '../components/index.js';
import { ErrorBoundary, LoadFailed, useModule } from './Lazy.jsx';

function RouteContent({ current, load }) {
  const { mod, error, retry } = useModule(load);
  if (error) return <LoadFailed onRetry={retry} />;
  if (!mod) {
    return (
      <div class="page" aria-busy="true">
        <Skeleton height={40} width="40%" />
        <div style={{ height: 'var(--s-5)' }} />
        <Skeleton lines={5} />
      </div>
    );
  }
  const View = mod.default;
  return <View params={current.params} query={current.query} route={current} />;
}

export function RouteView() {
  const current = route.value;
  if (!current.def) return null;
  const load = loaderOf(current.def);
  return (
    <ErrorBoundary resetKey={current.path}>
      <RouteContent key={current.path + (load === current.def.v2 ? ' v2' : '')} current={current} load={load} />
    </ErrorBoundary>
  );
}
