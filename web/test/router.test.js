import { describe, it, expect, beforeEach } from 'vitest';
import {
  compilePath, setRoutes, matchRoute, parseHash, legacyRedirect, buildPath, href, startRouter, navigate,
  route, inSession, sessionOverride, inBare, bareOverride, isActive, __resetRouter,
} from '../src/lib/router.js';
import { routes } from '../src/routes.js';

describe('matching', () => {
  beforeEach(() => {
    __resetRouter();
    setRoutes(routes);
  });

  const m = (path) => {
    const found = matchRoute(path);
    return found && { name: found.def.name, params: found.params };
  };

  it('matches static routes', () => {
    expect(m('/')).toEqual({ name: 'today', params: {} });
    expect(m('/learn').name).toBe('learn');
    expect(m('/review').name).toBe('review');
    expect(m('/settings/offline').name).toBe('settings-offline');
    expect(m('/stats').name).toBe('stats');
  });

  it('extracts and decodes params', () => {
    expect(m('/word/A1%3Ayou')).toEqual({ name: 'word', params: { id: 'A1:you' } });
    expect(m('/word/B1%3Aaccording%20to')).toEqual({ name: 'word', params: { id: 'B1:according to' } });
    expect(m('/map/A1%3Acat')).toEqual({ name: 'map-word', params: { id: 'A1:cat' } });
    expect(m('/phrasal/p%3AUP')).toEqual({ name: 'phrasal-group', params: { group: 'p:UP' } });
    expect(m('/images/animals')).toEqual({ name: 'images-deck', params: { deck: 'animals' } });
  });

  it('restricts enumerated params', () => {
    for (const mode of ['cards', 'quiz', 'spelling', 'sentences']) {
      expect(m(`/practice/${mode}`)).toEqual({ name: 'practice-run', params: { mode } });
    }
    expect(m('/practice/dance').name).toBe('not-found');
    expect(m('/library/favorites')).toEqual({ name: 'library-list', params: { list: 'favorites' } });
    expect(m('/library/mine').params.list).toBe('mine');
    expect(m('/library/other').name).toBe('not-found');
  });

  it('marks session routes', () => {
    const session = routes.filter((r) => r.meta?.session).map((r) => r.name);
    expect(session.sort()).toEqual(['learn', 'practice-run', 'review']);
  });

  it('accepts a trailing slash and sends unknown paths to not-found', () => {
    expect(m('/library/').name).toBe('library');
    expect(m('/nope/deeper').name).toBe('not-found');
  });

  it('every route has a title and a loader', () => {
    for (const r of routes) {
      expect(typeof r.title).toBe('string');
      expect(typeof r.load).toBe('function');
    }
  });

  it('compiles patterns', () => {
    const { re, keys } = compilePath('/a/:x/b/:y(one|two)');
    expect(keys).toEqual(['x', 'y']);
    expect(re.test('/a/1/b/two')).toBe(true);
    expect(re.test('/a/1/b/three')).toBe(false);
  });
});

describe('parseHash / buildPath / href', () => {
  it('parses path and query', () => {
    expect(parseHash('#/library/difficult?q=go&page=2')).toEqual({ path: '/library/difficult', query: { q: 'go', page: '2' }, foreign: null });
    expect(parseHash('')).toEqual({ path: '/', query: {}, foreign: null });
    expect(parseHash('#//word//x/')).toMatchObject({ path: '/word/x' });
    expect(parseHash('#tgWebAppData=abc')).toMatchObject({ path: '/', foreign: 'tgWebAppData=abc' });
  });

  it('builds encoded paths', () => {
    expect(buildPath('/word/:id', { id: 'A1:you' })).toBe('/word/A1%3Ayou');
    expect(buildPath('/practice/:mode(cards|quiz)', { mode: 'quiz' }, { c: 'phrasal', empty: '' })).toBe('/practice/quiz?c=phrasal');
    expect(href('/library')).toBe('#/library');
    expect(href('stats')).toBe('#/stats');
  });
});

