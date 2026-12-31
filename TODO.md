# Backlog / TBA

Items mentioned during development but deferred. Not urgent — just so nothing gets forgotten.

Effort tags: `⚡ quick` (<30 min) · `🟢 easy` (<half day) · `🟡 medium` (1-2 days) · `🔴 large` (3+ days)

## Roadmap — Event Planning

Goal: "this event has these requirements — what do we pull, and do we have it?" Design and decisions:
[`docs/EVENT-PLANNING.md`](docs/EVENT-PLANNING.md).

**Milestone 1 — Requirements, reservations, pull sheet** (no AI)
- [x] `🟡 medium` **Schema + migration** — event gear window, category tree, warehouse visit order, `EventRequirement`, `Reservation`, category-or-asset CHECK constraint
- [x] `🟡 medium` **Window-aware availability** — overlap rule and category subtrees
- [x] `🟢 easy` **Requirements API** — endpoints nested under the event, with input validation
- [x] `🟡 medium` **Reservations API** — line and asset locked inside the transaction, so a line is never over-covered or over-booked
- [x] `🟡 medium` **Event page requirement lines** — status colours and a one-click substitute dropdown; replaces the asset assignment endpoints and the date-blind movement sums
- [x] `🟢 easy` **Auto-fill** — fill every line from available gear with one button
- [x] `🟡 medium` **Printable pull sheet** — grouped by storage visit order, then shelf
- [x] `🟢 easy` **Type-ahead item picker** — in-browser matching for model numbers and abbreviations

**Milestone 2 — Suggestions without AI**
- [x] `🟢 easy` **Kits: storage and API** — reusable requirement lists; tables, endpoints and line rules shared with events
- [x] `🟡 medium` **Kits page** — create, rename and delete a kit and edit its lines, with the event page's item picker
- [x] `🟢 easy` **Add a kit to an event** — copies every line of a kit into the event's requirements in one step
- [x] `🟡 medium` **Accessory rules** — e.g. per wedge: 1 Speakon, 1 power cable
- [x] `🟢 easy` **Copy requirements from a past event**

**Milestone 3 — Load-out / load-in**
- [x] `🔴 large` **Check-out and return against the pull sheet** — phone checklist, writes movements linked to reservations
- [x] `🔴 large` **Checklist works offline** — the signal is poor at load-out and load-in; keep ticks on the phone and send them once it is back
- [x] `🟡 medium` **Overdue-aware availability** — gear out and not returned blocks later events

**Milestone 4 — Vector matching**
- [ ] `🔴 large` **Embedding match of free text to categories and assets** — see Search & AI Phase 2

**Wishful thinking** (not planned)
- [ ] `🔴 large` **Draft requirements from the event description** — constrained to existing categories, grounded in kits, always a draft

## Bugs

Found while using or testing the app. Worst first; take them one at a time.

