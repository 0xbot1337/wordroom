// «Подписка» in the cabinet: the state only. Plans, promo codes and orders live on #/plus.
import { BadgeCheck, Ticket } from 'lucide-preact';
import { Button, Card, ErrorState, Skeleton } from '../../components/index.js';
import { useAsync } from '../../lib/hooks.js';
import { plus, refreshPlus, statusText, subscriptionActive } from '../../lib/plus.js';
import { user } from '../../lib/store.js';

export function PlusPanel() {
  const loaded = useAsync(() => refreshPlus(), [user.value?.id]);
  const state = plus.value;
  if (!state && loaded.error?.status === 404) return <p class="muted">На этом сервере подписка не подключена. Все разделы открыты.</p>;
  if (!state && loaded.error) return <ErrorState error={loaded.error} onRetry={loaded.reload} />;
  if (!state) return loaded.slow ? <Skeleton lines={3} /> : null;
  const active = subscriptionActive(state);
  const Icon = active ? BadgeCheck : Ticket;
  return (
    <Card padding="l" class="cab-card">
      <div class="cab-plus">
        <Icon class={active ? 'cab-plus__icon is-active' : 'cab-plus__icon'} aria-hidden="true" />
        <div class="stack stack--s">
          <h2 class="cab-card__title">{statusText(state)}</h2>
          <p class="muted">{active ? 'Продлить подписку или ввести ещё один промокод можно в любой момент: новый срок прибавится к текущему.' : 'Тарифы, промокоды и оплата находятся на странице подписки.'}</p>
        </div>
      </div>
      <div class="row"><Button href="#/plus" variant={active ? 'secondary' : 'primary'}>{active ? 'Управлять подпиской' : 'Посмотреть тарифы'}</Button></div>
    </Card>
  );
}
