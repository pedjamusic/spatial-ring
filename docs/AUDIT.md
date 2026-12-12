# Audit before milestone 1

Date: 2026-12-06. A focused, read-only audit of the parts of Spatial Ring that milestone 1 (event planning,
[`EVENT-PLANNING.md`](EVENT-PLANNING.md)) builds on. Nothing was fixed. The user decides which findings
become `TODO.md` items.

**Scope.** Five areas: test setup, schema and migrations, API write paths, auth and security, and the
metadata layer. **Out of scope:** `POST /api/events/:id/assignments` and the movement-based availability
sums (milestone 1 replaces both), styling, `mobile/`, and the dependency tree.

**Method.** One read-only Opus reviewer per area. I checked every finding myself before it went in here.
Each finding carries one of three labels:

- **ran**: reproduced at runtime.
- **read**: confirmed by reading the code at the cited lines.
- **guess**: plausible, not confirmed.

Findings I could not back up were dropped.

**What was run.** All of it was local:

- **API tests** (`npm run test`): 9 files, 78 tests, all pass. **Web tests**: 3 files, 14 tests, all pass.
  Prisma 7 refuses `db push --force-reset` from an AI agent, so the user gave explicit consent to reset
  `app_test`.
- **Migration replay**: all 7 migrations were applied to a throwaway database, `audit_replay`, with
  `prisma migrate deploy`. It was diffed against `schema.prisma` with `prisma migrate diff`, then dropped.
- **Dev database check**: read-only. A diff of `app` against `schema.prisma`, plus a `SELECT` on
  `_prisma_migrations` and one count on `Movement`.
- **Runtime probes**: a scratch script (outside the repo) drove the real Express `app` through supertest
  against `app_test`. Probes P1–P12 are cited below.
- **Scaffold**: both generators were run on a copy in a scratch directory and the output diffed against the
  committed JSON.
- **CHECK-constraint test**: run on temp tables inside a rolled-back transaction.

**Not run.** Upload probes, because multer writes into `api/uploads/` inside the repo. The running web UI
wasn't opened, so every UI consequence below is **read**, not seen.

Effort tags follow `TODO.md`: `⚡ quick` (<30 min) · `🟢 easy` (<half day) · `🟡 medium` (1-2 days) ·
`🔴 large` (3+ days).

---

## 1. Test setup

The tests do run and can fail. I found no missing `await`, no catch-and-pass, and no conditional `expect`.
But several assert so little that real bugs pass: 78/78 tests are green while findings 3.1, 3.3, 3.5 and 3.6
reproduce.

### 1.1 `high`: running vitest outside the npm script force-resets the dev database
- **Where:** `api/test/global-setup.js:6`, `api/prisma.config.mjs:1`, `api/src/lib/prisma.js:2`
- **Defect:** `global-setup.js` runs `npx prisma db push --force-reset` against whatever `DATABASE_URL`
  resolves to, with no guard of its own. The only guard is the `npm run test` script (`check-test-env` +
  `--env-file=.env.test`). Without it, `import 'dotenv/config'` loads `api/.env`.
- **Failure:** `cd api && npx vitest`, or an IDE Vitest extension, resolves `DATABASE_URL` to the dev
  database `app` and wipes it.
- **Verified:** ran. With `DATABASE_URL` unset, `dotenv/config` from `api/` resolves to `/app`. The reset
  itself was not executed. Prisma 7's agent guard would block an agent here, but not a human or an IDE
  extension.
- **Effort:** ⚡ quick

### 1.2 `high`: test databases are built with `db push`, so migrations are never exercised (known)
- **Where:** `api/test/global-setup.js:6`, `api/test/setup.js:10`, `api/package.json` script `test:setup`
- **Defect:** the test schema comes from `schema.prisma`, not from `prisma/migrations`.
- **Failure:** anything that exists only in migration SQL is missing from the test DB, so tests can't catch
  it. Milestone 1's planned `CHECK` constraints are exactly that kind of thing. A migration that drifts
  from the schema also goes unnoticed.
- **Verified:** read. Also ran: the test run executed `db push`.
- **Effort:** 🟢 easy (already planned in step 1)