describe('legacy redirects', () => {
  it('maps the old study hashes', () => {
    expect(legacyRedirect('#study/words/home')).toBe('#/');
    expect(legacyRedirect('#study/words')).toBe('#/');
    expect(legacyRedirect('#study/words/cards')).toBe('#/practice/cards');
    expect(legacyRedirect('#study/words/tests')).toBe('#/practice/quiz');
    expect(legacyRedirect('#study/words/spelling')).toBe('#/practice/spelling');
    expect(legacyRedirect('#study/words/sentences')).toBe('#/practice/sentences');
    expect(legacyRedirect('#study/words/library')).toBe('#/library');
    expect(legacyRedirect('#study/words/favorites')).toBe('#/library/favorites');
    expect(legacyRedirect('#study/words/difficult')).toBe('#/library/difficult');
  });

  it('maps phrasal and image collections', () => {
    expect(legacyRedirect('#study/phrasal/home')).toBe('#/phrasal');
    expect(legacyRedirect('#study/phrasal/tests')).toBe('#/practice/quiz?c=phrasal');
    expect(legacyRedirect('#study/images/cards')).toBe('#/practice/cards?c=images');
    expect(legacyRedirect('#study/images/library')).toBe('#/images');
  });

  it('maps the old plan and dashboard hashes', () => {
    expect(legacyRedirect('#plan/new/words')).toBe('#/learn');
    expect(legacyRedirect('#plan/review/phrasal')).toBe('#/review');
    expect(legacyRedirect('#review-pool/words')).toBe('#/review');
    expect(legacyRedirect('#home')).toBe('#/');
    expect(legacyRedirect('#something-else')).toBe('#/');
  });

  it('leaves new hashes and Telegram launch data alone', () => {
    expect(legacyRedirect('#/library')).toBeNull();
    expect(legacyRedirect('')).toBeNull();
    expect(legacyRedirect('#tgWebAppData=query_id%3D1&tgWebAppVersion=7.0')).toBeNull();
  });
});

describe('runtime', () => {
  beforeEach(() => {
    __resetRouter();
    window.history.replaceState(null, '', '#/');
  });

  it('follows navigate() and keeps query params', () => {
    startRouter(routes);
    expect(route.value.name).toBe('today');
    navigate('/word/A1%3Ayou?from=library');
    expect(route.value).toMatchObject({ name: 'word', params: { id: 'A1:you' }, query: { from: 'library' }, path: '/word/A1%3Ayou' });
    expect(window.location.hash).toBe('#/word/A1%3Ayou?from=library');
    expect(isActive('/word')).toBe(true);
    expect(isActive('/', { exact: true })).toBe(false);
  });

  it('redirects legacy hashes on start', () => {
    window.history.replaceState(null, '', '#study/words/cards');
    startRouter(routes);
    expect(window.location.hash).toBe('#/practice/cards');
    expect(route.value.name).toBe('practice-run');
    expect(inSession.value).toBe(true);
  });

  it('switches session mode by route meta or override', () => {
    startRouter(routes);
    navigate('/listening');
    expect(inSession.value).toBe(false);
    sessionOverride.value = 1;
    expect(inSession.value).toBe(true);
    sessionOverride.value = 0;
    navigate('/learn');
    expect(inSession.value).toBe(true);
  });

  it('keeps session flag separate from bare (chrome-less) mode', () => {
    startRouter(routes);
    navigate('/learn');
    expect(inSession.value).toBe(true);
    expect(inBare.value).toBe(false);
    bareOverride.value = 1;
    expect(inBare.value).toBe(true);
    bareOverride.value = 0;
  });

  it('shows not-found for unknown paths', () => {
    startRouter(routes);
    navigate('/does/not/exist');
    expect(route.value.name).toBe('not-found');
    expect(route.value.params.rest).toBe('does/not/exist');
  });
});
