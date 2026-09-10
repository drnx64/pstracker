# AGENTS.md

## What this is

Vanilla HTML/CSS/JS PWA task tracker ("PS Tracker"). No build step, no dependencies, no bundler. Everything runs in the browser from static files. Uses Fredoka font from Google Fonts.

## Running

Service workers require HTTP, not `file://`. Serve with any static server:

```bash
python3 -m http.server 8000
# or
npx serve .
```

## Architecture

Single-page app, five JS files loaded in order via `<script>` tags (no modules):

1. `js/icons.js` — SVG icon registry. `Icons.get(name, { size, color })` returns SVG string. `Icons.hydrate()` replaces `<span data-icon="...">` elements.
2. `js/storage.js` — localStorage CRUD layer. All other code goes through `Storage.*` never raw localStorage.
3. `js/parser.js` — quick-add shorthand, bulk-paste, and CSV parsing.
4. `js/render.js` — pure DOM rendering from state, no event logic. Uses `Icons.get()` for all icons.
5. `js/app.js` — state, event wiring, view switching, modals, settings. The only file that calls `Storage`.

Data lives in `localStorage` under `pstracker.subjects`, `pstracker.tasks`, `pstracker.meta`.

## Navigation

4-tab bottom nav: Dashboard, Calendar, Search, Settings. Backup/import are inside Settings.

## Theming

Six accent themes (pink, blue, green, purple, orange, teal) via `[data-accent="..."]` on `<html>`.
Dark mode via `[data-theme="dark"]` on `<html>` (auto-detects `prefers-color-scheme`).
Font size via `[data-font="small|medium|large"]` on `<html>`.
All colors are CSS variables — see the accent blocks in `css/styles.css`.

## Icons

All icons are SVG paths in `js/icons.js`. Never use HTML entities or inline SVGs directly — always use `Icons.get('name')`. If adding a new icon, add its path to the `paths` object in `icons.js`.

## Service worker gotcha

Bump `CACHE_NAME` in `sw.js` whenever you change any file in `APP_SHELL`. Otherwise returning users keep the old cached version. Also add new files to the `APP_SHELL` array.

## Settings

Settings are stored in `Storage.getMeta().settings`. On load, `applySettings()` sets `data-accent`, `data-theme`, `data-font` on `<html>`. To add a new setting:
1. Add default to `DEFAULT_SETTINGS` in `app.js`
2. Add UI in `#view-settings` in `index.html`
3. Wire the change listener in `initSettingsUI()` in `app.js`

## No tests, lint, or typecheck

There are none. Verify changes by opening the app in a browser and exercising the affected flow manually.