### 1.3 `medium`: `check-test-env` validates the file, not the environment vitest actually gets
- **Where:** `api/scripts/check-test-env.mjs:35-51`, `:29`
- **Defect:** it parses `.env.test` from disk. Node's `--env-file` does not override variables that are
  already set, so a `DATABASE_URL` exported in the shell wins over the file the check approved. Line 29
  also has `|| marker.includes('test')`, which defeats the stricter regex before it: `latest` or `contest`
  pass.
- **Failure:** a shell with the dev `DATABASE_URL` exported prints `[TEST ENV OK]`, and global-setup then
  resets the dev DB.
- **Verified:** read. The precedence rule is Node's documented `--env-file` behaviour; I did not execute
  it.
- **Effort:** ⚡ quick

### 1.4 `medium`: the CRUD tests assert status codes only, so persistence bugs pass
- **Where:** `api/test/models.test.js:68-74`; `api/test/simple-models.test.js:98,121` (categories send
  only `{ name }`)
- **Defect:** the "full CRUD" test PUTs one field and checks `200`, but never reads the row back. The
  category tests never send `notes`.
- **Failure:** the suite passes 78/78 while category notes are never saved (3.1) and an event PUT wipes
  its dates (3.3).
- **Verified:** ran. Suite green, and the bugs reproduced in P3 and P4.
- **Effort:** 🟢 easy

### 1.5 `medium`: search tests can't detect an ignored filter
- **Where:** `api/test/simple-models.test.js:53,114,168,174`
- **Defect:** these tests assert `data.length >= 1`. Only the warehouses search has a negative ("gibberish")
  case (`:57-58`).
- **Failure:** if the `where` filter were dropped, every row would come back, the test's own row would be
  among them, and the tests would still pass.
- **Verified:** read
- **Effort:** ⚡ quick

### 1.6 `medium`: test files run in parallel against one database, and one cleanup can delete everything
- **Where:** `api/vitest.config.mjs` (no `fileParallelism` or `pool` override);
  `api/test/events-assignments.test.js:53`
- **Defect:** `afterAll` runs `movement.deleteMany({ where: { eventId } })`. If `beforeAll` failed before
  `eventId` was set, the filter is `undefined`, Prisma drops it, and every movement is deleted, including
  other files' rows mid-run.
- **Failure:** one setup failure cascades into unrelated, flaky failures in other files. Milestone 1's
  availability tests count across all assets, so other files' rows will leak into their results unless
  they are scoped or files are run in sequence.
- **Verified:** read
- **Effort:** ⚡ quick

### 1.7 `low`: `setup.js` is dead code; its swallowed errors are real but never run (known, corrected)
- **Where:** `api/test/setup.js:16-17` ("Database already exists, continuing..." on any error), `:29-31`,
  `:64-73`
- **Defect:** both catches swallow every failure. But the file is never loaded: it isn't in `setupFiles`,
  and no test imports it.
- **Failure:** none today. If someone wires it in, it would force-reset once per file while other files run
  in parallel, and its `afterAll` would delete every event, warehouse and asset, silently.
- **Verified:** read (`rg` finds no `setupFiles` or import)
- **Effort:** ⚡ quick (delete it)

### 1.8 `low`: other test fragility
- `api/test/_helpers.js:22-30`: `clearData()` deletes assets before movements, so it fails with a
  Restrict FK error once any movement exists. Currently unused. **read**
- `api/test/events-scope.test.js:25-26`: the "active" fixture ends 2030-01-02, after which both scope tests
  fail. **read**
- `api/test/prisma-config.test.js` tests the third-party `deepmerge-ts`, not app code. **read**

All three are ⚡ quick.

---

## 2. Schema and migration history

The history is sound:

- **Replay:** all 7 migrations apply to an empty DB, and the diff to `schema.prisma` is empty.
- **Dev DB:** `app` has all 7 applied, and its diff to the schema is also empty. So `migrate dev` in step 1
  should generate only the planned changes.
- **Two `mvp_init` migrations** (known): cosmetic. Folder names are unique, and both applied in order.

**Verified:** ran.

### 2.1 `medium`: deleting an event silently orphans its movements
- **Where:** `api/src/routes/events.js:356-366`; migration `20250906151934_init` (`Movement_eventId_fkey …
  ON DELETE SET NULL`)
- **Defect:** an event delete succeeds and sets `eventId` to null on its movements, including `InUse`
  ones.
