# Say by Day

The `redesign` branch hosts the independent Say by Day interface. Keep everyday content edits on the normal branch. Bring changes from main into redesign when refreshing course content. Review conflicts before publishing any build.

With workspace dependencies installed, run from the repository root

```sh
npm run dev -w web -- --mode redesign
npm run build -w web -- --mode redesign
```

Serve `web/dist` on its own origin. Never serve this preview at the production origin, even under a different path. Browser storage is keyed by origin. Preview mode keeps progress local, skips server sign-in, content overrides, onboarding and service worker registration, and uses the bundled course files.

The new dashboard is at `#/`. The detailed plan remains at `#/plan`. The regular build uses the original home screen. The private preview deployment is separate from the production workflow and can be refreshed independently.

The English preview uses a shared header with Today, Practice, Dictionary and a searchable More menu. Study sessions hide this header. Home uses the existing course settings, daily planner and saved lesson. Changing an active plan requires explicit confirmation. Secondary controls use the shared Options component, which renders its children directly in a standard build.
