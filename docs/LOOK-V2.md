# The look «Wordroom 2.0»

**Where it comes from.** Branch `origin/redesign`, commit `cd040909`, forked from main at `dc62c254`. There it is a
build mode («Say by Day») that replaces the site. Here it is one more look: style `v2`, menu layout `v2` and the preset
«Wordroom 2.0» in `lib/looks.js`. The branch was ported by hand, not merged.

**How it is switched.** `say/state.js` has the conditions (`styleV2`, `headerV2`, `hubsAtHome`) and `loadV2()`;
`say/look.js` is the lazy part (css, fonts, header, keeping the pictures for offline work). `routes.js` picks
`say/Dashboard.jsx` for `/` and `say/Subscription.jsx` for `/plus` with the style; `/plan` is the usual «Сегодня»
in every look. Colours are with the other styles in `styles/looks.css`.

**What differs from the branch, and why**

| Branch | Here | Why |
| --- | --- | --- |
| `MODE === 'redesign'` | conditions of `state.js` | switches without a reload, other looks stay as they were |
| `.say-preview[data-style=glass]` | `:root[data-style='v2']`; for the header `:root[data-layout='v2']` | «Стекло» is another style here |
| Logo and name «Say by Day» | Logo and name of Wordroom | one site |
| Section «Практика» | «Учиться» | the name in the menu, the guide and the search |
| `PreviewProfile`, `preview.js`, own storage key, no server, no onboarding, no service worker | left out | a preview needed them, a look does not |
| Subscription with sample prices | `Content` of `views/plus/Plus.jsx` inside his frame | real prices, orders, ЕРИП, promo codes, «Оплата откроется позже» |
| – | `Exam.jsx`, homework, teacher's words, news, language button | newer than the branch |
| – | `site.css` | the other eight colours, touch sizes of 44 px, contrast, blocks of the site |

**How to bring in his later changes**

1. `git fetch`, then `git diff cd040909..origin/redesign -- web/src`.
2. `Dials.jsx`, `home.css` are his files unchanged: copy them. `Lesson.jsx` differs in `close` of `Presets` (the focus
   returns to the button that opened the list). `subscription.css` differs in `.sp-pass .sd-brand` and in `.sb-page.sp-page`
   (`.sp-page` alone is also the page «Разговор»). In `tokens.css`, `dashboard.css`, `glass.css` replace the selectors as in the table.
3. `Dashboard.jsx`, `Header.jsx`, `Subscription.jsx` and everything outside `web/src/say/`: carry over by hand.
4. Corrections of ours go to `site.css`, so that his files stay easy to compare. `home.css` and `subscription.css`
   load after it: start a selector with `.sb-page` to win.
5. Run `test/looks.test.js` and `src/say` (they check the contrast, the scope of the css and both pages), then write the
   new commit at the top of this page.
