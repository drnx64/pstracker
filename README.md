# PS Tracker

A vanilla HTML/CSS/JS task tracker for problem sets and deadlines, organized
per subject. Installable as an app, works fully offline. No build step, no
dependencies, no external fonts/CDNs — everything needed is in this folder.

## Running it

Service workers (needed for offline + install) require `http://` or
`https://`, not `file://`. Serve the folder with any static server:

```bash
# Python (already on most systems)
python3 -m http.server 8000

# or Node
npx serve .
```

Then open `http://localhost:8000` in your browser.

## Installing as an app

- **Chrome/Edge (desktop or Android):** open the site, look for the install
  icon in the address bar (or the "Install app" option in the browser menu).
- **iOS Safari:** Share button → "Add to Home Screen".

Once installed, it opens standalone (no browser chrome) and works with
no internet connection at all.

## Feature tour

- **Subjects have full CRUD**: add from the dashboard, tap a subject to open
  it, tap the pencil icon there to rename/recolor, archive, or delete it.
  Archiving keeps its history but hides its tasks from the active dashboard;
  deleting has an undo toast.
- **Quick-add** stays simple shorthand (see below) for speed. For anything
  more — a specific subject picker, an estimate, a repeat schedule — tap the
  small "≡" button next to quick-add for the full task form. That same form
  opens when you tap the pencil on any existing task, and it's also where
  **Duplicate** and **Delete** live for a task.
- **Recurring tasks**: set "Repeats" in the task form (daily/weekly/monthly,
  optionally with an end date). Marking a repeating task done automatically
  schedules the next one — nothing to retype.
- **Time estimates**: optional hours field per task. When any pending tasks
  due within 7 days have an estimate, the dashboard shows a rough
  "~Xh this week" workload total.
- **Focus mode**: a link above the lists collapses the dashboard down to
  just the next 3 pending tasks, for when the full list feels like too much.
- **Calendar tab**: month grid with a dot per subject on days that have
  something due; tap a day to see that day's tasks below the grid.
- **Search** (magnifying glass, top right): live filter across every task's
  title, notes, and subject name.
- **Home screen shortcut**: once installed, long-press the app icon for a
  "Quick add" shortcut that opens straight into the quick-add field.

## Quick-add shorthand

```
<Subject> <Title> @ <date> [!priority] [#notes]

Calc2 Problem Set 5 @ Oct 12
Physics Lab Report 3 @ tomorrow !high
CE101 Reading quiz @ 10/15 !low #covers ch.4-5
```

Dates understood: `today`, `tomorrow`, weekday names (`mon`, `tue`...),
`Oct 12`, `10/12`, `10/12/2026`, `2026-10-12`.

## Migrating existing data (the main point of this app)

- **Paste multiple** button on the dashboard: paste many lines in the
  quick-add shorthand at once (e.g. copied straight out of an old Excel
  tracker after a find-and-replace pass).
- **CSV import** (inside the same modal): needs at minimum `subject,title,deadline`
  columns; `priority` and `notes` columns are optional. Export your existing
  Excel sheet as CSV with those headers and import it in one shot.

## Backing up your data

Tap **Backup** in the bottom nav to download a JSON file of everything.
Since this app stores data only in the browser (`localStorage`), a backup
is the only way to move data to a new device or recover it if browser data
gets cleared. There's no reminder system yet for this — see notes below.

## Project structure

```
index.html         -- single page app shell (dashboard + subject detail views)
manifest.json       -- PWA metadata (name, icons, theme color)
sw.js               -- service worker, cache-first offline strategy
css/styles.css      -- all styling; theme is CSS variables in :root
js/storage.js       -- localStorage wrapper (swap backend here later)
js/parser.js        -- quick-add / bulk-paste / CSV parsing logic
js/render.js         -- pure DOM rendering from state, no event logic
js/app.js           -- state, event wiring, view switching, modals
icons/              -- generated PWA icons (192, 512, maskable 512)
```

## Known simplifications / good next steps

- **No backup reminder yet.** Worth adding: check `Storage.getMeta().lastBackup`
  on load and nudge if it's been >7 days since the last export.
- **Bulk import auto-creates unknown subjects** without asking (quick-add
  still asks per line). This is deliberate — confirming every line during a
  big paste would defeat the point — but it means a typo'd subject name in
  a bulk paste creates a new subject silently. Consider a post-import
  summary screen ("created 2 new subjects: X, Y") as a safety net.
  Also consider a case-insensitive fuzzy match on subject names.
- **No notifications.** Local due-today notifications via the Notification
  API would help; needs a permission prompt and a check on each app open
  (true push notifications need a backend/service worker push subscription,
  which is out of scope for something fully offline).
- **Dark mode** is not built but is a small change: theme lives entirely in
  CSS variables in `:root` in `css/styles.css`, so a `[data-theme="dark"]`
  override block plus a toggle in `app.js` is enough.
- **Storage backend**: currently `localStorage`. See the comment at the top
  of `js/storage.js` for how to move to IndexedDB later without touching
  the rest of the app.
- **Streaks / weekly summary**: mentioned as an idea, not built. Would live
  in `app.js`, reading `Storage.getMeta()` for the last-computed streak.
- **Recurrence generates one occurrence at a time**, only when you complete
  the current one — there's no "preview the next 5 occurrences" view. Fine
  for a single student's problem-set cadence; would need a real rule engine
  (RRULE-style) if usage got more complex than daily/weekly/monthly.
- **Deleting a subject doesn't delete its tasks** — they're kept with
  `subjectId: null` and surface in the "No subject" tag instead. This is
  intentional (no silent data loss), but worth a "No subject" bucket / bulk
  reassign view if that pile grows.
- **Archived subjects still count in the overall progress ring** (lifetime
  history) but are excluded from due-today/upcoming/overdue/focus/workload —
  if you'd rather they count nowhere, filter them out in
  `renderDashboard()`'s `total`/`done` calc in `render.js`.
- Cache version: bump `CACHE_NAME` in `sw.js` any time you change a cached
  file, or returning users will keep seeing the old cached version — already
  bumped to `v2` for this round of changes.
