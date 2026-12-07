// Code-split loading for views (routes.js `load`) with a Skeleton for slow loads, a clear error
// state for failed chunk downloads (offline, or an old tab after a new deploy) and an error
// boundary so one broken view never blanks the whole app.
import { Component } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { ErrorState, Skeleton, Button } from '../components/index.js';

const modules = new Map(); // loader fn → module

/** Loads `load()` once per page; synchronous after the first time (no skeleton flash). */
export function useModule(load) {
  const [state, setState] = useState(() => ({ mod: modules.get(load) ?? null, error: null }));
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!load) return undefined;
    const cached = modules.get(load);
    if (cached) {
      if (state.mod !== cached) setState({ mod: cached, error: null });
      return undefined;
    }
    let alive = true;
    setState({ mod: null, error: null });
    load().then(
      (mod) => {
        modules.set(load, mod);
        if (alive) setState({ mod, error: null });
      },
      (error) => {
        console.error('[wordroom] view failed to load', error);
        if (alive) setState({ mod: null, error });
      },
    );
    return () => { alive = false; };
  }, [load, attempt]);
  return { ...state, retry: () => setAttempt((n) => n + 1) };
}

const CHUNK_ERROR = {
  code: 'chunk',
  message: 'Часть приложения не загрузилась. Проверь соединение или обнови страницу — возможно, вышла новая версия.',
};

export function LoadFailed({ onRetry, error = CHUNK_ERROR, title = 'Страница не загрузилась' }) {
  return (
    <div class="route-state">
      <ErrorState error={error} title={title} onRetry={onRetry} />
      <Button variant="ghost" onClick={() => window.location.reload()}>Обновить страницу</Button>
    </div>
  );
}

/** Catches render errors below it; `resetKey` change clears the error (route change). */
export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null, key: props.resetKey };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error) {
    console.error('[wordroom] view crashed', error);
    this.setState({ error });
  }

  componentDidUpdate(prev) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  render() {
    if (this.state.error) {
      return (
        <div class="route-state">
          <ErrorState
            title="На этой странице произошла ошибка"
            error={{ message: 'Прогресс сохранён. Попробуй открыть страницу ещё раз.' }}
            onRetry={() => this.setState({ error: null })}
          />
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * Renders the default export of a lazily loaded module.
 *   <Lazy load={() => import('../views/focus/FocusPanel.jsx')} props={{ variant: 'sheet' }} />
 */
export function Lazy({ load, props = {}, fallback, name = 'default' }) {
  const { mod, error, retry } = useModule(load);
  if (error) return <LoadFailed onRetry={retry} title="Не загрузилось" />;
  if (!mod) return fallback ?? <Skeleton lines={4} />;
  const View = mod[name];
  return View ? <View {...props} /> : null;
}