- [x] `⚡ quick` **A refused asset delete destroys the photo** — an asset with movements, requirements or reservations can't be deleted, but its photo file is already gone by then; delete the row first (audit 3.2)
- [x] `🟢 easy` **Reload or direct link lands on the dashboard** — `App.jsx` builds its routes after the config loads, and until then the catch-all redirects to `/admin`
- [x] `🟢 easy` **Dropdowns miss records** — form dropdowns load only the first 25 (audit 5.4), and the event page's location list only the first 100; load every page with `listAll()`
- [x] `🟢 easy` **Search and dashboard miss records** — global search, the dashboard totals and the upcoming events read only the first 25 rows of each list
- [x] `🟢 easy` **Movements can be recorded under someone else's name** — the API takes `performedById` from the request instead of the login; the form's dates are dropped too (audit 3.5)
- [x] `🟢 easy` **Typed times shift between saving and reopening** — forms send a local time without its zone, so the API reads it in the server's zone, and the form shows stored times in UTC; hits movements and the event's start, end, gear out and gear back
- [x] `⚡ quick` **Movements: clearing the event fails to save** — "Select..." sends an empty id, which the database rejects; read it with `optionalId()` (audit 3.7)
- [x] `⚡ quick` **Phone: the closed side menu still takes keyboard focus** — `.sidebar-mobile` only shrinks to zero width, so Tab passes through nine invisible links, Logout included; hide the closed menu from focus; not yet checked with VoiceOver
- [x] `⚡ quick` **Dashboard: Tab visits the cards before the rest of the page** — `StatCard.jsx` and `EventCard.jsx` set `tabIndex={1}`, so Tab goes from the search box to the browser's address bar and only then to the cards; use `0`
- [x] `⚡ quick` **Icon-only side menu: links have no name for screen readers** — when the menu is collapsed (the default at tablet width), `SidebarMenuButton.jsx` drops the text and the icon is hidden from screen readers, so all nine links are unnamed, Logout included
- [x] `⚡ quick` **Calendar: previous, next and close buttons have no name for screen readers** — icon-only buttons in `CalendarNavigation.jsx` and `EventDayPopover.jsx` without an `aria-label`; on phones Table, Month and Year too, because `ViewToggle.jsx` hides their text there
- [x] `🟢 easy` **Calendar year view: a screen reader can't tell which days have events** — `CalendarDayCell.jsx` shows them only as coloured dots, so the day is read as just its number
- [x] `🟢 easy` **Calendar: opening a day doesn't move focus into the popup** — keyboard users have to Tab through the rest of the calendar to reach the events
- [x] `⚡ quick` **Calendar: the selected view is shown only by colour** — Table, Month and Year in `ViewToggle.jsx` don't tell a screen reader which one is active
- [x] `⚡ quick` **Icon-only side menu: the name tooltip doesn't show for keyboard users** — `TooltipWrapper.jsx` shows it on mouse hover only, so tabbing to an icon doesn't say where it leads
- [x] `⚡ quick` **Phone: opening the side menu doesn't move focus into it** — the next Tab goes to the logo behind the menu; the links are only reachable with Shift+Tab
- [x] `⚡ quick` **Events: switching Month → Table logs an error** — "A table must have at least one Column with the isRowHeader prop"; React recovers, so nothing visible breaks; cause not traced yet
- [x] `🟢 easy` **`npm run scaffold` overwrites the curated `ui-configs.json`** — `generate-ui-configs.mjs` never reads the existing file, so a run drops the Events calendar, the date range picker, hidden id fields and default sorts, and re-adds three warehouse relations that don't exist; merge into the existing file, then remove the "edit by hand" rule from `AGENTS.md` (audit 5.2, 5.3)
- [x] `⚡ quick` **Phone: the side menu flashes while a page loads** — `SidebarProvider.jsx` starts as "large" and reads the screen width only after the first render, so the open sidebar shrinks away; seen in the test browser, not yet confirmed on a phone
- [x] `🟢 easy` **Calendar: empty days are Tab stops that do nothing** — every day in `CalendarDayCell.jsx` is a button, so in the year view a keyboard user tabs through hundreds of days without events; make only days with events focusable
- [x] `⚡ quick` **Phone: Tab leaves the open side menu** — after Logout, focus goes to the page hidden behind the menu; keep it inside until the menu closes
- [x] `⚡ quick` **Movements: rows are named by type for screen readers** — a table row takes its name from the first visible column, which here is the type ("Stored"), so many rows sound the same; put the asset first
- [x] `⚡ quick` **Icon-only side menu: the search box covers part of some tooltips** — e.g. "Assets" on the Warehouses list, with the mouse and the keyboard
- [x] `⚡ quick` **Dev only: every page load logs an `import.meta` error** — `index.html` loads `/env-config.js` as a plain script and Vite answers with `web/env-config.ts`; production generates the real file, so it isn't affected

## Deployment

- [x] `🟢 easy` **Deployment packaging** — fix clean-clone Docker inputs, exclude local credentials/backups, generate safe runtime config, and correct production migration/origin instructions
- [ ] `🟡 medium` **First-run setup wizard** — WordPress-style installer that creates the first user on an empty database; registration needs a login since audit 4.1, so today the first user is added by hand

## API

- [x] `⚡ quick` **Warehouse notes persistence** — save notes on create/edit, preserve omitted notes, allow clearing, and reject non-text values
- [ ] `🟡 medium` **Input validation on routes** — no validation on any API endpoint currently; should validate at system boundaries (user input, request bodies)
- [ ] `🟡 medium` **Disable a user** — an active flag instead of delete (movements and requirements keep their author); the auth middleware rejects tokens of disabled users, closing audit 4.6 "No token revocation"
- [x] `⚡ quick` **Login.jsx uses hardcoded `/auth/login`** — doesn't go through `config.js` / `api.js` like other endpoints *(fixed — `auth.js` uses `config.apiUrl`, Login.jsx delegates to `auth.js`)*

