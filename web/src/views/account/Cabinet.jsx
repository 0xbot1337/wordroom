// The learner's cabinet (/account when signed in): who I am, then «Обзор», «Мои слова», «Подписка» and
// «Настройки аккаунта» as tabs with their own addresses (#/account?tab=…).
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Flame, Pencil, ShieldCheck } from 'lucide-preact';
import { Button, Card, Chip, LevelChip, TabPanel, Tabs } from '../../components/index.js';
import { Avatar } from '../../components/Avatar.jsx';
import { DAY_FORMS, LEVELS, countLabel } from '../../lib/labels.js';
import { formatDate } from '../../lib/plus.js';
import { daily, reviews, settings, user } from '../../lib/store.js';
import { AvatarDialog } from './AvatarDialog.jsx';
import { MyWords } from './MyWords.jsx';
import { Overview } from './Overview.jsx';
import { PlusPanel } from './PlusPanel.jsx';
import { Profile, ReviewQueue } from './Profile.jsx';
import { activity } from './summary.js';
import './cabinet.css';

const TABS = [
  { id: 'overview', label: 'Обзор', href: '#/account' },
  { id: 'words', label: 'Мои слова', href: '#/account?tab=words' },
  { id: 'plus', label: 'Подписка', href: '#/account?tab=plus' },
  { id: 'settings', label: 'Настройки аккаунта', href: '#/account?tab=settings' },
];
export const tabOf = (query) => (TABS.some((t) => t.id === query?.tab) ? query.tab : 'overview');

function Head({ u, streak, onAvatar }) {
  const s = settings.value;
  const german = s.course === 'de';
  const level = german ? (LEVELS.includes(s.deLevel) ? s.deLevel : 'A1') : s.level;
  const since = Number.isNaN(Date.parse(u.createdAt)) ? null : formatDate(u.createdAt);
  return (
    <Card padding="l" class="cab-head">
      <button type="button" class="cab-head__avatar" aria-label="Сменить аватар" title="Сменить аватар" onClick={onAvatar}>
        <Avatar user={u} size="l" />
        <span class="cab-head__edit" aria-hidden="true"><Pencil /></span>
      </button>
      <div class="cab-head__text">
        <h2 class="cab-head__name">{u.name || s.name || 'Без имени'}</h2>
        <div class="row">
          <span><span class="visually-hidden">{german ? 'Уровень немецкого: ' : 'Уровень: '}</span><LevelChip level={level} /></span>
          {!german && <Chip icon={Flame} tone={streak ? 'warn' : 'neutral'}>{streak ? `Серия: ${countLabel(streak, DAY_FORMS)}` : 'Серии пока нет'}</Chip>}
        </div>
        {since && <p class="muted">В Wordroom с {since}</p>}
      </div>
      {u.admin && <Button variant="secondary" icon={ShieldCheck} href="#/admin">Панель управления</Button>}
    </Card>
  );
}

export function Cabinet({ query = {}, now: nowProp }) {
  const u = user.value;
  const tab = tabOf(query);
  const [picking, setPicking] = useState(false);
  const ref = useRef(null);
  const log = reviews.value;
  const day = daily.value;
  const now = nowProp ?? new Date();
  const act = useMemo(() => activity(log, day, now), [log, day, now.toDateString()]);
  // The tabs scroll sideways on a phone: keep the open one in sight.
  useEffect(() => {
    ref.current?.querySelector('[role="tab"][aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [tab]);
  if (!u) return null;
  const openPicker = () => setPicking(true);
  return (
    <div class="cab" ref={ref}>
      <Head u={u} streak={act.streak} onAvatar={openPicker} />
      <ReviewQueue key={u.id} />
      <Tabs id="cab" label="Разделы профиля" tabs={TABS} value={tab} />
      <TabPanel tabsId="cab" id="overview" active={tab === 'overview'}><Overview act={act} now={now} /></TabPanel>
      <TabPanel tabsId="cab" id="words" active={tab === 'words'}><MyWords /></TabPanel>
      <TabPanel tabsId="cab" id="plus" active={tab === 'plus'}><PlusPanel /></TabPanel>
      {/* Like TabPanel, but mounted all the time: see Profile. */}
      <div role="tabpanel" id="cab-panel-settings" aria-labelledby="cab-tab-settings" hidden={tab !== 'settings'} tabIndex={0} class="tabs__panel">
        <Profile active={tab === 'settings'} onAvatar={openPicker} />
      </div>
      <AvatarDialog open={picking} onClose={() => setPicking(false)} u={u} />
    </div>
  );
}
