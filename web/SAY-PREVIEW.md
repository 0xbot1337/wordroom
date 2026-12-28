# Say by Day

The `redesign` branch hosts the independent Say by Day interface. Keep everyday content edits on the normal branch. Bring changes from main into redesign when refreshing course content. Review conflicts before publishing any build.

With workspace dependencies installed, run from the repository root

```sh
npm run dev -w web -- --mode redesign
npm run build -w web -- --mode redesign
```

Serve `web/dist` on its own origin. Never serve this preview at the production origin, even under a different path. Browser storage is keyed by origin. Preview mode keeps progress local, skips server sign-in, content overrides, onboarding and service worker registration, and uses the bundled course files.

The new dashboard is at `#/`. The detailed plan remains at `#/plan`. The regular build uses the original home screen. The private preview deployment is separate from the production workflow and can be refreshed independently.

The preview uses the latest five hubs, course switcher, feature search, guided walks and appearance settings. The initial Say by Day preset uses the glass style, sky colour and top navigation. The preview dashboard is available in both modes and adapts to the four navigation layouts. The main site's stock Today view remains available at #/plan. Use the same settings.dailyNew and settings.dailyReviews, CountStepper and todayPlan as the full view. Time is an estimate, not a setting. Replacing a saved lesson requires explicit confirmation. Keep the upstream materials, progression, migrations and session code in sync with main.