- **Failure:** the gear-out history loses its event, and nothing remains to explain or reverse the `InUse`
  movement.
- **Verified:** ran (P11d: `204`, then `movement.eventId = null`, `type = InUse`)
- **Effort:** 🟢 easy (decide Restrict or Cascade, and return 409)

### 2.2 `medium`: `Movement.locationId` has no foreign key
- **Where:** `api/prisma/schema.prisma:133`; `api/src/routes/movements.js:48-50`
- **Defect:** the column outlived the dropped `Location` table and was never pointed at `Warehouse`. Any
  string is accepted.
- **Failure:** `POST /api/movements {locationId: "junk-not-a-warehouse"}` returns `201` and stores it.
- **Verified:** ran (P11). Dev DB: 0 of 5 movements have a non-null `locationId`, so adding an FK later is
  safe there. Production is unverified.
- **Effort:** ⚡ quick (only once a feature needs it, in milestone 3)

### 2.3 `low`: every other optional relation is `ON DELETE SET NULL`, and deletes don't warn
- **Where:** migrations `rename_location_to_warehouse` (Asset → Warehouse, Asset → AssetCategory) and
  `add_event_locations` (Event → EventLocation)
- **Defect and failure:**
  - Deleting a warehouse or category silently detaches its assets. Those assets would land under "no
    location" on the planned pull sheet.
  - The planned `AssetCategory.parentId` will get the same default: deleting a parent silently turns its
    children into roots.
- **Verified:** read (SQL)
- **Effort:** 🟢 easy (choose per relation)

### 2.4 `low`: index notes
These matter little at this data size.

- `Asset_categoryId_idx` was dropped in `mvp_init` #1 and never recreated. Category `_count` and the planned
  subtree walks use that column.
- `Movement_locationId_performedAt_idx` serves no query, and it suggests a relation that doesn't exist.

**Verified:** read. **Effort:** ⚡ quick.

---

## 3. Write paths in API routes

Every route uses an allowlist destructure (`const {a, b} = req.body` → `data: {a, b}`). That is sound
against mass assignment, except for 3.5. Beyond that, there is no validation, no normalisation, and no
consistent update semantics.

### 3.1 `high`: category notes are never saved (known)
- **Where:** `api/src/routes/assetCategories.js:56,58` (POST), `:69,72` (PUT)
- **Defect:** the route reads and writes `description`, which isn't a schema field. `notes` is ignored.
- **Failure:**
  - `POST {name, notes: "hello notes"}` returns `201` with `notes: null`. PUT does the same.
  - A client that sends `description` gets `400`.
  - The generic form shows a Notes field that does nothing.
- **Verified:** ran (P3, P3b, P3c)
- **Effort:** ⚡ quick

### 3.2 `high`: deleting an asset removes its photo file before the database delete, which can fail
- **Where:** `api/src/routes/assets.js:221-226` (also the replace path at `:126-133`)
- **Defect:** `deletePhotoFile` runs first. Then `asset.delete` hits `Movement_assetId_fkey` (RESTRICT).
- **Failure:** deleting any asset that ever had a movement returns `400`. The asset survives, with a
  `photoUrl` pointing at a deleted file. Step 1's `Reservation → Asset` (Restrict by default) adds a second
  way to hit this.
- **Verified:** ran for the FK failure (P11c: `400`, `Movement_assetId_fkey`). Read for the unlink order
  (no upload probe, see Method).
- **Effort:** ⚡ quick

### 3.3 `medium`: an event PUT that omits a date clears it
- **Where:** `api/src/routes/events.js:348` (`startsAt ? new Date(startsAt) : null`); same at `:334`
- **Defect:** an omitted date becomes `null`. Every other omitted field is preserved, because Prisma skips
  `undefined`.
- **Failure:** `PUT {name}` wipes both `startsAt` and `endsAt`. No current caller sends a partial PUT, but
  this is the pattern `gearOutAt`/`gearBackAt` would copy. `EventViewPage.jsx:185-191` sends a fixed field
  list, so its "Save details" would clear the gear dates.
- **Verified:** ran (P4: dates before `2027-01-01/03`, after `null/null`)
- **Effort:** ⚡ quick

