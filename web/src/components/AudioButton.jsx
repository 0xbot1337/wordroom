import { Volume2, AudioLines } from 'lucide-preact';
import { cx } from './cx.js';
import { play, playSentence, stop, isPlaying, playingKey } from '../lib/speech.js';

/**
 * Plays a word clip (neural voice, device fallback) or a sentence (device voice).
 * Shows the playing state; pressing again stops.
 *   <AudioButton id={word.id} text={word.en} clip={word.audio} />
 *   <AudioButton kind="sentence" text={example.en} />
 * variant: 'ghost' | 'soft' | 'secondary'; size: 'm' | 's' | 'l'.
 */
export function AudioButton({ id = null, text = '', clip = null, kind = 'word', label, size = 'm', variant = 'ghost', class: className, onPlay }) {
  const key = kind === 'sentence' ? `s:${text}` : id ?? text;
  const active = isPlaying.value && playingKey.value === key;
  const name = label ?? (kind === 'sentence' ? 'Прослушать пример' : `Прослушать «${text}»`);
  const onClick = (e) => {
    e.stopPropagation();
    if (active) { stop(); return; }
    onPlay?.();
    if (kind === 'sentence') playSentence(text, { key });
    else play({ id, text, clip });
  };
  const Icon = active ? AudioLines : Volume2;
  return (
    <button
      type="button"
      class={cx('icon-btn', `icon-btn--${variant}`, `icon-btn--${size}`, 'audio-btn', active && 'is-playing', className)}
      aria-label={active ? 'Остановить' : name}
      title={active ? 'Остановить' : name}
      aria-pressed={active}
      onClick={onClick}
    >
      <Icon class="icon-btn__icon" aria-hidden="true" />
    </button>
  );
}
