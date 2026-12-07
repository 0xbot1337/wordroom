// Placeholder: first visit (name, level, daily goal, optional level test).
import { PlaceholderPage } from '../_placeholder.jsx';
import { Button } from '../../components/index.js';
import { updateSettings } from '../../lib/store.js';
import { navigate } from '../../lib/router.js';

export default function Onboarding() {
  const finish = () => {
    updateSettings({ onboardingDone: true });
    navigate('/', { replace: true });
  };
  return (
    <PlaceholderPage title="Знакомство" lead="Выбери уровень и сколько новых слов учить в день.">
      <Button variant="primary" onClick={finish}>Начать</Button>
    </PlaceholderPage>
  );
}
