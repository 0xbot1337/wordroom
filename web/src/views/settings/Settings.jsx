// Placeholder: settings (theme, daily goal, voice, retention…).
import { PlaceholderPage } from '../_placeholder.jsx';
import { Button } from '../../components/index.js';

export default function Settings() {
  return (
    <PlaceholderPage title="Настройки" lead="Тема, голос, цель на день.">
      <Button href="#/settings/offline" variant="secondary">Офлайн-режим</Button>
    </PlaceholderPage>
  );
}
