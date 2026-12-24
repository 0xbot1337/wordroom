import { useEffect, useRef, useState } from 'preact/hooks';
import { Check, Copy } from 'lucide-preact';
import { Button } from '../../components/index.js';
import { toast } from '../../lib/toast.js';

/** Copies `text`; for two seconds the label says that it worked. */
export function CopyButton({ text, children = 'Скопировать', ...rest }) {
  const [done, setDone] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setDone(false), 2000);
    } catch {
      toast('Браузер не разрешил копирование. Выдели текст и скопируй его вручную.', { tone: 'error', id: 'copy' });
    }
  };
  return (
    <>
      <Button variant="secondary" icon={done ? Check : Copy} onClick={copy} {...rest}>{done ? 'Скопировано' : children}</Button>
      <span class="visually-hidden" role="status">{done ? 'Скопировано' : ''}</span>
    </>
  );
}
