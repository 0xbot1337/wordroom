import { Moon, Sun } from 'lucide-preact';
import { settings, updateSettings } from '../lib/store.js';
import { resolvedTheme } from '../lib/theme.js';
import { IconButton } from '../components/index.js';

export function PreviewBrand({ compact = false }) {
  return <span aria-hidden="true" class={compact ? 'sd-brand sd-mark' : 'sd-brand'} />;
}

export function ThemeSwitch() {
  const dark = resolvedTheme(settings.value.theme) === 'dark';
  return <IconButton class="sd-theme" label={dark ? 'Светлая тема' : 'Тёмная тема'}
    icon={dark ? Sun : Moon} onClick={() => updateSettings({ theme: dark ? 'light' : 'dark' })} />;
}
