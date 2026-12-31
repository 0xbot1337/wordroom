import { settings, updateSettings } from '../lib/store.js';
import { PRESETS, withPreset } from '../lib/looks.js';
import { HUBS } from '../shell/nav.js';
import { FEATURES } from '../lib/features.js';
import './tokens.css';
import './dashboard.css';
import './glass.css';

const style = { id:'say', label:'Say by Day', style:'glass', color:'sky', layout:'top' };

export function installPreview(routes) {
  const home = routes.find(r => r.path === '/');
  routes.unshift({ ...home, name:'daily-settings', title:'Подробный план', path:'/plan', meta:{} });
  HUBS.find(h=>h.id==='today').match.push('/plan');
  // The stock plan still has the original inline controls used by the guided walks.
  for (const item of FEATURES) {
    if (item.hub === 'today' && (!item.path || item.path === '/')) item.path = '/plan';
  }
  Object.assign(home, { title:'Сегодня', load: () => import('./Dashboard.jsx'), meta: { hideBack:true } });
  // Keep the profile's Plus link, but give the preview its own standalone screen.
  const plus = routes.find(r => r.path === '/plus');
  if (plus) Object.assign(plus, { load: () => import('./Subscription.jsx'), meta: { bare:true } });
  document.documentElement.classList.add('say-preview');
  PRESETS.unshift(style);
  const s = settings.peek();
  if (!s.look) {
    let first = true;
    try { first = !localStorage.getItem('say-started'); } catch { /* no local storage */ }
    const next = withPreset(s,style);
    if (first && next.theme === 'system') next.theme = 'dark';
    updateSettings(next);
  }
  try { localStorage.setItem('say-started','1'); } catch { /* optional mirror */ }
}
