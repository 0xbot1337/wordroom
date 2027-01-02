# Wordroom 2 — design system

Built with the project skills in `.claude/skills/`: `frontend-design` (direction, restraint, copy),
`ui-ux-pro-max` (UX rules — read `references/quick-reference.md` §1–§9 and the Pre-Delivery
Checklist in `references/pro-rules.md`; search with
`C:/Users/PC/tools/python/python.exe .claude/skills/ui-ux-pro-max/scripts/search.py "<query>" --domain ux`),
and `design-taste-frontend` (taken for its interaction, motion, edge and accessibility discipline;
its landing-page rules — one section per screen, photographs, dealt heroes — do not apply to an app).

The ui-ux-pro-max design-system search for "language learning app" proposed claymorphism with
Baloo 2 + Comic Neue and indigo. We rejected it: it is built for children, the fonts have no
Cyrillic, and indigo/violet is the generic default. The direction below is ours.

## 1. Subject, audience, job

- Subject: a quiet study room for English words. Words are the material: headwords set large, in a
  bookish serif, on clean index-card surfaces.
- Audience: Russian-speaking teens and adults, mostly on phones, 10–20 minute sessions, often offline.
- Primary job of every screen: get the learner into today's session in one tap, keep them focused
  there, and let them look up any word in two taps.
- The one memorable thing: **the word map** (a navy night-sky constellation of words, Obsidian-like)
  and the **large serif headword** on study cards. Everything else stays quiet.

## 2. Colour tokens (semantic; components never use raw hex)

Light (`:root`, `[data-theme="light"]`):
| token | value | use |
|---|---|---|
| `--bg` | `#F4F6F9` | app background |
| `--surface` | `#FFFFFF` | cards, sheets, inputs |
| `--surface-2` | `#EAEFF5` | wells, chips, hover |
| `--line` | `#D5DCE6` | borders, dividers (≥3:1 for control boundaries uses `--line-strong`) |
| `--line-strong` | `#8592A7` | input borders, focusable boundaries |
| `--ink` | `#14213B` | primary text |
| `--ink-2` | `#475670` | secondary text (≥4.5:1 on bg and surface) |
| `--accent` | `#2251CC` | primary actions, links, focus ring |
| `--accent-ink` | `#FFFFFF` | text on accent |
| `--accent-soft` | `#E3EAFB` | selected nav item, soft buttons |
| `--good` | `#177A4D` | correct, known |
| `--good-soft` | `#DDF2E7` |  |
| `--warn` | `#8A5A00` (text) / `#E0A21B` (fill) | learning, due |
| `--warn-soft` | `#FBF0D6` |  |
| `--bad` | `#C0362E` | wrong, again |
| `--bad-soft` | `#FBE3E1` |  |
| `--night` | `#0D1830` | word-map canvas, hero panels |

These are the values of the default look «Кабинет, синий»; the learner can choose another one (§2a).

Dark (`[data-theme="dark"]`; «Авто» is resolved to light or dark in `lib/theme.js` and `public/theme-boot.js`):
`--bg #0C1322`, `--surface #131C2E`, `--surface-2 #1B2740`, `--line #26334D`, `--line-strong #5B6B88`,
`--ink #E8EDF6`, `--ink-2 #A9B5CB`, `--accent #7EA0FF`, `--accent-ink #0C1322`, `--accent-soft #1C2B52`,
`--good #4CC38A`, `--warn #F0B941`, `--bad #FF7A70`, soft variants at ~15% opacity, `--night #070D1B`.

Level colours (chips, map nodes; always paired with the text label, never colour alone):
A1 `#1F9E8F`, A2 `#2C86C9`, B1 `#2251CC`, B2 `#1B3A8C`, C1 `#B5562B`, C2 `#7C3A1A`, X `#6B7689`
(dark theme uses the same hues lightened ~25% for contrast).

Telegram: when inside the Mini App, `--bg`, `--surface`, `--ink`, `--ink-2`, `--accent`,
`--accent-ink` are overridden from `Telegram.WebApp.themeParams` (bg_color, secondary_bg_color,
text_color, hint_color, button_color, button_text_color).