### 3.4 `medium`: no input validation anywhere (known, `TODO.md`)
- **Where:** all routes in `api/src/routes/`
- **Defect:** there are no type, required or range checks. Bad input reaches Prisma, and the result is
  whatever Prisma does with it.
- **Failure:** `POST /api/warehouses {name: ""}` returns `201` (P10c). An event with `endsAt` before
  `startsAt` returns `201` (P4b). Only the client checks that (`EventViewPage.jsx:174-180`).
- **Verified:** ran
- **Effort:** 🟡 medium

### 3.5 `medium`: movements drop form fields and trust `performedById` from the body
- **Where:** `api/src/routes/movements.js:48-50` (POST), `:61-64` (PUT)
- **Defect:**
  - `performedAt` and `expectedReturnAt` are shown in the form but never read by the route.
  - `performedById` is taken from the request body, not from `req.user`.
  - A PUT without `quantity` sends `parseInt(undefined)` = `NaN`.
- **Failure:**
  - P11: a POST "as" another user with `performedAt: 2020-01-01` and `expectedReturnAt: 2030-01-01`
    returns `201`. The stored row has the other user, `performedAt` = now, and `expectedReturnAt` = null.
  - P11b: a PUT with only `notes` returns `400`.
- **Verified:** ran
- **Effort:** 🟢 easy

### 3.6 `medium`: asset `quantity` is coerced wrongly
- **Where:** `api/src/routes/assets.js:180,201` (`parseInt(quantity) || 1`)
- **Failure:** `0` is stored as `1`, `-5` is stored as `-5`, and a PUT that omits `quantity` resets it to
  `1`.
- **Verified:** ran (P5)
- **Effort:** ⚡ quick

### 3.7 `medium`: empty strings are stored as `""`, and empty foreign keys fail
- **Where:** `api/src/routes/assets.js:179-181,200-202`; `events.js:334,348`; `web/src/components/ModelForm.jsx`
  (the "Select..." option, `value=""`)
- **Failure:**
  - Choosing "Select..." to unassign a category, warehouse or location sends `""`, which gets `400` (P6,
    `Asset_categoryId_fkey`). You can't unassign through the generic form.
  - Two assets with a cleared `assetTag` give `201`, then `400` (P7, `Asset_assetTag_key`, which is
    `@unique`).
- **Verified:** ran (API). The form sending `""` is read.
- **Effort:** 🟢 easy

### 3.8 `medium`: every write error becomes a bare `400`, and most aren't logged
- **Where:** the catch blocks of every write route. Ones with no `console.error`: all of
  `assetCategories.js` and `warehouses.js`, `events.js:337-339,351-353,363-365`, and the movement writes.
- **Failure:**
  - Unknown id on PUT or DELETE returns `400`, not `404` (P10).
  - A duplicate name returns `400 "Failed to create warehouse"` with no reason given (P10b).
  - DB down also returns `400`.
  - Silent bugs like 3.1 leave no trace in the logs.
- **Verified:** ran (statuses); read (logging)
- **Effort:** 🟢 easy

### 3.9 `low`: the global error handler ignores `err.status`
- **Where:** `api/src/app.js:72-75`
- **Failure:** malformed JSON returns `500`, not `400` (P8). A disallowed CORS origin returns `500` (P8b).
  By reading, multer type and size rejections (`upload.js:43,51`) also return `500`. Nothing leaks: the body
  is always `"Internal server error"`.
- **Verified:** ran (P8, P8b); read (multer)
- **Effort:** ⚡ quick

### 3.10 `low`: list query params can crash list routes
- **Where:** `api/src/lib/pagination.js:19,21`
- **Failure:** `?search=a&search=b` makes `search` an array, `.trim` throws, and the route returns `500`.
  `?page=99999999999999999999` also returns `500`.
- **Verified:** ran (P9, P9b)
- **Effort:** ⚡ quick

---

## 4. Auth and security

The mounting is correct. Only `/auth/*` and `/api/meta/*` are public, and `authenticateToken` runs before
`apiRouter` (`app.js:61-66`). The JWT secret has no fallback (the server throws at startup if it's
missing), and `passwordHash` is never returned. **read**

### 4.1 `critical`: anyone can register and get full read/write access
- **Where:** `api/src/routes/auth.js:26-55`; password minimum 4 characters (`:20`)
- **Defect:** `POST /auth/register` is public and every account has full access (there are no roles). The
  web app has no register page, so the endpoint serves no UI.
