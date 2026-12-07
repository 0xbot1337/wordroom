// Vitest setup (jsdom): IndexedDB polyfill and the browser APIs jsdom lacks.
import 'fake-indexeddb/auto';

if (typeof window !== 'undefined') {
  if (!window.matchMedia) {
    window.matchMedia = (query) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    });
  }
  window.scrollTo = () => {}; // jsdom only logs "Not implemented"
}