## 2a. Looks (`/settings/look`)

`settings.look = { style, color, layout, size, width, motion }`, the mode is `settings.theme`. The lists are in
`lib/looks.js`, the values in `styles/looks.css`; every value is an attribute on `<html>` (`data-style`,
`data-color`, …). A look only sets tokens; the few rules that tokens cannot express are at the end of `looks.css`.
The same attributes on any element make a live preview (`LookPreview.jsx`).

- Styles: Кабинет, Wordroom 2.0, Премиум, Графит, Бумага, Тетрадь, Плакат, Стекло, Мягкий. Nine accent colours. Ready-made
  combinations: `PRESETS`. «Графит» uses the neutral colours, radii and spacing of OpenUI (thesysdev/openui, MIT).
- «Wordroom 2.0» (`v2`) is more than tokens: the style has its own home page and its own look of `/plus`, the menu
  layout «Шапка 2.0» its own header. The code is in `web/src/say/`, loads only when the look needs it, and is
  explained in `docs/LOOK-V2.md`. Its css is scoped by `[data-style='v2']` / `[data-layout='v2']`.
- Shape tokens for components: `--font-head`, `--r-ctl`, `--bw`, `--card-bg`, `--card-line`, `--card-shadow`,
  `--btn-shadow`, `--press-scale`, `--rail-bg`, `--bar-bg`, `--bar-filter`.
- A new style or colour must pass `web/test/looks.test.js`: text 4.5:1 and control borders 3:1 in every
  style × colour × mode.

## 3. Type

- UI: **Onest Variable** (designed for Cyrillic), self-hosted via `@fontsource-variable/onest`.
- Words and example sentences: **Literata Variable** (serif, Cyrillic + Latin + IPA glyphs), via
  `@fontsource-variable/literata`. Headwords use Literata 600; IPA uses Literata 400 italic-off.
- Scale (rem at 16px): 0.75 · 0.875 · 1 · 1.125 · 1.375 · 1.75 · 2.25 · 3 · 4 (headword on study card: clamp(2.25rem, 8vw, 4rem)).
- Body 1rem / 1.5; UI labels 0.875rem / 1.4 weight 500; headings weight 650, letter-spacing -0.01em.
- No ALL-CAPS labels, no eyebrow labels above every heading, no one-word coloured accents in headings,
  no middle-dot meta strings, no "→" appended to buttons.
- Line length ≤ 72ch for any paragraph.

## 4. Space, radius, elevation, icons

- Spacing scale (px): 4 8 12 16 24 32 48 64. Page gutter 16 (phone) / 24 (tablet) / 32 (desktop).
- Radius: `--r-s 8px` (chips, small buttons), `--r-m 12px` (buttons, inputs), `--r-l 20px` (cards,
  sheets, dialogs). Study card `--r-l`. Avatars round.
- Elevation: cards are bordered, flat. Only floating things (dialogs, popovers, toasts, the study
  card while dragged) get `--shadow: 0 8px 24px rgba(13,24,48,.12)` (dark: `rgba(0,0,0,.45)`).
- Icons: `lucide-preact`, stroke 1.75, sizes 16 / 20 / 24 tokens, `aria-hidden` when next to text.
  No emoji as icons.
- Touch targets ≥ 44×44 px, ≥ 8 px apart.

## 5. Layout

```
Desktop ≥ 1024                          Phone < 768
┌────────┬──────────────────────┬─────┐  ┌──────────────────────┐
│ Rail   │  Page (max 960)      │Focus│  │ Top bar (title, sync)│
│ logo   │                      │panel│  ├──────────────────────┤
│ nav    │                      │(≥1280│ │  Page                │
│ ...    │                      │ only)│ │                      │
│ profile│                      │      │ ├──────────────────────┤
└────────┴──────────────────────┴─────┘  │ Tab bar (5 items)    │
                                          └──────────────────────┘
```
- Five hubs, the same on every screen: Сегодня, Учиться, Словарь, Экзамены, Профиль (`shell/nav.js`). The German
  course has four, without Экзамены. The sections of the open hub are listed under it in the side menu, or as a
  bar on top of the page. «Профиль» holds the statistics, settings, look, test, subscription, guide and sources.