- **Failure:** P1: a register call with no token returns `201`, login returns a token, and that token has
  full CRUD on every `/api/*` route.
- **Verified:** ran
- **Effort:** ⚡ quick (disable it or gate it)

### 4.2 `high`: a Postgres data directory is committed to a public GitHub repo
- **Where:** `api/pgdata-backup/`: 1309 tracked files, added in `bca77e2` (2025-09-12). `gh` reports the
  repo as `PUBLIC`.
- **Defect:** `global/1260` (`pg_authid`) contains a `SCRAM-SHA-256` role-password hash. I counted the
  match; I didn't read the hash.
- **Failure:** if that Postgres password is still used anywhere, it can be brute-forced offline. Deleting
  the files won't remove them from git history, and `AGENTS.md` forbids rewriting `main`. Rotating the
  password is the real fix.
- **Verified:** ran (`git ls-files`, `gh repo view`, a match count)
- **Effort:** 🟢 easy (rotate the password, untrack the folder, add it to `.gitignore`)

### 4.3 `high`: stored XSS through photo upload
- **Where:** `api/src/middleware/upload.js:23` (keeps the client's extension), `:40-43` (checks only the
  client-declared mimetype); `api/src/app.js:39-49` (static serving); `docker/nginx.conf:33` (`/uploads/`
  on the same origin); `web/src/lib/auth.js:19` (JWT in `localStorage`)
- **Defect:** a file named `x.html` or `x.js`, sent with `Content-Type: image/png`, is saved with that
  extension and served as HTML or JS from the app's origin. Helmet's default CSP `script-src 'self'` lets a
  same-origin uploaded script run.
- **Failure:** an uploaded HTML page loads an uploaded script, and the script reads `localStorage.token`
  when a crew member opens the link. Together with 4.1, anyone can do this.
- **Verified:** read (no upload probe, see Method)
- **Effort:** 🟢 easy (derive the extension from a sniffed type, allow images only)

### 4.4 `medium`: `dump.sql` is not gitignored and contains password hashes
- **Where:** repo root `dump.sql` (untracked). `.dockerignore` excludes `/*.sql`; `.gitignore` doesn't.
- **Failure:** one `git add .` publishes 2 bcrypt user hashes to the public repo.
- **Verified:** ran (`git check-ignore`; a match count only). I left the file alone, as instructed.
- **Effort:** ⚡ quick

### 4.5 `medium`: the login rate limit is one global bucket behind the proxy
- **Where:** `api/src/app.js:52-61`. There is no `app.set('trust proxy', …)` anywhere in `api/src`.
- **Defect:** behind nginx, every request's `req.ip` is the proxy's address.
- **Failure:** 10 requests to `/auth/*` (login, register or logout) from anyone lock out the whole crew for
  15 minutes. It also gives no real per-attacker protection.
- **Verified:** read. The production proxy chain is taken from `docker/nginx.conf` and `docs/DEPLOY.md`.
- **Effort:** ⚡ quick

### 4.6 `low`: smaller security items
- **Public meta endpoint.** `api/src/routes/meta.js` returns the full field list for `User` with no token,
  including the name `passwordHash`. An unknown model returns `availableModels`. Errors echo
  `error.message` (`:64,89`). Structure only, no row data. **ran** (P2, P2d)
- **No token revocation.** `api/src/middleware/auth.js:17-29` never checks that the user still exists, and
  logout is a no-op. A deleted user's token works for up to 60 minutes (`routes/auth.js:82`). **read**
- **Token parsing ignores the scheme.** `api/src/middleware/auth.js:11` accepts `Authorization: Foo <jwt>`.
  **read**
- **CORS dev origins in production.** `api/config/corsOrigins.js:13-16` always allows `localhost:5173` and
  `localhost:4173`. `credentials: true` is unnecessary with bearer tokens. **read**
- **API runs as root.** `docker/supervisord.conf:3` has `user=root`, and no Dockerfile has a `USER`. **read**
- **Latent path traversal on photo delete.** `api/src/middleware/upload.js:58` doesn't check that the path
  stays inside the uploads folder. Not reachable today, because `photoUrl` is only set from multer's
  generated name. It would become reachable if a route ever accepted `photoUrl` from the client. **read**

