// Does the learner want less motion: the setting of the system or «Анимация: Выключена» in the look of the site.
// CSS knows both on its own (base.css, looks.css); this is for scripts that move something themselves.
export const reducedMotion = () => (typeof document !== 'undefined' && document.documentElement.dataset.motion === 'off')
  || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