## Frontend

- [x] `🟢 easy` **Web lint cleanup** — remove effect-state and callback diagnostics while preserving form drafts, search, sorting, and calendar/event loading
- [x] `🟢 easy` **Form error notification → toast** — removed inline error `<div>` from `GenericFormPage.jsx`; all errors now use `toast.error()` only
- [x] `🟡 medium` **Form element consistency** — all CRUD form elements now share unified styling and validation behavior, including relation selects, number zero handling, and date-range widget validation flow
- [ ] `🟢 easy` **Bundle size** — currently ~620kB; consider code splitting / lazy loading routes (`React.lazy` + `Suspense`)
- [ ] `🟡 medium` **Upgrade react-router 7 → 8** — 7.18.7 is the last v7 release, so future fixes land only in v8. Aikido AIKIDO-2026-887720 (`createRequestHandler` URIError) doesn't affect us: client-only `BrowserRouter`, and no server-side React Router code runs. Check the v8 breaking changes against the ~15 files importing `react-router-dom`
- [x] `🟡 medium` **Event page gets too long** — details, the add form and every requirement line are stacked, so a real list means a lot of scrolling; e.g. collapse the event details once there are requirements, and make each line more compact
- [ ] `🟡 medium` **Create a location from the event form** — the Location dropdown only offers what is already in Event Locations, so a forgotten one means leaving the half-filled form; add it from the dropdown, also in the event page's Live Edit. The form's dropdown is shared (`ModelForm.jsx`), so categories and warehouses could get the same
- [ ] `🟢 easy` **Unit for asset quantities** — crate/box, each, piece and so on, shown next to the count; cables travel as a crate nobody counts, floor and truss pieces are counted exactly
- [ ] `🔴 large` **Settings page** — sidebar has a placeholder "Settings Group" comment (`AppSidebar.jsx`) but no implementation
- [ ] `🔴 large` **Mobile app** — `mobile/` workspace exists as an empty placeholder

## UX — Maybe

- [ ] `🔴 large` **Optimistic UI** — currently all mutations are pessimistic (wait for server → refetch). Would matter for: drag-to-reorder lists, inline status toggles, equipment assignment lists (drag/apply to event). Not needed until one of those features lands.

## Calendar

- [ ] `🟢 easy` **Time support in date range picker** — `enableTime` prop exists but is `false` by default; wire up if events need time-of-day
- [ ] `🔴 large` **Recurring events** — no recurrence model; would need schema + UI changes

## Tech health

Code quality work with no user-facing change. Below the event-planning roadmap in priority.

### Modern JS Adoption

