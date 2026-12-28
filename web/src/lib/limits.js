// The two numbers of the daily lesson (settings.dailyNew, settings.dailyReviews) and older profiles.
export const NEW_STEPS = [0, 5, 10, 15, 20, 25, 30, 40, 50, 75, 100];
export const REVIEW_STEPS = [0, 10, 20, 30, 40, 50, 75, 100, 150, 200, 1000];
export const ALL_REVIEWS = 1000;
export const DEFAULT_NEW = 10;
export const DEFAULT_REVIEWS = 50;

const whole = (v, max) => (v != null && v !== '' && Number.isInteger(Number(v)) && Number(v) >= 0 ? Math.min(max, Number(v)) : null);

/** Older profiles have `dailyReviewMax`, where 150 was the default nobody chose. server/src/daily-bot.js repeats this rule. */
export function limitsOf(settings) {
  const s = upgradeSettings(settings);
  const old = whole(s?.dailyReviewMax, ALL_REVIEWS);
  return {
    fresh: whole(s?.dailyNew, 500) ?? DEFAULT_NEW,
    reviews: whole(s?.dailyReviews, ALL_REVIEWS) ?? (old && old !== 150 ? old : DEFAULT_REVIEWS),
  };
}

/**
 * Until December 2026 the learner chose minutes a day (15 unless changed). A chosen time becomes two numbers that take
 * about as long; at the default the other settings already say everything. The field `dailyMinutes` goes away.
 */
export function upgradeSettings(settings) {
  if (!settings || typeof settings !== 'object' || !('dailyMinutes' in settings)) return settings;
  const { dailyMinutes, ...rest } = settings;
  const minutes = whole(dailyMinutes, 240);
  if (!minutes || minutes === 15 || rest.dailyReviews != null) return rest;
  const chosen = whole(rest.dailyNew, 500) ?? DEFAULT_NEW;
  if (!chosen) return rest;
  const fits = Math.max(1, Math.round((minutes * 60 * 0.4) / 45));
  const reviews = Math.max(10, Math.round((minutes * 60 * 0.6) / 10 / 10) * 10);
  const old = whole(rest.dailyReviewMax, ALL_REVIEWS);
  return {
    ...rest,
    dailyNew: minutes < 15 ? Math.min(chosen, fits) : Math.max(chosen, Math.min(20, fits)),
    dailyReviews: old && old !== 150 ? Math.min(old, reviews) : reviews,
  };
}

/** «Сколько времени»: the size of a lesson for the minutes chosen: 60 % for new words (45 s each), the rest for reviews (10 s each). */
export const LESSON_MINUTES = [5, 10, 15, 20, 30];
export const sizeFor = (minutes) => ({ dailyNew: Math.round((minutes * 60 * 0.6) / 45), dailyReviews: Math.round((minutes * 60 * 0.4) / 10) });
