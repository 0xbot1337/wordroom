import { describe, it, expect, vi } from 'vitest';
import { render } from 'preact';
import { fitSize } from '../src/study/fit.js';
import { StudyCard } from '../src/components/Study.jsx';

describe('fitSize', () => {
  it('keeps the size when the word fits', () => {
    expect(fitSize({ max: 72, avail: 600, longest: 400 })).toEqual({ size: 72, tight: false });
  });
  it('shrinks so the longest word fits one line', () => {
    const r = fitSize({ max: 72, min: 26, avail: 300, longest: 600 });
    expect(r.size).toBeLessThan(37);
    expect(r.size).toBeGreaterThanOrEqual(26);
    expect(r.tight).toBe(false);
  });
  it('stops at the minimum and reports tight', () => {
    expect(fitSize({ max: 72, min: 26, avail: 100, longest: 900 })).toEqual({ size: 26, tight: true });
  });
  it('lets phrases use two lines before shrinking', () => {
    expect(fitSize({ max: 60, avail: 400, longest: 200, total: 700, words: 3 }).size).toBe(60);
    expect(fitSize({ max: 60, avail: 400, longest: 200, total: 1200, words: 3 }).size).toBeLessThan(60);
  });
});

describe('StudyCard controls', () => {
  const setup = () => {
    const onFlip = vi.fn();
    const onAudio = vi.fn();
    const container = document.createElement('div');
    document.body.appendChild(container);
    render(
      <StudyCard flipped={false} onFlip={onFlip} front={<button type="button" onClick={onAudio}>audio</button>} back={<p>back</p>} />,
      container,
    );
    return { onFlip, onAudio, container, audio: container.querySelector('button:not(.study-card__hit)') };
  };
  const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  it('a click on the audio button does not flip the card', () => {
    const { onFlip, onAudio, audio } = setup();
    audio.click();
    expect(onAudio).toHaveBeenCalledTimes(1);
    expect(onFlip).not.toHaveBeenCalled();
  });
  it('a click on the card surface flips it', () => {
    const { onFlip, container } = setup();
    container.querySelector('.study-card__face--front').click();
    expect(onFlip).toHaveBeenCalledTimes(1);
  });
  it('Space on the audio button does not reach document hotkeys', () => {
    const { audio } = setup();
    const seen = vi.fn();
    document.addEventListener('keydown', seen);
    key(audio, ' ');
    document.removeEventListener('keydown', seen);
    expect(seen).not.toHaveBeenCalled();
  });
});
