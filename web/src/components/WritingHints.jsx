// Soft hints under a free answer (lib/writing-hints.js): appear after a pause in typing and never block anything.
import { useEffect, useState } from 'preact/hooks';
import { writingHints } from '../lib/writing-hints.js';

export function WritingHints({ text, delay = 700 }) {
  const [shown, show] = useState([]);
  useEffect(() => {
    const t = setTimeout(() => show(writingHints(text)), delay);
    return () => clearTimeout(t);
  }, [text]);
  if (!shown.length) return null;
  return (
    <aside class="write-hints" aria-label="Возможные ошибки">
      <p><strong>Возможно, стоит проверить</strong></p>
      <ul>{shown.map((h) => <li key={h.at}><mark lang="en">{h.text}</mark>{h.better && <> → <span lang="en">{h.better}</span></>}<br /><span class="muted">{h.why}</span></li>)}</ul>
      <p class="muted">Подсказка знает только частые ошибки. Если она молчит, это ещё не значит, что всё верно.</p>
    </aside>
  );
}
