// End-of-session screen: what was done and what comes next.
import { useEffect, useRef } from 'preact/hooks';
import { Button, cx } from '../components/index.js';
import { countLabel, plural, WORD_FORMS } from '../lib/labels.js';
import { formatMinutes, mainRu } from './text.js';
import { raf, cancelRaf } from './parts.jsx';

/**
 * Props:
 *   stats: sessionStats() → { answers, correct, pct, learned, known, reviewed, mistakes, ms }
 *   nextDue: { tomorrow, week } (nextDueCounts)
 *   mistakes?: StudyItem[] — words answered wrong (opened with onDetails)
 *   onHome() — «К плану на сегодня»; onMore?() — «Ещё 10 слов» (hidden without it)
 *   levelUp?: { known, met, next, onUp } — most new words were known: offer the next level
 *   footer? — a note above the buttons
 *   onDetails?(item) · title? · moreLabel? · homeLabel? · busy? (onMore is loading)
 */
export function SessionSummary({ stats, nextDue, mistakes = [], onHome, onMore, onDetails, title = 'Занятие завершено', moreLabel = 'Ещё 10 слов', homeLabel = 'К плану на сегодня', busy = false, levelUp = null, footer = null }) {
  const head = useRef(null);
  useEffect(() => {
    const id = raf(() => head.current?.focus({ preventScroll: true }));
    return () => cancelRaf(id);
  }, []);
  const s = stats ?? {};
  const cardsOnly = !s.answers && (s.selfRatings || s.skipped);
  const tiles = cardsOnly ? [
    { label: 'Слов оценено', value: s.selfRatedWords, hint: 'Оценок с повторами — ' + s.selfRatings },
    { label: 'Отмечено «Снова»', value: s.againKeys.length },
    { label: 'Без оценки', value: s.skipped },
    { label: 'Время', value: formatMinutes(s.ms ?? 0) },
  ] : [
    { label: 'Верных ответов', value: s.pct == null ? '—' : `${s.pct} %`, hint: s.answers ? `${s.correct} из ${s.answers}` : 'заданий не было' },
    { label: 'Новых слов выучено', value: String(s.learned ?? 0), hint: s.known ? `ещё ${countLabel(s.known, WORD_FORMS)} ты уже знал` : null },
    { label: 'Повторено', value: String(s.reviewed ?? 0), hint: null },
    { label: 'Время', value: formatMinutes(s.ms ?? 0), hint: null },
  ];
  const t = nextDue?.tomorrow ?? 0;
  const w = nextDue?.week ?? 0;
  return (
    <section class="summary" aria-labelledby="summary-title">
      <div class="summary__head">
        <h2 id="summary-title" class="summary__title" tabIndex={-1} ref={head}>{title}</h2>
        <p class="summary__lead">{cardsOnly
          ? 'В карточках ты оцениваешь себя сам. Для проверки выбери упражнение с ответами.'
          : leadText(s)}</p>
        {!cardsOnly && Boolean(s.selfRatings || s.skipped) && <p class="summary__lead">
          Самооценок — {s.selfRatings}, пропущено — {s.skipped}. В точность входят только проверяемые ответы.
        </p>}
        {s.answers>0 && <p class="summary__lead">С первой попытки без помощи — {s.firstRight} из {s.unassisted}. С подсказкой — {s.assisted}. Повторных попыток — {s.corrections}.</p>}
        {s.deferred>0 && <p class="summary__lead">Перенесли сложные слова на следующее занятие — {s.deferred}. Можешь разобрать их ниже.</p>}
      </div>
      <dl class="summary__stats">
        {tiles.map((tile) => (
          <div key={tile.label} class="summary__stat">
            <dt>{tile.label}</dt>
            <dd class="summary__value tabular">{tile.value}</dd>
            {tile.hint && <dd class="summary__hint">{tile.hint}</dd>}
          </div>
        ))}
      </dl>
      <p class="summary__next">
        {t > 0 ? `Завтра на повторение: ${countLabel(t, WORD_FORMS)}.` : 'Завтра повторять нечего.'}
        {w > t ? ` За неделю: ${countLabel(w, WORD_FORMS)}.` : ''}
      </p>
      {levelUp && (
        <div class="summary__mistakes">
          <h3 class="summary__subtitle">Слова этого уровня уже знакомы</h3>
          <p class="summary__hint">Отмечено «Уже знаю»: {levelUp.known} из {levelUp.met}. На уровне {levelUp.next} новых для тебя слов будет больше. Уровень можно вернуть на странице «Сегодня».</p>
          <Button variant="secondary" onClick={levelUp.onUp}>Перейти на {levelUp.next}</Button>
        </div>
      )}
      {mistakes.length > 0 && (
        <div class="summary__mistakes">
          <h3 class="summary__subtitle">{s.againKeys?.length ? 'Стоит повторить' : plural(mistakes.length, ['Слово с ошибкой', 'Слова с ошибками', 'Слова с ошибками'])}</h3>
          <ul class="summary__list" role="list">
            {mistakes.slice(0, 8).map((it) => (
              <li key={it.key}>
                {onDetails ? (
                  <button type="button" class="summary__word" onClick={() => onDetails(it)}>
                    <span class="word" lang="en">{it.en}</span> <span class="muted">{mainRu(it.ru)}</span>
                  </button>
                ) : (
                  <span class="summary__word"><span class="word" lang="en">{it.en}</span> <span class="muted">{mainRu(it.ru)}</span></span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {footer}
      <div class={cx('summary__actions', onMore && 'summary__actions--two')}>
        {onMore && <Button variant="secondary" size="l" onClick={onMore} loading={busy}>{moreLabel}</Button>}
        <Button variant="primary" size="l" onClick={onHome}>{homeLabel}</Button>
      </div>
    </section>
  );
}

function leadText(s) {
  if (!s.answers && !s.known) return 'В этом занятии не было заданий.';
  if (s.pct === 100) return 'Все ответы верные.';
  if (s.mistakes > 0) return `Ошибок: ${s.mistakes}. Слова с ошибками — ниже, их полезно открыть ещё раз.`;
  return 'Прогресс сохранён.';
}
