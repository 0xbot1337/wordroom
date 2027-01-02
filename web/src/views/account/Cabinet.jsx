// The learner's cabinet (/account when signed in): who I am, the sections of the profile and the overview.
// «Мои слова» and «Вход и пароль» are pages of their own: #/account?tab=words, #/account?tab=settings.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { ArrowLeft, Flame, Pencil, ShieldCheck } from 'lucide-preact';
import { Button, Card, Chip, LevelChip } from '../../components/index.js';
import { HubCards } from '../../components/HubCards.jsx';
import { currentHubs, profileInHeader } from '../../shell/Chrome.jsx';
import { navigate } from '../../lib/router.js';
import { Avatar } from '../../components/Avatar.jsx';
import { DAY_FORMS, LEVELS, countLabel } from '../../lib/labels.js';
import { formatDate } from '../../lib/plus.js';
import { daily, reviews, settings, theory, user } from '../../lib/store.js';
import { AvatarDialog } from './AvatarDialog.jsx';
import { MyWords } from './MyWords.jsx';
import { Overview } from './Overview.jsx';
import { Profile, ReviewQueue } from './Profile.jsx';
import { activity } from './summary.js';
import { timeOf, workByDay } from '../../lib/journal.js';
import { activeDates } from '../path/plan.js';
import './cabinet.css';

export const tabOf = (query) => (query?.tab === 'words' || query?.tab === 'settings' ? query.tab : 'overview');

/** The other sections of the profile, right under the name: nothing is hidden behind a scroll on a phone. */
export function ProfileSections() {
  // The header of «Wordroom 2.0» has most of them already.
  const items = currentHubs().find((h) => h.id === 'profile').items.filter((i) => (profileInHeader() ? ['look', 'sources'].includes(i.name) : i.name !== 'account'));
  return <HubCards compact items={items} label="Разделы профиля" />;
}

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

const TITLES = { words: 'Мои слова', settings: 'Вход и пароль' };

export function Cabinet({ query = {}, now: nowProp }) {
  const u = user.value;
  const tab = tabOf(query);
  const [picking, setPicking] = useState(false);
  const log = reviews.value;
  const day = daily.value;
  const now = nowProp ?? new Date();
  const act = useMemo(() => {
    const work = workByDay(log, theory.value.days, activeDates(theory.value.path ?? {}));
    return { ...activity(log, day, now), days: work.size, ms: timeOf(work, [...work.keys()]) };
  }, [log, day, theory.value, now.toDateString()]);
  // The subscription has its own page; old links still come here.
  useEffect(() => { if (query.tab === 'plus') navigate('/plus', { replace: true }); }, [query.tab]);
  if (!u) return null;
  const openPicker = () => setPicking(true);
  return (
    <div class="cab">
      {tab === 'overview' ? <Head u={u} streak={act.streak} onAvatar={openPicker} /> : (
        <div class="cab-back">
          <a href="#/account"><ArrowLeft aria-hidden="true" />Профиль</a>
          <h2>{TITLES[tab]}</h2>
        </div>
      )}
      {tab === 'overview' && <ProfileSections />}
      <ReviewQueue key={u.id} />
      {tab === 'overview' && <Overview act={act} now={now} />}
      {tab === 'words' && <MyWords />}
      {/* Mounted all the time: see Profile. */}
      <div hidden={tab !== 'settings'}><Profile active={tab === 'settings'} onAvatar={openPicker} /></div>
      <AvatarDialog open={picking} onClose={() => setPicking(false)} u={u} />
    </div>
  );
}