- Menu layouts (`data-layout`): `side`, `slim` (icons with labels), `top` (one row), `dock` (floating bar),
  `old` (one long list), `v2` (header with the timer, the music and links; it stays above the page on phones). Below
  768 px every layout is a tab bar of the five hubs at the bottom (`dock`: floating). Respect
  `env(safe-area-inset-bottom)`; sticky things at the bottom use `--sticky-bottom` (height of the bar or the dock).
- Nothing new gets its own menu item: add a section to a hub, describe it in `lib/features.js` (the guide and the
  search print this list, and «Показать путь» walks the menu to it; `test/guide-tour.test.js` checks the targets).
- **Session mode** (any study/exercise/test run): full-screen route, no rail/tab bar/music; a thin
  top bar with Close (X), progress bar and counter; the card centred; answer controls in the thumb
  zone at the bottom on phones. Keyboard: Space = flip/replay audio, 1–4 = options/ratings,
  Enter = check/next, Esc = close (with confirm if progress would be lost).
- Focus tools (music player, focus timer, notes) live in a "Фокус" panel: right column on ≥1280,
  a sheet elsewhere — never on top of the study card.

## 6. Components (web/src/components)

Button (primary | secondary | ghost | danger; sizes m/l; loading state keeps width), IconButton
(requires `label`), Chip/Badge (level chip with colour + text), Card (bordered surface; `as` for
links — whole card clickable gets hover lift 2px + border `--line-strong`), Segmented control,
Tabs, Dialog (focus trap, Esc, returns focus, scrim `rgba(8,14,28,.55)`), Sheet (phone bottom
sheet), Toast (aria-live polite), ProgressBar, ProgressRing, Empty state (says what to do next),
Skeleton (only for waits > 300 ms), AudioButton (plays clip or device voice; shows playing state),
WordLink (opens word sheet), StudyCard (flip), OptionButton (1–4 with key hint, states: idle,
selected, correct, wrong, disabled), TextAnswer (input + check, shows diff on error), LevelPicker,
SearchField.

## 7. Motion (tokens)

- `--t-fast 120ms` (press, hover), `--t-med 200ms` (toasts, sheet), `--t-flip 280ms` (card flip),
  easing `cubic-bezier(.2,.7,.2,1)`; exits ~70% of entry duration.
- Motion answers actions only: flip, correct (option fills `--good-soft`, check icon), wrong (option
  `--bad-soft` + 4px shake once), progress bar fill, sheet/dialog open. No scroll-reveal, no fade-in
  on every section, no parallax, no auto-rotating content.
- `prefers-reduced-motion: reduce` → flips become cross-fades, no shake, durations ≤ 80 ms.

## 8. Voice (Russian UI copy)

- Address the learner as «ты», plain verbs, sentence case: «Начать занятие», «Проверить», «Дальше»,
  «Уже знаю», «Добавить слово», «Скачать уровень B1 для офлайна».
- Numbers state the work: «12 повторений и 10 новых слов, около 15 минут».
- Errors say what happened and what to do: «Нет соединения. Прогресс сохранён на устройстве и
  синхронизируется, когда интернет появится.» Never apologise, never vague.
- Empty states invite the next action: «Избранного пока нет. Нажми ☆ на карточке слова, чтобы
  сохранить его сюда.» (use the star icon, not the emoji, in the UI).
- No marketing filler, no exclamation marks in system messages.

## 9. Quality floor (checked before delivery)

Responsive 320–1440 with no horizontal scroll; visible focus ring (`2px solid var(--accent)`,
offset 2px) on every interactive element; all controls labelled; colour never the only signal;
text contrast ≥ 4.5:1 in both themes; reduced motion respected; safe areas respected; forms have
visible labels, inline errors, allow paste and password managers; no layout shift on press;
images have `alt`; dialogs trap and return focus; every route deep-linkable and Back works.