All are ⚡ quick, except running as non-root (🟢 easy).

---

## 5. Metadata layer

### 5.1 `high`: since the Prisma 7 upgrade, `/api/meta` returns almost no field flags
- **Where:** `api/src/routes/meta.js:6-38` (reads `Prisma.dmmf`); regression from `cb628b5`
  (Prisma 7 migration)
- **Defect:** Prisma 7's runtime DMMF carries only `name`, `kind`, `type` and `relationName`. So
  `isRequired`, `isList`, `isId`, `isUpdatedAt` and `hasDefaultValue` are always `false`, and every
  `enumValues` is `[]`.
- **Failure (UI effects, read):**
  - **Reverse relations render as single dropdowns.** `fieldMapping.js:44` hides `isList` relations, and
    `isList` is never true now. The Warehouse form gets an "Assets" select, and the Asset form gets a
    "Movements" select with no endpoint mapping (5.4).
  - **Enums render as text inputs.** `Asset.status` and `Movement.type` fail `ModelForm.jsx:327`'s
    `enumValues.length` check and fall through to `<input type="select">`, which browsers treat as text.
  - **No required markers and no client-side required check.**
  - **`id` is hidden only by `ui-configs.json`.**
- **Verified:** ran for the API side (P2b, P2c: every flag false, `enumValues: []`). Read for the UI side
  (not opened in a browser).
- **Effort:** 🟡 medium. `generate-resources.mjs` already loads `@prisma/internals`, which can produce the
  full DMMF from the schema file.

### 5.2 `high`: `npm run scaffold` overwrites the curated `ui-configs.json`, breaking the UI
- **Where:** `api/scripts/generate-ui-configs.mjs:40-41,82`. It never reads the existing file. It writes
  the whole thing.
- **Defect:** `AGENTS.md` says scaffold "preserves curated entries". That's true only for `icon` in
  `resources.json`.
- **Failure:** in a scratch copy, scaffold reproduced `resources.json` byte-for-byte, but `ui-configs.json`
  loses:
  - **Every model:** `_tableConfig` (default sort) and the reverse-relation entries.
  - **Asset:** the `hidden` flags on `categoryId` and `restingLocationId`; `hideInTable` on `updatedAt`,
    `dimensions`, `serial`, `assetTag` and `shelf`; `photoUrl`; `restingLocation`.
  - **Event:** `_viewConfig` (the calendar view), `locationId`, and the `startsAt`/`endsAt`
    date-range-picker config.
  - **Movement:** `assetId`, `eventId`, `performedById`, `locationId`, `event` and `performedBy`.

  Effects, by reading:
  - The Events calendar disappears.
  - The event form loses its range picker.
  - Raw id text inputs and cuid columns appear.
  - The asset table's Warehouse column and the movement table's Event and Performed By columns disappear.
- **Verified:** ran (scaffold in scratch, then a key diff); read (UI effects)
- **Effort:** 🟢 easy

### 5.3 `high`: the generator configures relations that don't exist (known)
- **Where:** `api/scripts/generate-ui-configs.mjs:26-34`
- **Defect:** it configures `Asset.warehouse`, `Movement.fromWarehouse` and `Movement.toWarehouse`. The
  real relation is `Asset.restingLocation`, and `Movement` has no warehouse relations. The committed JSON
  was hand-patched in `be40cfd`, and the generator was never updated.