- [x] `⚡ quick` **`Object.groupBy()` in GlobalSearch** — `GlobalSearch.jsx:139-146` manually groups with `.reduce()`; `Object.groupBy(results, item => item.model)` is cleaner (note: won't pre-populate empty keys)
- [x] `⚡ quick` **`.toSorted()` in 2 spots** — `UpcomingEvents.jsx:37` and `ModelTable.jsx:76-83` use `.sort()` on filtered arrays; `.toSorted()` signals immutability intent (not a bug, style improvement)
- [x] `⚡ quick` **Optional chaining cleanup** — `ColumnSettings.jsx:71`: `(config[f.name] && config[f.name].label) || f.name` → `config[f.name]?.label ?? f.name`
- [ ] `🟢 easy` **Centralize date locale** — `DateRangePicker.jsx:134` and `EventCard.jsx:15` hardcode `"en-US"`; other spots use `undefined` (browser default). Standardize when i18n becomes a priority.
- [x] `⚡ quick` **`for...of` → `.find()` in Stats.jsx:18** — imperative loop with early return can be functional: `resources.find(r => candidates.some(c => hay.some(h => h.includes(lower(c)))))` then return path or fallback
- [x] `⚡ quick` **Derive `hasErrors` in useFormValidation.js:67** — replace `let hasErrors` flag with `Object.keys(errors).length > 0`; eliminates the only avoidable `let` in the codebase

<details>
<summary>Modern JS Feature Audit (2026-02-12)</summary>

| Feature | Used? | Action Needed? |
|---|---|---|
| Top-level await | No | No — current pattern is fine |
| structuredClone() | No | No — no deep-clone needs |
| .toSorted() etc. | Yes | Done — UpcomingEvents, ModelTable |
| ?. and ?? | Yes (82 uses) | Done — ColumnSettings cleanup |
| Object.groupBy() | Yes | Done — GlobalSearch |
| i18n readiness | Partial | Centralize locale when i18n starts |
| using/await using | No | No — low applicability |

</details>

<details>
<summary>Composition / Immutability / FP Audit (2026-02-12)</summary>

| Pattern | Rating | Notes |
|---|---|---|
| Composition over Inheritance | 5/5 | Zero classes. Factory pattern, custom hooks, middleware composition, component composition throughout |
| Immutability | 5/5 | 98.7% const (9 let / 663 const). All React state updates immutable. `.toSorted()` replaces in-place `.sort()` |
| Functional Programming | 5/5 | 82 functional array method calls vs 3 imperative loops (all justified). Pure utility modules, extensive useMemo/useCallback |

</details>

### TypeScript Migration

Gradual migration with `allowJs: true` — convert everything except `ModelForm.jsx` (470 lines of deeply dynamic metadata-driven rendering; not worth the type gymnastics). TS still type-checks the boundary where typed components call ModelForm.

**Phase 1 — Foundation** `🟢 easy`
- [ ] Add `tsconfig.json` to `api/` and `web/` (with `allowJs: true`, `strict: true`)
- [ ] Install `@types/express`, `@types/jsonwebtoken`, `@types/bcrypt`, `@types/multer`, `@types/supertest`
- [ ] Rename `vite.config.js` → `.ts`

**Phase 2 — API layer** `🟡 medium` (~1,100 lines, mostly mechanical)
- [ ] Convert `api/src/lib/` — `prisma.js`, `pagination.js` (Prisma types flow for free)
- [ ] Convert `api/src/middleware/` — `auth.js`, `upload.js` (typed `Request` extensions)
- [ ] Convert route files one by one (start with simplest: `warehouses.js`)
- [ ] Convert `api/test/` files
- [ ] Bonus: add Zod request validation (addresses the "input validation" TODO above)

**Phase 3 — Web utilities & libs** `🟡 medium` (highest value-per-line)
- [ ] Convert `web/src/lib/api.js` — typed `resource<T>()` factory with model mapping
- [ ] Convert `web/src/lib/auth.js`, `fieldMapping.js`, `toast.js`
- [ ] Convert hooks: `useDebouncedValue`, `useFormValidation`, `useFieldValidation`

**Phase 4 — Web components & pages** `🔴 large` (bulk of files)
- [ ] Convert simple components (LoadingSpinner, Pagination, SearchInput, ColumnSettings, etc.)
- [ ] Convert pages: `GenericListPage`, `GenericFormPage`, `AdminHome`, `Login`
- [ ] Convert `ModelTable.jsx` → `.tsx`
- [ ] Convert calendar components (8 files)
- [ ] Convert sidebar components
- [ ] **Skip `ModelForm.jsx`** — leave as `.jsx` with `allowJs`

**Estimated effort:** ~8-10 days (solo, phases 1-4), with ~80% type coverage.

<details>
<summary>TypeScript Migration Assessment (2026-02-12)</summary>

| Layer | Files | Lines | Difficulty |
|---|---|---|---|
| API routes | 10 | ~870 | Low — repetitive CRUD |
| API lib/middleware | 4 | ~230 | Low |
| API tests | 6 | ~500 | Low |
| Web lib/hooks | 7 | ~740 | Medium — resource factory needs generics |
| Web components | 53 | ~4,770 | Low-Medium (except ModelForm) |
| Web pages | 5 | ~600 | Medium — generic type params |
| **ModelForm.jsx** | **1** | **~470** | **High — skip, leave as .jsx** |

**Why skip ModelForm:** It dynamically renders inputs from Prisma DMMF metadata at runtime — field types, widget overrides, relation dropdowns all determined by API response. Typing it properly requires discriminated unions for every widget/field combination and generics over the metadata schema. The type definitions would be longer than the component itself, with heavy use of `as` casts. Not worth it.

**Key wins from migration:**
- Prisma query autocomplete (catch typos in `include`/`where`/`select`)
- Typed API responses via `resource<Asset>('assets').list()`
- Component prop validation without PropTypes
- Refactoring safety — rename a schema field, compiler flags every reference

</details>

## Search & AI — Phased Roadmap

Current search is `ILIKE '%term%'` — no stemming, no ranking, no fuzzy matching. This roadmap upgrades search incrementally, each step independent of the next.

**Phase 0 — PostgreSQL Full-Text Search** `🟡 medium` (highest value, zero new dependencies)
- [ ] Add `tsvector` columns / GIN indexes on searchable fields (`name`, `description`, `notes`)
- [ ] Replace `ILIKE` queries with `ts_query` in search endpoints
- [ ] Gives: stemming ("amplifiers" → "amplifier"), ranking by relevance, multi-field search
- [ ] No new services, no extensions, built into PostgreSQL.

**Phase 1 — "Did you mean?" at data entry** `🟢 easy` (prevents inconsistencies at the source)
- [ ] Fuzzy match against existing asset names on create/edit (Levenshtein or Fuse.js)
- [ ] Show suggestions: "You have 3 similar items: *1000W Amplifier*, *1200W Amp*, *PA Amplifier*"
- [ ] Triggers on name field blur or debounced input — one lightweight API query
- [ ] One new endpoint + one UI component.

**Phase 2 — Local embeddings + pgvector** `🔴 large` (when FTS isn't enough / multilingual needs arise)
- [ ] Install `pgvector` PostgreSQL extension (`CREATE EXTENSION vector`)
- [ ] Add vector column to assets (and optionally events, warehouses)
- [ ] Embed text fields on create/update using `all-MiniLM-L6-v2` (~90MB, runs in Node.js via `@xenova/transformers`, ~50ms/embedding on Ryzen 7 7840HS, no GPU needed)
- [ ] Search = embed query → cosine similarity → ranked results
- [ ] Handles: "pojačalo" finds "amplifier", typos, abbreviations

**Phase 3 — LLM natural language queries** `🔴 large` (ambitious, only if inventory/team grows)
- [ ] Ollama on homelab with small model (Phi-3 or Mistral 7B, ~6GB RAM resident)
- [ ] Natural language → structured Prisma query: "1000w amp used in event ending in 2 days" → joins + filters
- [ ] Requires: prompt engineering, structured output parsing, query validation/sandboxing
- [ ] Risk: highest complexity, hardest to maintain. Only pursue if phases 0-2 feel insufficient.

<details>
<summary>Search & AI Assessment (2026-02-12)</summary>

| Phase | Effort | New Dependencies | RAM Impact | Value |
|---|---|---|---|---|
| 0: PostgreSQL FTS | 1-2 days | None | None | High — immediate search quality upgrade |
| 1: "Did you mean?" | 1 day | Fuse.js (~5KB) or none | None | High — prevents data inconsistencies |
| 2: pgvector + embeddings | 3-4 days | pgvector, @xenova/transformers | ~90MB model in memory | Medium — multilingual/fuzzy matching |
| 3: LLM query planner | 5-10 days | Ollama + 7B model | ~6GB reserved | Cool but niche for small team |

**Hardware:** Ryzen 7 7840HS, 32GB RAM, 1TB SSD, iGPU 512MB. Phases 0-2 run comfortably. Phase 3 feasible but reserves ~20% of RAM for Ollama. AMD iGPU (Radeon 780M) has limited ROCm inference support — CPU inference is the practical path.

**Recommendation:** Phases 0 and 1 deliver 80% of the value for 20% of the effort. Start there. Phases 2-3 are "when the inventory grows to thousands of items and multilingual becomes a real need."

</details>

## Infrastructure

- [x] `🟢 easy` **`.env.test` for test database** — isolated test env guardrails added (`.env.test.example`, env safety check in test scripts)
- [x] `🟢 easy` **API test suite hardening** — centralized test bootstrap enabled and permissive CRUD assertions tightened
- [x] `⚡ quick` **`setup-db` writes `.env.test` safely** — auto-updates `.env.test` for local Postgres/SQLite flows; skips manual/remote Postgres
