// Guide tour logic and nav grouping (pure helpers).
import { describe, it, expect } from 'vitest';
import { TOUR_STEPS, stepSelectors, stepTargetName, shouldAutoStart, nextStep } from '../src/views/guide/tour.js';
import { SECTIONS, SHORTCUTS } from '../src/views/guide/guide-data.js';
import { RAIL_NAV, MORE_NAV, NAV_SECTIONS, groupBySection, OTHER_SECTION_LABEL, BOTTOM_NAV } from '../src/shell/nav.js';

describe('tour', () => {
  it('has 6–8 steps with copy', () => {
    expect(TOUR_STEPS.length).toBeGreaterThanOrEqual(6);
    expect(TOUR_STEPS.length).toBeLessThanOrEqual(8);
    for (const s of TOUR_STEPS) {
      expect(s.title).toBeTruthy();
      expect(s.text).toBeTruthy();
    }
  });

  it('targets rail items on wide layouts and the tab bar or «Ещё» on phones', () => {
    const practice = TOUR_STEPS.find((s) => s.id === 'practice');
    expect(stepTargetName(practice, false)).toBe('practice');
    expect(stepTargetName(practice, true)).toBe('more');
    expect(stepSelectors(practice, true)).toEqual(['[data-tour="more"]']);
    expect(stepSelectors(TOUR_STEPS[0], false)).toEqual([]);
    expect(stepSelectors(TOUR_STEPS.find((s) => s.id === 'today'), false)).toEqual(['[data-tour="today"]', '[data-tour="plan"]']);
  });

  it('starts once, after onboarding, on the Today page', () => {
    expect(shouldAutoStart({ onboardingDone: true, tour: {} }, '/')).toBe(true);
    expect(shouldAutoStart({ onboardingDone: true }, '/')).toBe(true);
    expect(shouldAutoStart({ onboardingDone: true, tour: { main: 123 } }, '/')).toBe(false);
    expect(shouldAutoStart({ onboardingDone: false, tour: {} }, '/')).toBe(false);
    expect(shouldAutoStart({ onboardingDone: true, tour: {} }, '/library')).toBe(false);
    expect(shouldAutoStart({ onboardingDone: true, tour: {} }, '/', true)).toBe(false);
  });

  it('moves between steps and reports the end', () => {
    expect(nextStep(0, -1)).toEqual({ index: 0, done: false });
    expect(nextStep(2, 1)).toEqual({ index: 3, done: false });
    expect(nextStep(TOUR_STEPS.length - 1, 1).done).toBe(true);
  });
});

describe('guide data', () => {
  it('covers every main section', () => {
    const paths = SECTIONS.map((s) => s.path);
    for (const p of ['/', '/learn', '/practice', '/listening', '/library', '/collocations', '/phrasal', '/grammar', '/speaking', '/images', '/map', '/placement', '/stats']) {
      expect(paths).toContain(p);
    }
    expect(SHORTCUTS.length).toBeGreaterThan(0);
  });
});

describe('nav sections', () => {
  it('groups the rail by section headings', () => {
    const groups = groupBySection(RAIL_NAV);
    expect(groups.map((g) => g.label)).toEqual([NAV_SECTIONS.study, NAV_SECTIONS.material, NAV_SECTIONS.tools]);
    expect(groups.reduce((n, g) => n + g.items.length, 0)).toBe(RAIL_NAV.length);
  });

  it('groups the phone «Ещё» sheet and keeps the rest together', () => {
    const groups = groupBySection(MORE_NAV, OTHER_SECTION_LABEL);
    expect(groups.at(-1).label).toBe(OTHER_SECTION_LABEL);
    expect(groups.at(-1).items.map((i) => i.name)).toEqual(BOTTOM_NAV.map((i) => i.name));
    expect(groups.reduce((n, g) => n + g.items.length, 0)).toBe(MORE_NAV.length);
  });
});
