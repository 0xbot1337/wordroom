# Say by Day

The `redesign` branch hosts the independent home screen experiment. Keep everyday content edits on the normal branch. Bring changes from main into redesign when refreshing this preview. Review conflicts before publishing any build.

With workspace dependencies installed, run from the repository root

```sh
npm run dev -w web -- --mode redesign
npm run build -w web -- --mode redesign
```

Serve `web/dist` on its own origin. Never serve this preview at the production origin, even under a different path. Browser storage is keyed by origin. Preview mode keeps progress local, skips server sign-in, content overrides, onboarding and service worker registration, and uses the bundled course files.

The new dashboard is at `#/`. The detailed plan remains at `#/plan`. The regular build uses the original home screen. The private preview deployment is separate from the production workflow and can be refreshed independently.
