// Unknown path (catch-all route in routes.js).
import { SearchX } from 'lucide-preact';
import { EmptyState, Button } from '../components/index.js';

export default function NotFound({ route }) {
  return (
    <div class="page">
      <h1 class="visually-hidden">Страница не найдена</h1>
      <EmptyState
        icon={SearchX}
        title="Такой страницы нет"
        text={`Адрес «${route?.path ?? ''}» ни к чему не ведёт. Открой план на сегодня или найди слово в словаре.`}
        action={
          <>
            <Button href="#/" variant="primary">На главную</Button>
            <Button href="#/library" variant="secondary">Открыть словарь</Button>
          </>
        }
      />
    </div>
  );
}
