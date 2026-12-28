import { settings, updateSettings } from '../lib/store.js';
import './tokens.css';
import './dashboard.css';
import './glass.css';

export function installPreview(routes) {
  const home = routes.find(r => r.path === '/');
  routes.unshift({ ...home, name: 'daily-settings', path: '/plan', meta: {} });
  Object.assign(home, { title:'Сегодня', load: () => import('./Dashboard.jsx'), meta: { hideBack:true } });
  document.documentElement.classList.add('say-preview');
  try {
    if (settings.peek().theme === 'system' && !localStorage.getItem('say-started')) {
      updateSettings({ theme: 'dark' });
    }
    localStorage.setItem('say-started','1');
  } catch { /* Private browsing may block storage. Keep the system theme. */ }
}

