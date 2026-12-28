// «Есть только 3 минуты» (/quick): five due words, or three to five tasks on the weakest place.
import { useEffect } from 'preact/hooks';
import { navigate } from '../../lib/router.js';
import { isDue } from '../../lib/srs.js';
import { progress } from '../../lib/store.js';

export const quickPath = (items, now = new Date()) => { const due = [...items.values()].filter((it) => isDue(it, now)).length; return due >= 3 ? `/review?n=${Math.min(6, due)}` : '/weak?n=5'; };
export default function Quick() {
  useEffect(() => { navigate(quickPath(progress.peek()), { replace: true }); }, []);
  return <div class="page" role="status">Подбираем короткое занятие…</div>;
}