- **Failure:** scaffold re-adds all three dead entries (part of 5.2's output).
- **Verified:** ran
- **Effort:** ⚡ quick (fold into 5.2)

### 5.4 `medium`: relation dropdowns load only the first 25 records, through a hardcoded endpoint map
- **Where:** `web/src/components/ModelForm.jsx:117` (`authFetch(endpoint)` with no `limit`); `:98-105`
  (`endpointMap`, which has no `Movement` and duplicates `resources.json`)
- **Failure:**
  - The 26th warehouse, category or event can't be selected.
  - On edit, a current value beyond the first 25 shows "Select...".
  - The Movement form's event list is the 25 oldest events.
  - The planned `parentId` dropdown inherits all of this.
- **Verified:** ran (the default `limit` is 25, P12); read (the form)
- **Effort:** 🟢 easy

### 5.5 `low`: smaller metadata items
- **Hardcoded metadata URLs.** `web/src/pages/GenericFormPage.jsx:58` and `GenericListPage.jsx:176`
  hardcode `fetch('/api/meta/models/…')`, bypassing `config.js`. Metadata breaks if the API is on another
  origin. **read**
- **Manifest icons are ignored.** `api/scripts/generate-resources.mjs` lets the previous file's `icon` win
  over the manifest's: `AssetCategory` is `FolderTree` in the manifest but `Tags` in the JSON.
  `docs/UI-CONFIG.md` also says to hand-add `resources.json` entries, and scaffold drops any entry that
  isn't in the manifest. **read**
- **`docs/UI-CONFIG.md` is stale.** It refers to `GenericCrud.jsx`, which doesn't exist (`:8,13,18,28`).
  It says reverse relations "are hidden automatically" (`:56`), which is false since 5.1. **read**

All are ⚡ quick.

---

## Impact on milestone 1 step 1

Step 1 plans: `Event.gearOutAt/gearBackAt`, `AssetCategory.parentId`, `Warehouse.visitOrder`, and new
`EventRequirement` and `Reservation` tables with CHECK constraints in the migration SQL. The test DB
moves to `prisma migrate reset --force`, and the new fields get wired into the event, warehouse and
category routes.

**Clear to go:** the migration history and the dev database are both drift-free (section 2). `migrate dev`
should generate only the planned diff, with the CHECKs added by hand to the SQL.

**Changes the design** (decide before writing the schema):

1. **The CHECK conflicts with `SET NULL`.** `EventRequirement.category` and `.asset` have no `onDelete` in
   the plan, so Prisma defaults both to `SET NULL`. Deleting a referenced category or asset then nulls the
   column, violates the exactly-one CHECK, and Postgres rejects the delete (`23514`, not `P2003`).
   **Verified:** ran, on temp tables. Pick `Restrict` (and return 409) or `Cascade` explicitly.
2. **`parentId` needs an explicit `onDelete`** and a cycle guard. Under the default `SET NULL`, deleting a
   parent silently makes its children roots (2.3). Nothing stops a category from being its own parent, and
   the dropdown is capped at 25 (5.4).
3. **`Reservation → Asset` makes 3.2 worse.** Any asset with a reservation can't be deleted, and the route
   deletes the photo before failing. Fix 3.2 first, or alongside.

**Blocks step 1** (fix first, or as part of it):

1. **Switch the test reset and guard it** (1.1, 1.3). `migrate reset --force` in global-setup carries the
   same dev-wipe hazard as today's `db push`. Add a guard inside global-setup that checks the resolved
   `DATABASE_URL`, not just the npm script.
2. **Agents need consent for test runs.** Prisma 7 refuses `db push --force-reset` from an AI agent without
   the user's consent text. That is **ran** for `db push`; I expect `migrate reset --force` is guarded the
   same way (**guess**). The supervisor can't run the tests without that per-run consent, which conflicts
   with `AGENTS.md`'s "runs the tests itself". Plan how consent is given before step 1.
3. **Wire the new fields to the existing route pattern carefully:**
   - The events date idiom (3.3) would make any PUT that omits `gearOutAt`/`gearBackAt` wipe them.
   - The assets `parseInt(x) || 1` idiom (3.6) would turn `visitOrder: 0` into `1`.
   - `parentId: ""` from "Select..." fails with a FK error (3.7).
   - The category route doesn't even save `notes` today (3.1). Fix it while adding `parentId`.
4. **The scaffold and metadata layer.** If step 1 runs `npm run scaffold` to pick up the new fields, it
   wipes the curated config (5.2). Hand-edit `ui-configs.json` instead, or fix the generator first.
   Separately, because of 5.1, the new `AssetCategory.children` back-relation will render as a "Children"
   dropdown, and `Event.requirements` and `Asset.reservations` likewise, unless the config hides them.
5. **Test cleanup order.** Test cleanup that deletes assets or events before reservations and requirements
   will hit Restrict FKs (1.8). Combined with parallel files sharing one DB (1.6), the new availability
   tests need scoping.

**Independent of step 1, but urgent:** 4.1 (open registration) and 4.2 (the Postgres data directory in a
public repo). Neither touches the step-1 design, but both expose the deployed app today.
