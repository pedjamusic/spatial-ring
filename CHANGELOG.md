# Changelog

All notable changes to this project will be documented in this file. See [standard-version](https://github.com/conventional-changelog/standard-version) for commit guidelines.

## [0.8.9] - 2026-12-31

### Shorter Event Page

- An event with a real gear list needs much less scrolling. A sample show with about 18 lines went from 4,137 to 2,447 px on desktop and from 5,329 to 3,941 px on a phone.
- **Lines:** Edit and Delete moved into a "…" menu, and **Reserve** shows only while a line is short. The status, Overbooked and "not ticked back from" stay visible. Kits get the same compact lines.
- **Removing reserved gear:** a small red X after the item, shown when you point at it and always on a touch screen. After a removal, **Undo** shows for 10 seconds and puts back the same amount.
- The page asks first where Undo can't fully restore the item: overbooked gear, an event without dates, or gear with checklist ticks.
- Undo changes nothing if the gear was reserved again meanwhile, and it closes when you leave the event page.
- **Add form:** one row on desktop. On a phone, How many and Notes share a row. Kits use the same form.
- **Details:** Location, Starts and Ends share a row, with the duration beside Ends. Name and Created are gone, and a long event name wraps in the title instead of being cut. Live Edit keeps the same fields.
- API: a line's reservations also return `ticked`. Update the API before the web app, or both together: without it the page offers Undo on gear with ticks too.
- No migration.

## [0.8.8] - 2026-12-31

### Overdue Gear Blocks Later Events

- Once an event's gear window is over, gear that went out and was not ticked back counts as taken for every later event, until someone ticks it back on that event's checklist. With 3 of 4 mics back, 1 is still taken.
- Reserving, auto-fill, the Overbooked warning, the pull sheet and "Free right now" all follow. Reservations already made on later events stay and turn Overbooked when too little is left. Ticking the checklist is never blocked.
- The **Reserve** menu says why: "4 not ticked back from Summer Fest". An Overbooked line says the same, with a link to that event's checklist.
- Rows with nothing free in the Reserve menu are grey instead of see-through, so the reason stays readable.
- A tick that arrives late from a phone frees the gear by itself. Until then the gear can show as taken for a while.
- Gear that goes straight to another show stays out for the first event until it is ticked back there. For lost gear, tick it back and then lower the item's stock.
- API: candidates and a line's reservations also return `notReturned`. Update the API before the web app, or both together: the new event page needs that field.
- No migration.

## [0.8.7] - 2026-12-29

### Checklist Works Offline

- Ticks on the checklist are saved on the phone first and sent when the server can be reached, also after a reload. A row shows "Waiting" until then.
- If another phone saved a different count meanwhile, that count stays and the row says "Not saved". Nothing is overwritten unseen.
- The phone keeps the last pull sheet of each event it opened and shows it, with its time, when the server doesn't answer.
- An expired login no longer closes the checklist. Ticking goes on, and a bar says "Log in to send 5 ticks".
- Every other page shows a notice with what is still on the phone, such as "3 ticks to send" or "1 tick not saved", and sends the ticks of all events from there.
- The app itself opens without signal from a copy saved on the phone (`web/public/sw.js`), after one opening with signal. The server comes first: the copy is used after 4 seconds without an answer or on a server error. API answers, logins and photos are never copied.
- A new release opens once all its files are on the phone. Until then the older copy opens. Chrome no longer keeps showing an old release for pages opened before.
- Limits: an event the phone never opened needs signal, and so does logging in. A tick is recorded under whoever is logged in when it is sent, with the time of sending. iPhone Safari deletes unsent ticks after 7 days of use without opening the app, unless it is on the Home Screen.
- Needs HTTPS and a `location = /sw.js` block in the nginx settings. `docker/nginx.conf` has it; in Coolify, paste it by hand from `docs/COOLIFY.md` before deploying. `docs/DEPLOY.md` says how to switch the saved copy off.
- No migration and no API change.

## [0.8.6] - 2026-12-29

### Check-Out And Return Checklist

- New **Checklist** page for phones, opened from the pull sheet, with a **Load-out** and a **Load-in** tab. One tap on a row ticks all of that item out or back.
- A **±** button on rows with more than one unit saves part of a row, for example 3 of 4 mics. A number outside the limits is refused with a message.
- The page opens on Load-in as soon as anything is back or everything is out, otherwise on Load-out. Load-in lists only what went out and says how many items never did.
- A row shows "Saving…" until the server answers and "Not saved" if the save fails. It needs a connection: working offline is a separate task.
- Two phones can tick the same event. A tick sets the total and carries the count the phone last showed, so an old screen can't overwrite a newer count, and repeating a request changes nothing.
- Gear that is out is protected: its reservation, requirement line and event can't be deleted until it is back, and a reservation can't drop below what went out. Movements made by the checklist can't be edited or deleted on the Movements page.
- Not included: gear that is overdue doesn't block later events yet, and an asset's status is never changed.
- API: `PUT /api/events/:eventId/pull-sheet/:assetId`; the pull sheet also returns `out` and `back` per item.
- Needs the `20261229150000_movement_reservation` migration: run `prisma migrate deploy` before starting the new version.

## [0.8.5] - 2026-12-29

### Accessory Rules

- New **Accessory Rules** page: a rule names an item, an accessory and how many, either for each piece (4 couplers per truss) or once per event (1 cable crate, however many floor pieces).
- The event page shows **Also needed** above the list when the listed gear is missing accessories, for example "24 × Coupler, for Truss 3 m". **Add** puts them on the list as a normal line. Nothing is added by itself.
- It is worked out on every load and nothing is stored on the event, so kits and copied events work too. Raising a quantity offers the difference; lowering or deleting a line never removes accessories.
- Two items that share a once-per-event accessory get the larger amount, not the sum. A line for a kind of item ("10 of any DMX cable") covers matching accessories, each unit once. Only lines for a specific item trigger rules.
- Deleting an item deletes its own rules. An item used as an accessory can't be deleted until that rule is removed.
- The "is required" message on forms shows the field's label instead of its code name.
- API: CRUD at `/api/accessoryRules`; `GET …/requirements` also returns `accessories`.
- Needs the `20261229120000_accessory_rules` migration: run `prisma migrate deploy` before starting the new version.

## [0.8.4] - 2026-12-29

### Copy Requirements From Another Event

- **Add from** on the event page replaces **Add kit**: one menu with a search box lists kits and the other events that have requirement lines, newest first, undated last. The search also matches the event's date.
- Picking an event copies its lines in their order, with quantity and notes. Lines are added, never merged, and reservations stay with the source, so it also works on an event without dates. All lines are copied or none.
- Any other event can be the source, not only past ones, so two shows still ahead can share a list. An event can't be copied into itself.
- API: `GET …/requirements/copy-sources` and `POST …/requirements/copy-event`; adding a kit and copying an event share the same insert code.
- The menu has a fixed height, because a list that shrinks while typing made it jump to the other side of the button.

## [Unreleased]

### Dependency Maintenance — 2026-12-04

- Applied in-range updates across root, `api/` and `web/` (no major upgrades), limited to releases at least seven days old. `npm audit` dropped from **17 to 5** findings: the Vite dev-server, React Router, Multer, body-parser, Zod, qs, ESLint/minimatch, fast-uri and ip-address advisories are fixed. Notable versions: Express `5.3.0`, Multer `2.5.0`, Prisma `7.10.1`, React `19.3.1`, React Router `7.18.7`, React Aria `1.22.1`, Vite `8.4.0`, Vitest `5.1.2`, Tailwind `4.3.5`.
- Removed the scoped `@prisma/config@7.10.0` / `prisma@7.10.0` overrides. After the update they matched nothing; Prisma `7.10.1` ships `deepmerge-ts` `8.0.2` itself, and its `mysql2` `3.24.4` has no advisory. The full installed dependency tree was identical with and without them.
- Remaining: `cross-spawn` (critical, Windows-only, dev tooling; fix released 2026-11-28, still inside the cooldown) and Prisma's `effect` chain (4 high; Prisma `7.10.1` still pins `effect` `3.20.0`). `npm audit fix --force` would downgrade to Prisma 6 and must not be used.
- Tracked `.npmrc` (`min-release-age=7`) with a comment. The policy had been silently ignored: local Node `24.14.0` ships npm `11.9.0`, and the setting needs npm `11.10`+. Node `24.21.0` (npm `11.19.0`) is now the local nvm default, matching the Dockerfile; nvm does not read `.node-version`. This update itself was resolved with an equivalent `--before` cutoff.
- Verified on Node `24.14.0`: **78 API tests** (reset of local `app_test` only, with owner consent), **7 web tests**, ESLint with no errors or warnings, and the root build (existing bundle-size/runtime-env warnings remain). The policy was then confirmed on npm `11.19.0` in a clean login shell. The owner confirmed manual **Pass** on 2026-12-04. Application version remains `0.8.3`.
- Follow-up: updated `cross-spawn` `7.0.6` → `7.1.2` (lockfile only; one deduped copy shared by `cross-env`, ESLint and Prisma's `foreground-child`) at the owner's request, ahead of the seven-day cooldown (published 2026-11-29). The advisory is Windows-only and none of these tools receive untrusted input, so this is hygiene before a future Windows dev machine. The cooldown did not block it because the shell still resolved Node `24.14.0` / npm `11.9.0` despite the nvm default. Verified: **78 API tests** (local `app_test` reset with owner consent), **14 web tests**, ESLint clean. Remaining `npm audit`: Prisma's `effect` chain (4 high). Owner **Pass** 2026-12-04.

### Warehouse Notes Persistence — 2026-10-12

- Fixed warehouse POST and PUT dropping `notes` before passing data to Prisma. Both routes now persist optional text or null; omitted notes preserve an existing value on update, empty strings remain empty strings, and null clears the field. Raw whitespace, quotes, and multiline text are preserved. Non-text values return HTTP 400 before any write, so invalid updates leave the whole record unchanged. No form, schema, migration, dependency, or version changes were needed.
- Added 16 authenticated Supertest regression cases with real database persistence checks through subsequent GET requests. Each test owns uniquely named fixtures and cleans up only those rows, including unexpected successful writes during failing tests. On the baseline route, 13 of the 16 failed; after the fix, all 16 passed. The complete API suite passed **78 tests across 9 files** on Node `24.21.0`.
- Verified both the configured and effective database target as local `app_test`; only that database was reset under the owner's existing consent. The inventory and production databases were not accessed. Route syntax, documented script checks, and `git diff --check` passed. The existing upstream PG busy-client deprecation warning remains. The form's existing full-payload submission path was inspected, and the owner confirmed manual **Pass** on 2026-10-12. Application version remains `0.8.3` for this maintenance task.

### Deployment Packaging — 2026-10-12

- Replaced the root Dockerfile's missing, ignored `web/inject-env.sh` input with tracked `docker/inject-env.mjs`. The generator JSON-serializes only the public `VITE_API_BASE_URL`, defaults to relative URLs, and handles quotes, backslashes, newlines, and script-like text. The entrypoint fails before starting Supervisor if runtime configuration cannot be written, and no longer prints configuration values into logs. The ignored local helper remains untouched.
- Expanded `.dockerignore` to exclude local environment files, machine configuration, root SQL dumps, backups, the tracked PostgreSQL data copy, uploads, and old generated output. Migration SQL remains in the context. A Docker COPY probe with ten harmless sentinels confirmed these exclusions; final-image checks confirmed the regenerated Prisma client and all seven migrations remain available. The existing tracked database backup remains in Git; this task changes container inputs, not repository history.
- Corrected the Coolify start command to `db:deploy:prod` (`prisma migrate deploy`). Documented one-off Docker migrations, persistent uploads, and the public-origin requirement. A same-domain request with a browser Origin header reproduced HTTP 500 without `CORS_ALLOWED_ORIGINS`; the API already validates Origin headers, so both deployment modes need the public frontend origin. No API behavior was changed and container startup does not automatically run migrations.
- Four new Node runtime-config tests passed. Unsafe string interpolation failed the hostile-value regression, then JSON serialization passed. The unchanged baseline Dockerfile failed on its missing helper; the complete patched Alpine image built from tracked-source inputs without ignored local files. A read-only-output container exited before Supervisor as expected. Existing frontend bundle/runtime-env build warnings remain.
- Applied all seven existing migrations successfully to a new disposable PostgreSQL database. Through the full Nginx/API container, **16 actual HTTP checks** passed: frontend and SPA paths, runtime configuration/cache headers, metadata, protected-route rejection, registration, wrong/correct password login, warehouse create/list/update/delete, asset creation/deletion, photo upload, and photo serving. Runtime configuration did not expose the synthetic private variable. Supervisor, Nginx, and Node ran in the container. These are local Docker checks; Coolify/Nixpacks deployment and the live homelab remain unverified.
- No inventory or production database was accessed, migrated, or reset. No dependencies, schema, migration files, application version, or Git history were changed. Temporary containers, network, image tags, and build context were removed after verification. The owner confirmed manual **Pass** on 2026-10-12; application version remains `0.8.3` for this maintenance task.

### Web Lint and State Cleanup — 2026-10-12, 15:55 CEST

- Removed all **12 web lint errors and 3 warnings** without rule suppressions, styling changes, API changes, or dependency upgrades. Form drafts now rely on the existing record-key remount boundary; sorting resets only when its model/defaults change; validation feedback transitions occur during validation events. Search clears cancel pending emissions, and date-picker callbacks read the latest committed dates without rebuilding the picker on each edit.
- List, calendar, and event-detail loading derive from the current request's completion. Abort guards ignore superseded responses; serialized request contexts keep equivalent prop objects from restarting fetches. Column preferences survive data rerenders, absent scope counts are derived, and choosing an asset resets quantity in the selection event. Successful deletes, assignments, and detail saves trigger a fresh load.
- Supervisor verification on Node `24.21.0`: ESLint with `--max-warnings 0` passed, all **7 existing web tests** passed, root build passed, and `git diff --check` passed. **33 browser fixture checks** passed across components and actual app pages, covering debounce cancellation, validation expiry, draft preservation/record reset, sort preservation/reset, latest date Cancel/Apply callbacks, stale calendar responses, pagination, search, column preferences, table/calendar/archive navigation, delete refresh, asset quantity reset, assignment refresh, and live detail saves. Browser regression assertions failed on the baseline for stale pending searches and stale date Cancel snapshots, then passed with the cleanup.
- Browser checks used a temporary real-Chrome session and mocked API responses; they do not prove live backend or homelab integration. No database was accessed or reset. The API suite was not rerun for this web-only change. Existing frontend bundle/runtime-env build warnings remain. React Aria's missing row-header diagnostic during table rerenders was reproduced on the unchanged baseline and remains a separate accessibility fix.
- The owner confirmed manual **Pass** on 2026-10-12. Application version remains `0.8.3`; this maintenance task does not create a versioned release. Temporary browser fixtures/services were removed after verification.

### Full Dependency Upgrade — 2026-10-11, 21:20 CEST

- Updated all 35 retained direct dependency entries to the newest stable releases eligible under the owner's seven-day release-age policy. Major upgrades include Prisma `7.10.0`, Vite `8.3.2`, Vitest `5.0.3`, ESLint `10.12.0`, React `19.3.0`, React Aria `1.21.1`, and Tailwind `4.3.3`. Application version remains `0.8.3`; Node remains `24.21.0` with `24.x` engines. Prisma's `8.0.0-rc.22` preview was excluded.
- Eight newer releases were held by that policy: Prettier `3.9.10`, dotenv `18.0.7`, Express `5.3.0`, express-rate-limit `8.7.1`, lucide-react `1.55.0`, React Aria `1.22.1`, plugin-react `6.1.2`, and Vite `8.3.4`. Selected versions are respectively `3.9.9`, `18.0.5`, `5.2.1`, `8.7.0`, `1.52.0`, `1.21.1`, `6.1.1`, and `8.3.2`.
- Migrated Prisma configuration to `api/prisma.config.mjs` and generated the JavaScript client explicitly into ignored `api/generated/client/`. Kept the JavaScript generator for this JavaScript API. PostgreSQL URLs use the PG driver adapter; existing Prisma/Prisma Postgres URLs construct an Accelerate client. Updated metadata and diagnostic imports. Database models and migration files are unchanged. See the [Prisma 7 migration guide](https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7).
- Replaced environment-specific dotenv CLI wrappers with Node 24's native `--env-file` loader and removed the redundant `dotenv-cli` dependency. The API build now generates Prisma Client instead of exiting with an error, allowing the root build to complete. Production generation no longer uses the removed `--no-engine` option. README records the required generation step.
- Scoped npm overrides select `deepmerge-ts` `8.0.2` under `@prisma/config@7.10.0` and `mysql2` `3.24.5` under `prisma@7.10.0`, eliminating the remaining known dependency advisories. These are explicit exceptions to upstream pins and should be reviewed/removed when upstream dependencies are fixed. The [deepmerge fix](https://github.com/RebeccaStevens/deepmerge-ts/releases/tag/v8.0.0) also changes Map merging; regression checks cover ordinary records, real Prisma config loading, and recursive inputs. The recursive check reproduced a stack overflow with `7.1.5` and passed with `8.0.2`.
- Added five connection-selection checks, including a real adapter failure against a closed local PostgreSQL port. Accelerate checks cover construction only; no live Accelerate credentials or requests were used. A fresh isolated `npm ci --ignore-scripts` on Node 24 passed the root build, **62 API tests**, and **7 web tests**. The owner explicitly consented to resetting only `app_test`; no reset consent was stored in the repository.
- Schema validation and read-only migration status passed against local `app`, with all seven existing migrations applied. All PostgreSQL COPY data sections still exactly match the private pre-maintenance backup. No migration or reset was run against inventory or production. Both scaffold generators passed in a temporary copy, preserving curated repository metadata.
- Fresh Alpine API and web builder targets passed installation, Prisma generation, and frontend compilation from a sanitized temporary context. All three API development scripts passed environment selection, HTTP smoke checks, imported-module restart, recovery after an intentional syntax error, and Ctrl-C listener cleanup. Studio aliases parsed successfully, and production generation passed with a dummy environment file. These checks do not establish a full production image or deployment.
- Browser smoke against isolated test services verified fixture login, warehouse creation, a persisted kind edit, and the Events calendar. A pre-existing warehouse notes field does not persist because its route accepts only name/kind; this remains a separate fix. Temporary services and fixtures were removed. The homelab deployment and live Accelerate integration remain unverified.
- Full and production-only npm audits report **0 known vulnerabilities**. Dependency-tree validation, documented command/file checks, and `git diff --check` passed. ESLint reports **12 errors and 3 warnings**, compared with **3 errors and 3 warnings** on main; ten existing effect patterns are flagged by the newer Hooks rules. The owner chose to keep UI cleanup separate, so no UI refactors or rule suppressions were added. Existing bundle/runtime-env warnings and an upstream PG busy-client deprecation warning remain; tests passed, but CI and deployment were not run.
- Next: obtain the owner's required Git confirmation, commit/merge into local main, remove merged task branches, and push only main. Then address the deferred lint/UI issues and production packaging, and verify the homelab deployment separately.

### Native Node Development Watcher — 2026-10-11, 19:40 CEST

- Replaced nodemon in API `dev`, `dev:local`, and `dev:prod` scripts with Node 24's [built-in watch mode](https://nodejs.org/download/release/v24.21.0/docs/api/cli.html#--watch), preserving console output and the existing dotenv file selections. Removed nodemon and 26 lockfile packages, including its vulnerable chokidar 3/braces chain. No remaining package versions were changed, no replacement dependency was added, and application version remains `0.8.3`.
- README documents the behavior change: native watch restarts for entry-point/imported-module changes rather than nodemon's broader directory/extension watch. Environment files and other files outside the imported graph require a manual command restart; nodemon's interactive `rs` command is no longer available.
- Verified all three actual npm scripts in a temporary API copy with dummy environment files and an intentionally unreachable database: expected local/production environment selection, public metadata 200, protected inventory 401, and Ctrl-C releasing each listener. For `dev:local`, imported configuration edits and entry-point edits restarted the API; an intentional syntax error produced a failed start without killing the watcher, and correcting it restored HTTP responses. Temporary source edits did not touch the repository's application code.
- Regression checks on Node `24.21.0`: **54 API tests**, **7 web tests**, frontend build, dependency-tree validation, command/file checklist, lockfile scope checks, and `git diff --check` passed. A fresh manifest/lockfile installation with `npm ci --ignore-scripts` passed. Temporary verification copies were removed. Local development was restarted using the native watcher and HTTP 200/200/401 checks passed.
- Live npm audit now reports **4 high affected entries, 0 critical, and 0 moderate**, down from 7. Remaining findings are solely the Prisma/config/deepmerge-ts chain and need a separate reviewed change. Existing frontend build warnings remain. Watcher behavior was exercised on macOS; Linux/Windows watch behavior, production packaging, and homelab deployment were not tested in this step.

### Vitest Security Maintenance — 2026-10-11, 19:33 CEST

- Upgraded API and web test dependencies from Vitest `3.2.7` to `4.1.11`, with manifest ranges `^4.1.11`. This is the smallest next-major line that fixes the [mocker file-read advisory](https://github.com/vitest-dev/vitest/security/advisories/GHSA-82fw-gwwq-j7x9) and [removes Tinypool](https://v4.vitest.dev/guide/migration#pool-rework), eliminating its critical advisory chain. Vitest 5 was not required for these fixes.
- Both workspaces share Vitest/mocker `4.1.11`; Tinypool and vite-node are absent from the lockfile. Vite remains `7.3.6`, Prisma remains `6.19.3`, Node remains `24.21.0`, and application dependencies/version `0.8.3` are unchanged. No overrides, forced audit fixes, test/config rewrites, or install-script approvals were needed; the existing release-age policy was retained.
- On Node `24.21.0` / npm `11.19.0`, all **54 API tests** and **7 web tests**, the frontend build, dependency-tree validation, lockfile scope checks, and `git diff --check` passed. A fresh private temporary installation (`npm ci --ignore-scripts`, then explicit Prisma generation) also passed both complete suites against `app_test` and the frontend build. The temporary test configuration and installation were removed afterward.
- Live npm audit now reports **7 high affected entries, 0 critical, and 0 moderate**, down from 10 entries before this step. Remaining chains are Prisma/config/deepmerge-ts and nodemon/chokidar/braces; they require separate reviewed changes. Existing bundle-size/runtime-env build warnings remain. This verifies the dependency tree and test migration, not exploit resistance or homelab deployment.

### Node Runtime Alignment — 2026-10-11, 19:28 CEST

- Selected Node `24.21.0` LTS as the local verification baseline, confirmed against the [official release index](https://nodejs.org/dist/index.json). Updated `.node-version` and all three Node stages in the tracked root Dockerfile to this version. Root/API/web manifests and their lockfile entries now declare `engines.node: 24.x`; resolved dependency versions and application version `0.8.3` are unchanged.
- Documented project-specific Node selection in README, including using the already installed Homebrew `node@24` in the current terminal. The machine's global Node installation and shell configuration were not changed. Both local development servers were restarted and their executable paths confirmed as Node `24.21.0`.
- Documented Coolify/Nixpacks selection through the root manifest and the higher-priority `NIXPACKS_NODE_VERSION` override. Current [Nixpacks source](https://github.com/railwayapp/nixpacks/blob/main/src/providers/node/mod.rs) supports Node 24, but the homelab's installed builder version, overrides, and actual runtime remain unverified. Nixpacks selects a major version and may provide a different Node 24 patch from the exact local/Docker pin.
- Verification on macOS Node `24.21.0` / npm `11.19.0`: API tests **54/54**, web tests **7/7**, frontend build, Prisma Client generation, dependency-tree validation, documented command/file checks, and runtime/config consistency checks passed. A fresh isolated `npm ci --ignore-scripts` also passed, followed by explicit Prisma generation and a frontend build without local environment files.
- Built the root Dockerfile's `api-builder` and `web-builder` targets on `node:24.21.0-alpine` from a temporary tracked-source context excluding environment files, database backups, old generated Prisma output, and uploads. Fresh container `npm ci`, Prisma generation, and frontend build passed. Native bcrypt hash/compare passed; Prisma's native engine initialized and returned `P1001` when connecting to an intentionally closed port. This is engine startup evidence, not a container-to-database integration test.
- Local HTTP smoke checks passed: web 200, model metadata 200, and protected inventory 401 without credentials. Existing bundle/runtime-env warnings and the 10 outstanding dependency audit entries remain. No full production image, Coolify deployment, or signed-in local UI test was claimed; existing packaging issues and ignored per-workspace Dockerfiles remain separate follow-up work.

### Local Restart & Compatible Dependency Maintenance — 2026-10-11, 19:11 CEST

- Started Docker Desktop and recovered the existing `postgres-db` container (PostgreSQL 18.3). Its `app` database already contained the original 8 assets, 9 events, and 2 users; no restore or password reset was needed to run the API checks. The scripts' documented `pg-local` container name does not match this Mac's container.
- Saved a private, Git-ignored logical backup at `backups/app_before_restart_20261011_190452.sql` with file permissions `0600`. After verification, all PostgreSQL COPY data sections from `app` matched this pre-test backup, proving the original records were preserved beyond matching counts.
- Created the previously absent `app_test` database and ran the API suite against it. The test bootstrap resets only this configured test database; the development inventory remains separate.
- Reproduced two failing CRUD tests in `api/test/models.test.js`: the file deleted its warehouse/event-location records and then reused their IDs for asset/event creation. Its whole-database cleanup also conflicted with another file's movement records in the parallel suite. The isolated file failed 2 of 10 tests before the repair.
- Repaired only the CRUD test fixtures: dedicated relation records live until teardown, and cleanup deletes only IDs created by that file, including rows left after failed assertions. The isolated file then passed all 10 tests, and the complete suite passed all 54. No API application behavior was changed.
- Updated compatible dependency versions in the lockfile: Multer `2.4.0`, express-rate-limit `8.7.0`, React Router `7.18.4`, Vite `7.3.6`, Vitest `3.2.7`, nodemon `3.1.14`, and Prisma client/CLI/internals `6.19.3`, plus compatible transitive security patches (including proxy-addr `2.0.8`). Existing workspace metadata and the owner's pre-existing lockfile corrections were preserved.
- Applied non-forced npm audit fixes with install scripts disabled, retained `.npmrc`'s seven-day release-age setting, and explicitly regenerated Prisma Client `6.19.3`. No major migration, override, forced downgrade, global install-script approval, or package version bump was performed.
- Final live security audit: **10 affected entries** (2 critical, 7 high, 1 moderate), down from 37. Critical entries remain in the Vitest/Tinypool development test chain. `npm audit --omit=dev` reports **6 high and 0 critical** entries; those six belong to Prisma/nodemon tool chains currently classified as production dependencies. Audit counts are package entries, not demonstrated exploit counts.
- Remaining security decisions: review a Vitest major upgrade and its Tinypool/mocker chain, Prisma's deepmerge-ts configuration chain, and nodemon's braces/chokidar chain. npm currently recommends major upgrades or old-version downgrades for these; none were forced. The dependency tree is not security-clean.
- Final checks on the existing Node `26.11.1` environment: `npm run test` passed **54/54** API tests; `npm run test:web` passed **7/7** web tests; `npm run build --workspace=web`, `npm run db:generate`, `npm ls --depth=0`, and `git diff --check` passed. Supported-LTS and fresh-clone installation checks remain open.
- Web build warnings remain: a 652.75 kB main JS chunk (197.11 kB gzip), the runtime `/env-config.js` script, and Node's module-register deprecation. The root build script, Docker clean-clone inputs, tracked database backup, and deployment documentation findings from the restart checkpoint remain separate work.
- Local development is available with `npm run dev:local`: web at `http://localhost:5173`, API at `http://localhost:3000`. Public model metadata returned 200, unauthenticated inventory returned 401, and the browser displayed the local login page. Local signed-in UI testing is not yet verified; the homelab testing account is in a separate database and is not automatically copied here.
- Changes are local on `codex/project-restart-2026-10-11`; the homelab deployment was not changed. Git commit/merge/push still requires the owner's confirmation.

### Project Restart Checkpoint — 2026-10-11, 18:35 CEST (Europe/Belgrade)

This is a dated inspection and restart plan, not a release or an implementation change. No dependencies, account passwords, databases, or deployment settings were changed. Package versions remain `0.8.3`.

#### Where we left off

- **Product:** Spatial Ring, an inventory and event-equipment management app. Express 5 + Prisma 6 + PostgreSQL power the API; React 19 + Vite 7 + Tailwind 4 power the web UI. The mobile workspace remains a placeholder.
- **Baseline:** local `main` and live GitHub `main` both point to `01e08b9acad086c2d19247979659f2ff4804b43c`. The last commits on March 18, 2026 normalized line endings after a macOS reinstall. The last feature work was February 14, 2026.
- **Latest feature work:** dedicated Event details pages, inline event editing and equipment assignments, quantity-aware asset availability, active/archived event lists, table sorting defaults, and an availability filter. These features are merged into main; not all were described in the older Unreleased notes below.
- **Task state:** no other local task branches and no open GitHub issues or pull requests were found. There is no clearly identified unfinished task. The generic CRUD refactor is marked complete in `docs/CRUD-REFACTOR-PROGRESS.md`.
- **Backlog:** API input validation, bundle splitting, settings, date/time and recurrence improvements, TypeScript migration, and phased search upgrades remain open in `TODO.md`. TypeScript and advanced search are plans, not implemented capabilities. Recommended next work is environment/access recovery and dependency maintenance before new features.
- **Inspection branch:** `codex/project-restart-2026-10-11`, created from main. Existing local work was preserved: modified `package-lock.json`, untracked `.claude/settings.local.json`, `.npmrc`, and `dump.sql`.
- **Existing lockfile diff:** workspace version metadata was updated from `0.8.1` to `0.8.3` and the web Vitest dependency was recorded. This diff does not upgrade resolved package versions.

#### Local environment and data

- Installed Node/npm: `26.11.1` / `11.20.0`; `.node-version` pins `22.12.0`, while the Dockerfile uses Node 20. These environments disagree. Node 20 is now EOL; use a current supported Node 24 LTS patch for the maintenance baseline and align local/deployment configuration in a separate change. See the [official Node release status](https://nodejs.org/en/about/previous-releases).
- `npm ls --depth=0` succeeds: installed direct dependencies are present and satisfy the manifests.
- Local development config targets PostgreSQL `app` on `localhost:5432`. Test config separately targets `app_test`. JWT secrets are configured; their values were not recorded.
- Docker.app is installed, but its configured daemon socket is absent. No local API, web, or PostgreSQL listener was found on ports 3000, 5173, or 5432. A host-level TCP check confirms port 5432 refuses connections.
- The untracked `dump.sql` is a PostgreSQL 17.7 logical backup, modified March 18, 2026. Parsed COPY sections contain 8 assets, 4 categories, 9 events, 5 event locations, 4 movements, 2 users, 6 warehouses, and 7 migration records. These are backup counts, not live database counts. Account identity was reported privately in chat; no emails or password hashes are copied into this checkpoint.
- `api/pgdata-backup/` is a PostgreSQL 17 physical data directory: approximately 62 MB and 1,309 tracked files. The GitHub repository is PUBLIC. Review the backup's contents and move database backups out of source control; any history cleanup needs a deliberate separate plan. This inspection did not establish which private records or credentials the physical backup contains.
- `api/generated/` contributes 23 tracked files (about 20 MB), although the current Prisma generator uses the default client location. Review this older generated output separately; do not confuse generated declaration-file size with application complexity.
- The logical backup does not include uploaded photo files. Inventory restoration needs a separate check for `api/uploads/assets/` or a server-side upload backup. No restore was attempted or verified.

#### Login recovery — both environments

- Authentication uses email plus a bcrypt password hash. The API implements login, registration, and client-side logout; there is no forgot-password/reset endpoint or UI. An existing plaintext password cannot be recovered from the stored hash.
- **Local:** start Docker Desktop, inventory existing containers and volumes, and start the existing `pg-local` database if it is present. Inspect the live account list and inventory before changing anything. If the original database is absent, restore `dump.sql` into a NEW PostgreSQL 17 recovery database first, verify schema/counts, then explicitly select it for local development. Preserve the original dump and volumes.
- Reset only the selected existing user's `passwordHash` with a new bcrypt hash through a verified database administration session, using a password supplied securely by the owner. Keep that password in a password manager. Do not create a substitute account when the existing user is linked to movement history. Verify actual login and an authenticated inventory request after the reset.
- **Deployed:** `https://demo.toodear.rocks/` and same-origin API probes return HTTP 403 from this inspection environment. `api.demo.toodear.rocks`, still referenced by `web/.env.production`, does not resolve here. These observations do not prove the app itself is down or identify the source of the 403.
- **Follow-up, October 11 at 18:49 CEST:** the owner confirmed the app is hosted on the homelab at `https://demo.toodear.rocks` and reported successfully signing in using an existing Bruno request. Codex's in-app browser also successfully opened the deployed login page. The earlier HTTP 403 probes therefore do not establish a deployment outage. A dedicated testing account is being arranged; its creation and authenticated access have not yet been verified. The owner will retain its password securely and sign in through the browser; no credentials are to be saved in project files.
- **Testing access, October 11 at 18:55 CEST:** the owner reported creating the dedicated testing account and saving its credentials in a password manager. The in-app browser has a signed-in session: the protected dashboard and asset list successfully loaded live inventory data (8 asset records, total quantity 9, 4 categories, 6 warehouses), and the Events calendar opened. The session was left on the dashboard for further testing. This verifies authenticated read access, not account identity display, write operations, or an end-to-end regression suite. No inventory records were changed and no passwords/tokens were read or saved in the repository. Re-authentication may be needed when the browser session expires; unattended API access was not configured. Deployed login recovery is no longer an outstanding prerequisite; local database recovery and dependency maintenance remain open.
- Identify the active Coolify/hosting project, public domain, API service, and authoritative database first. `api/.env.production` uses a Prisma Accelerate URL, whereas deployment docs describe a Coolify PostgreSQL setup; do not assume the old local file is the current production configuration. No production database query was made.
- Back up the authoritative deployed database, confirm the account there, and reset only that account using the same secure process. Local and deployed databases are independent; a local reset does not update the deployed account. Verify login from an ordinary browser and authenticated inventory access.
- Public `/auth/register` currently creates accounts without an invitation or role gate, and authenticated accounts share access to the inventory routes. Confirm this access policy before restoring public use; this inspection did not determine the intended registration policy.

#### Dependency checkpoint

Live npm registry checks were run on October 11, 2026. These are advisory/package counts, not counts of independently demonstrated exploitable application bugs.

- Full `npm audit`: **37 affected dependency entries** — 3 critical, 27 high, 5 moderate, 2 low.
- `npm audit --omit=dev`: **25 entries** — 1 critical, 22 high, 1 moderate, 1 low. This still includes Vite/build-tool chains and nodemon because of current manifest classification; it is not a pure runtime-exposure count.
- Critical entries in the full report are `proxy-addr`, `tinypool`, and `vitest`. The Vitest UI advisory requires particular UI/API exposure conditions; the repository's ordinary test command is `vitest run`. See the [maintainer advisory](https://github.com/vitest-dev/vitest/security/advisories/GHSA-5xrq-8626-4rwp).
- Prioritize upload and authentication dependencies, then runtime transitive dependencies and the build/test toolchain. Multer `2.0.2` is within the affected range of the [maintainer's denial-of-service advisory](https://github.com/expressjs/multer/security/advisories/GHSA-5528-5vmv-3xc2); rate limiting also has a [maintainer advisory](https://github.com/express-rate-limit/express-rate-limit/security/advisories/GHSA-46wh-pxpv-q5gq). No exploit test was run.

| Package | Installed/locked | Latest allowed by current range | Latest registry release |
| --- | --- | --- | --- |
| multer | 2.0.2 | 2.4.0 | 2.4.0 |
| express-rate-limit | 8.2.1 | 8.7.0 | 8.7.0 |
| react-router-dom | 7.13.0 | 7.18.4 | 7.18.4 |
| vite | 7.3.1 | 7.3.6 | 8.3.2 |
| vitest | 3.2.4 | 3.2.7 | 5.0.3 |
| prisma / @prisma/client / @prisma/internals | 6.19.2 | 6.19.3 | 7.10.0 |
| react / react-dom | 19.2.3 | 19.3.0 | 19.3.0 |
| tailwindcss / @tailwindcss/vite | 4.1.18 | 4.3.3 | 4.3.3 |
| react-aria-components | 1.14.0 | 1.21.1 | 1.21.1 |
| eslint | 9.39.2 | 9.39.5 | 10.12.0 |

Apply and verify compatible maintenance updates in small groups, then re-run the audit. Do not use `npm audit fix --force` indiscriminately: the current report proposes downgrading Prisma/internals to `6.12.0` and nodemon to `1.14.10` for some chains. The allowed-version column is not a guarantee that every advisory will be resolved. Treat Prisma 7, Vite 8, Vitest 5, and ESLint 10 as separate migration decisions.

#### Verification and maintenance findings

| Check | Result at this checkpoint |
| --- | --- |
| `npm ls --depth=0` | Passed |
| `npm run test:web` | Passed: 2 files, 7 tests; form key/value utility coverage only |
| `npm run build --workspace=web` | Passed; main JS chunk 649.93 kB / 195.98 kB gzip; chunk-size and runtime env-script warnings |
| Prisma validation from `api/` | Passed with `../node_modules/.bin/prisma validate` |
| `npm run test` | Failed in global setup during `prisma db push --force-reset`; no API assertions ran |
| Local database read | Failed to initialize; PostgreSQL TCP connection refused |
| AGENTS command/file checklist | Passed: documented scripts and key paths exist |
| Remote main / open work | Main matches local baseline; no open issues or PRs |
| GitHub Actions | Last 3 runs are historical failed Release runs from February 11–12; latest is [run 21952269466](https://github.com/pedjamusic/spatial-ring/actions/runs/21952269466), unrelated older SHA `bfef690` |
| CI configuration | No workflow files in the current tracked tree; no current automated CI gate verified |
| End-to-end UI, local/deployed login, database restore, Docker image | Not verified |

- The API test bootstrap resets the entire configured test database. Keep `app_test` isolated; never run tests against restored inventory or production. The env guard passed, but its string-based test-name check should not be treated as universal protection for arbitrary remote configurations.
- Root `npm run build` calls an API build script that is literally `exit 1`, so it cannot complete. Use the web build command for the current frontend baseline; resolve the root build contract before adding CI.
- The tracked Dockerfile copies `web/inject-env.sh`, which exists locally but is ignored/untracked. A clean clone will lack it. The Dockerfile also selects EOL Node 20 and copies the API directory containing tracked database backups. Docker image build was not attempted.
- `docs/COOLIFY.md` recommends `db:migrate` (`prisma migrate dev`) at production startup. For this pinned Prisma 6 project, production should apply reviewed migrations using `prisma migrate deploy` with the actual deployment environment, after checking database state. Reconcile the same-origin proxy guide with the separate API URL described elsewhere.
- README advertises `/api/docs`; no corresponding API route or documentation generator was found. The older Unreleased notes also omit the later archive/sorting/availability changes listed above.
- API boundary validation remains uneven: auth and event assignment have some validation, while generic asset/movement CRUD accepts loosely parsed quantities. Before relying on multi-user event assignments, test concurrent requests: availability is read before the assignment transaction, so concurrency protection is not established. Dedicated event return/check-in UX is also absent; movements remain generic CRUD. These are follow-up review/test targets, not fixes applied here.
- The audit signal script mostly flags generated Prisma declaration files as size hotspots. Its broad script/CI detection is incomplete for this workspace; the command-level results above take precedence. This was a restart assessment, not an exhaustive security or code audit.

#### Recommended order of work

1. **Recover local access and prove the backup:** start Docker, inspect existing volumes, connect to the existing database or restore into a new recovery database, verify counts/schema/photos, securely reset the existing account, and log in. Bring up development services with `npm run dev:local` once the intended local database is selected.
2. **Recover deployed access:** identify the live hosting/database configuration, investigate the 403 and stale API hostname, take a current backup, reset the verified deployed account, and prove browser/API login. Do not overwrite deployed data with the old local dump.
3. **Establish a reproducible baseline:** align on supported Node LTS, retain the existing lockfile work, run the API suite against an isolated test database, fix clean-clone Docker inputs, the root build contract, and deployment instructions. Address the public tracked database backup before further distribution.
4. **Maintain dependencies:** update compatible groups, regenerate the matching Prisma client when needed, re-run web/API tests and builds, audit again, and document residual advisories with their actual exposure. Decide major migrations separately.
5. **Resume product work:** start with API request validation and assignment/return correctness. Defer TypeScript, embeddings/LLMs, recurring events, and mobile until the existing inventory workflow is usable and verified. Add a CI gate once the baseline commands are dependable.

Checkpoint completion: inspection and timestamp saved; account recovery, database restore, dependency updates, deployment repair, and end-to-end checks remain future work. Commit/merge/push require the owner's confirmation under `AGENTS.md`; nothing was committed or pushed during this inspection.

### Event Assignment & View Flow

- Added a dedicated Event `VIEW` page (`/admin/events/:id`) as the default single-event page, with a built-in `Edit` action
- Added `Assets Used` management on the Event view, including inline asset assignment to the event
- Added Event assignment API endpoints:
  - `GET /api/events/:id/assignments`
  - `GET /api/events/:id/assignable-assets`
  - `POST /api/events/:id/assignments`
- Updated Event links to point to the Event view page from:
  - Calendar day popover entries
  - Events table `Name` column (actions remain `Edit` + `Delete`)
  - Dashboard event cards
  - Global search results
- Updated Event edit navigation so both `Save` and `Cancel` return to Event `SHOW` (`/admin/events/:id`) and breadcrumb text reflects `Event Details`
- Added backend tests for assignment flow in `api/test/events-assignments.test.js`

## [0.8.3] - 2026-02-13

### Dashboard Event UX & Visual Polish

- **Event card status glow** — added subtle bottom-left radial gradient glow on dashboard event cards, with color driven by event urgency/ongoing status via `color-mix(in oklch, ...)`
- **Badge color consistency** — moved badge variant backgrounds/text to centralized CSS tokens with light/dark theme-specific mixing for stronger visual parity across themes
- **Context-aware event navigation** — when opening an event from Dashboard, Cancel/back now return to Dashboard instead of default Events list
- **Breadcrumb context labeling** — event form breadcrumb now shows `Dashboard` for Dashboard-origin flows (fallback remains resource label like `Events`)

### Frontend Form Validation Consistency

- **Relation field validation key alignment** — relation dropdown blur/change/submit validation now consistently uses FK value mapping with stable error/touched state keys
- **Numeric input zero handling** — number normalization preserves `0` values instead of collapsing to empty string, preventing false required-field errors
- **Date range widget validation parity** — `DateRangePicker` now uses shared form input classes, touched/error display, and blur wiring through the same `ModelForm` validation flow as other form controls
- **Frontend regression tests** — added targeted Vitest coverage for field key mapping and numeric input normalization

### Testing & Environment

- **Isolated test env guardrails** — added `api/.env.test.example` and mandatory test env checks before API test commands
- **Safer setup script behavior** — `setup-db` now writes `.env.test` automatically only for local PostgreSQL and SQLite flows, and skips automatic test env changes for manual/remote PostgreSQL
- **Test harness hardening** — enabled shared one-time Vitest global setup and tightened permissive CRUD test assertions

### Documentation

- **TODO format cleanup** — `TODO.md` now keeps infrastructure updates in established checkbox task format, with narrative summaries tracked in changelog entries

### Versioning

- Bumped monorepo versions to `0.8.3` in root, API, and web package manifests

## [0.8.2] - 2026-02-11

### Sidebar Refactoring

Improved desktop and mobile sidebar UX with unified navigation.

- **Sticky inline layout** on desktop — sidebar remains visible and fixed in place
- **Mobile overlay** — sidebar appears as an overlay with backdrop on small screens
- **Unified toggle** — single burger icon controls both desktop and mobile states
- **Font and icon weights** — updated navigation typography for better hierarchy and readability

### Button Enhancements

Added visual depth to primary action buttons.

- **Colored outer glow** — buttons now have a subtle colored glow effect matching their theme
- **Custom shadow-glow utility** — centered glow effect using custom CSS utility (`shadow-glow`)

### Calendar Improvements

Enhanced calendar visual presentation and usability.

- **Weekday positioning** — refined layout for better alignment
- **Past event muting** — past events now display in neutral gray for visual hierarchy
- **Popover positioning** — calendar day popover now uses measured height for accurate positioning

### Search & Navigation

- **Search result linking** — global search results now link to individual item detail pages
- **Toast standardization** — unified toast notification styling and behavior across the UI

### Bug Fixes

- **Login security** — improved security, accessibility, and loading state handling
- **Node.js version pinning** — fixed nixpacks builds by pinning Node.js version

## [0.8.1] - 2026-02-11

### Request Race Condition Fixes

Added `AbortController` to all data-fetching effects that re-fire on parameter changes, preventing out-of-order responses from rendering stale data.

- **API layer**: `makeRequest`, `resource().list()`, `resource().get()`, and `authFetch` now accept an optional `signal` for request cancellation
- **GenericListPage**: Aborts in-flight requests on search, pagination, or view changes — the highest-impact fix
- **useCalendarEvents**: Aborts when rapidly navigating months/years
- **GenericFormPage**: Upgraded from `active` flag to `AbortController` for real HTTP cancellation
- **ModelForm**: Relation dropdown fetches abort on meta change or unmount
- Mount-once components (`AdminHome`, `GlobalSearch`, `App`) retain their existing `active` flag pattern — no race risk with static deps

## [0.8] - 2026-02-10

### Date Range Picker

Replaced native `<input type="datetime-local">` for Event dates with a flatpickr-powered range picker.

- **New component**: `DateRangePicker.jsx` — wraps flatpickr with `mode: "range"`, two-month display on desktop, one on mobile
- **Custom theme**: `flatpickr-theme.css` using Tailwind v4 CSS variables (`--color-*`, `--spacing`, `--radius-*`, `--text-*`, `--font-weight-*`) for full design token reuse
- **Cancel / Apply buttons**: Button group footer matching the app's existing button group style; selection only commits on Apply
- **Config-driven**: New `widget: "dateRangePicker"` and `rangeEnd` / `pairedWith` options in `ui-configs.json` — no per-model component code needed
- **Dark mode**: Full dark mode support via `prefers-color-scheme`
- **oklch color mixing**: Uses `color-mix(in oklch, ...)` for perceptually uniform transparency blending

### Calendar Semantic Colors

Replaced monochromatic blue calendar pills/dots with semantically distinct hues for better scannability.

| Classification | Color        | Meaning            |
| -------------- | ------------ | ------------------ |
| Start / Single | Teal         | "begins here"      |
| Ongoing        | Blue (light) | span continues     |
| End            | Amber        | "concludes here"   |
| More           | Gray         | overflow indicator |

Applied consistently across month-view pills, year-view dots, and day popover.

## [0.7]

### CRUD Refactor (Phases 0–5)

Replaced the monolithic `GenericCrud.jsx` with dedicated list and form pages, server-side pagination, and URL-driven state.

- **API**: Added `paginateQuery()` helper and paginated `GET /` + `GET /:id` on all routes (EventLocation, AssetCategory, Warehouse, Event, Asset, Movement)
- **Frontend**: New `GenericListPage` + `GenericFormPage` with server-side pagination, search, and column settings
- **Dynamic routing**: All models served via `/admin/:model`, `/admin/:model/new`, `/admin/:model/:id/edit`
- **URL state**: Search, page, and limit synced to URL query params (`useSearchParams`) — shareable links, browser back/forward
- **Complex models**: Event (relations + DateTime), Asset (photo upload, many fields), Movement (multiple relations, enum) all working through generic pages
- **Cleanup**: Deleted 7 dead page files (`GenericCrud.jsx`, `Assets.jsx`, `Events.jsx`, `Warehouses.jsx`, `Movements.jsx`, `EventLocations.jsx`, `AssetCategories.jsx`) — removed ~580 lines
- **Tests**: API smoke tests for simple models; test safety (no `clearData()`, track + cleanup own rows only)

### Other

- Added PostgreSQL backup script with auto-pruning
- Moved search + column settings inside table card

## [0.6]

- Added live search

### Bug fixes

- Corrected React crashing on SidebarMenuButton.jsx by destructuring all needed values from the single hook call

## [0.5.4]

- Added Logout to the sidebar
- Added disable for submit button, on submit (D'oh!) (on wrong Login inputs and entry conditions not met)
- Button consistency (hopefully), styling and behaviour (Login and CRUD forms)

## [0.5.3](https://github.com/pedjamusic/spatial-ring/commit/c034dc1b8cda92d581be26bb9bfdd234512d6dcf) (2025-11-08)

### Bug Fixes

- Tailwindcss Forms plugin fixes height of select element, but affects validation formatting
- Validation fixed by setting ring-0 in ValidatedFormField
- TODO: Make all form elements style and behave the same

## [0.5.2](https://github.com/pedjamusic/spatial-ring/compare/v0.5.0...v0.5.2) (2025-11-07)

### Bug Fixes

- **ModelTable:** improve AssetAvatar visibility logic and related data handling ([6e746a3](https://github.com/pedjamusic/spatial-ring/commit/6e746a359bb794c34e1a2148324109fd41cd178f))

### [0.5.1](https://github.com/pedjamusic/spatial-ring/compare/v0.5.0...v0.5.1) (2025-11-07)

## 0.2.0 (20251107)

Highlights

- Automated changelogs added.
- Documentation updates, dashboard and data improvements, multi-environment and DB setup.

Full list of commits (newest → oldest in this release)

- feat: automated changelogs (2025-11-07) — 117ebd2 / https://github.com/pedjamusic/spatial-ring/commit/117ebd2a622dabaa657d20f516b28a6311d1446c
- Prettier config file location corrected (2025-10-31) — 2e4fe24 / https://github.com/pedjamusic/spatial-ring/commit/2e4fe247be1fd1e71bc66ec9161a7c580e81c9cf
- sqlite .db file added to .gitignore (2025-10-31) — 7bb9e19 / https://github.com/pedjamusic/spatial-ring/commit/7bb9e198b09595b10aee2c0a317d9d01c4cea9da
- Database setup (2025-10-30) — aa50423 / https://github.com/pedjamusic/spatial-ring/commit/aa5042394fde6526388a24295d0beb7e4d8316e8
- Multi-Environment Setup (2025-10-30) — ecb4283 / https://github.com/pedjamusic/spatial-ring/commit/ecb42832ef17963ae6fc2e5a8f0f85b792266abb
- Abracadabra monorepo (2025-10-28) — b3d8142 / https://github.com/pedjamusic/spatial-ring/commit/b3d81425dc7b6b8e077c10ec931c39f36721eac7
- Cleaning reset styles for img (2025-10-28) — d7f2ee0 / https://github.com/pedjamusic/spatial-ring/commit/d7f2ee008344a47a102e52fc1e83966e1c87195d
- Reset styles for img (2025-10-28) — 1eb1348 / https://github.com/pedjamusic/spatial-ring/commit/1eb134848a8fadeb360cdf69d39af5551e47820f
- Dashboard layout responsive formatting, sizing and limiting(max-w) (2025-10-28) — f1da515 / https://github.com/pedjamusic/spatial-ring/commit/f1da5154b037d8ac1f6ebf75387c3b371ea9f035
- App description adjective (2025-10-28) — 82b6b1a / https://github.com/pedjamusic/spatial-ring/commit/82b6b1ad1f4f7d6d219f57a169e6a33057ac881f
- Styling and unifying collapsed nav icons (2025-10-28) — fe73d10 / https://github.com/pedjamusic/spatial-ring/commit/fe73d10aa49c6b97dc3d3ae9785257d1ee01a76f
- Overlay nav positioning somewhat resolved (2025-10-28) — 6fd025a / https://github.com/pedjamusic/spatial-ring/commit/6fd025a6c9b23c73385fc31135d5a4bec30feb22
- Fixed table overflow, adjusted blurs on pop-ups, almost fine nav style, broken collapse/drawer (2025-10-27) — ec273c0 / https://github.com/pedjamusic/spatial-ring/commit/ec273c06faebb40abf206557b2afe7866eb45f52
- Working on layout issues across the app (2025-10-27) — be7a458 / https://github.com/pedjamusic/spatial-ring/commit/be7a4589cb183591df003760b7069d0e8728c443
- Glitchy burger menu and glitchy tooltip (2025-10-27) — 69d33dc / https://github.com/pedjamusic/spatial-ring/commit/69d33dcb33612fb7ba84ae15c3e20fb1125fce89
- Annoyingly glitchy responsive-ish sidebar (2025-10-27) — 767d012 / https://github.com/pedjamusic/spatial-ring/commit/767d012492ac39e6a5284f837a4f2a4bed92e413
- Basic asset photo upload added (2025-10-26) — 1ba1d28 / https://github.com/pedjamusic/spatial-ring/commit/1ba1d283e5fdf4610c4cb5f3be34b9127f1ee9cd
- Added H1 component (2025-10-25) — 3408b5d / https://github.com/pedjamusic/spatial-ring/commit/3408b5dcd604ce2ba898ef616f6058a650b320d6
- Form feedback and CRUD entry toast (2025-10-24) — af52b3f / https://github.com/pedjamusic/spatial-ring/commit/af52b3f485a51812e9a76b72031fa34ef5ff6a44
- README.md updated the second time (2025-10-24) — 559f24f / https://github.com/pedjamusic/spatial-ring/commit/559f24fa6cb6f674188fbeeaa5e7a087208638c8
- README.md updated (2025-10-24) — 89e2f47 / https://github.com/pedjamusic/spatial-ring/commit/89e2f479c51140f8c26744af644e939f69259d7
- Dashboard cards show real values. Updated README.md. (2025-10-24) — 565b53d / https://github.com/pedjamusic/spatial-ring/commit/565b53daabb979ad5189104fe8a7c7104fa7940c

## 0.1.1 (20251021)

Highlights

- Major UI work: login, sidebar, model forms and tables, dashboard cards and column settings.
- Multiple styling and layout fixes; CRUD Edit/Cancel stabilized.

Full list of commits (newest → oldest in this release)

- Dashboard card styling (2025-10-21) — 64b16c0 / https://github.com/pedjamusic/spatial-ring/commit/64b16c00132f9560afa017aec14fe84fa762ccf9
- Alias @ set in Vite config. Dashboard info cards added. (2025-10-21) — 0f2f362 / https://github.com/pedjamusic/spatial-ring/commit/0f2f362806f94c58b8e6c259ed7c6c302b6e33b2
- ColumnSettings transparent+blur and Dashboard kick off (2025-10-21) — e10cfe9 / https://github.com/pedjamusic/spatial-ring/commit/e10cfe98cf63a0d2e9830fd5f7783fd5bb9c19fa
- CRUD Edit/Cancel fixed. (2025-10-16) — 38b72d6 / https://github.com/pedjamusic/spatial-ring/commit/38b72d6de4b3afb15a77d52f644d097e45d8b581
- Trying to fix CRUD Edit/Cancel (2025-10-16) — ae2e115 / https://github.com/pedjamusic/spatial-ring/commit/ae2e11549849db17a6d4ddeb57319ff8a8e70ad4
- Resource Manifest as central setting and starting point for generator (2025-10-16) — ab096a8 / https://github.com/pedjamusic/spatial-ring/commit/ab096a8438e8089d1389083435c0d82fb105ac2f
- Removed shadow from default form text input field(s) (2025-10-15) — 87114d2 / https://github.com/pedjamusic/spatial-ring/commit/87114d2af729bf9b79d0cb112f89054014cf4954
- Fixed dark styles, worked on flawed sidebar icons (2025-10-15) — 2afb625 / https://github.com/pedjamusic/spatial-ring/commit/2afb62558d8f8552aab921efca41e0ec1ebb3a17
- Fixed padding and gaps (2025-10-15) — 62d4fea / https://github.com/pedjamusic/spatial-ring/commit/62d4fea98c8296ad0e137243df2b5218f26e00f4
- Styled form and table (2025-10-15) — be7c464 / https://github.com/pedjamusic/spatial-ring/commit/be7c4642980594770cadfd9498fced8ed45d3a9d
- Removing dev borders and styling dashboard (2025-10-14) — 569318a / https://github.com/pedjamusic/spatial-ring/commit/569318afdf6d4769589fd93405e1b33e200fc945
- Corrected ColumnSetting button placement (2025-10-14) — b9e33af / https://github.com/pedjamusic/spatial-ring/commit/b9e33afdde2f686b115c65ab070801d678957bd4
- ColumnSettings and uiConfig rework (2025-10-14) — d470c53 / https://github.com/pedjamusic/spatial-ring/commit/d470c534250613371302dd30334592c01c8dfe85
- Semi-working table columns hidding (2025-10-11) — 3256165 / https://github.com/pedjamusic/spatial-ring/commit/325616531904340db6b02d7a25cbef44085056b4
- Colmn settings WIP, rework of uiConfig (2025-10-11) — f9c500e / https://github.com/pedjamusic/spatial-ring/commit/f9c500e81cf728f978c34bd81c69d4a6fbf1c866
- Dashboard semi-working, starting to fix uiConfig (2025-10-11) — 25d5995 / https://github.com/pedjamusic/spatial-ring/commit/25d59959170db70fff1ce25d49d3229227c08632
- Programatic navigation works. Including API script to generate nav items. (2025-10-10) — 2a3aab0 / https://github.com/pedjamusic/spatial-ring/commit/2a3aab08b0e16f290b2bb40548333e43775a38eb
- Styling sidebar, broke sidebar with unnecessary complication (2025-10-10) — cb55d82 / https://github.com/pedjamusic/spatial-ring/commit/cb55d82a81b644bd89e280fd5e3758089fec3bab
- Styling Login page, ModelForm and ModelTable, Popover stash (2025-10-04) — bd15fd8 / https://github.com/pedjamusic/spatial-ring/commit/bd15fd89854ea95c315d8189111c95c3e29286ed
- Reverting login validation from glitchy popover to inline (2025-10-01) — 37b46c2 / https://github.com/pedjamusic/spatial-ring/commit/37b46c2db61fcc4c8531cd9d13ac260e1d85b54b
- Popover validation on login page (2025-10-01) — 863ecc6 / https://github.com/pedjamusic/spatial-ring/commit/863ecc6012269c8413b279ad1a14110616757c2a
- Logout fixed, toast component working (2025-10-01) — 7056ec6 / https://github.com/pedjamusic/spatial-ring/commit/7056ec61c8dc4138c0a6a66e06a1884aec501eda

## 0.1.0 (20250930)

Highlights

- Project initialization, authentication and route refactor, Prisma library work and early CRUD/UI scaffolding.

Full list of commits (newest → oldest in this release)

- React Aria plus Tailwind CSS styling of Login.jsx (2025-09-30) — b1085a2 / https://github.com/pedjamusic/spatial-ring/commit/b1085a26ee1f6ada0a7941d2c79974016d52c243
- React Aria plus Tailwind CSS styling of Login.jsx (2025-09-29) — 81fcab1 / https://github.com/pedjamusic/spatial-ring/commit/81fcab10ec60cd7b31bbf35a040d4c4f3a1dd876
- Adding tests (2025-09-26) — bd9725c / https://github.com/pedjamusic/spatial-ring/commit/bd9725cfcbb2e773f17b9831ba96c351fc73e75f
- Renamed Locations>Warehouses. CRUD page table sort, hide, reorder (2025-09-25) — 2b846c8 / https://github.com/pedjamusic/spatial-ring/commit/2b846c87a4e765426ef3587033d8e2dcea39071c
- CRUD updates, Item List WIP (ModelTable.jsx) (2025-09-25) — 1151179 / https://github.com/pedjamusic/spatial-ring/commit/11511799e90c3f03f639afc3745f1330e11cb834
- Re-done API responses and login/logout (2025-09-24) — 773011e / https://github.com/pedjamusic/spatial-ring/commit/773011eaadc71481b80dce0110641787ea7b12fd
- Recovering from token refresh. Type Error plaguing (2025-09-24) — 59d40eb / https://github.com/pedjamusic/spatial-ring/commit/59d40eb3e18e9d24dab09d37be7a204ddec5c18d
- Reverting from fiasco (2025-09-24) — 2081b54 / https://github.com/pedjamusic/spatial-ring/commit/2081b540edc5b2aee45ab36e743c0a205d3f7405
- Saving before revert, due to fiasco with token refresh (2025-09-24) — eae6576 / https://github.com/pedjamusic/spatial-ring/commit/eae6576dc8d53246c92138cd6fedf6f0bbf98d99
- EventLocation model update and its CRUD (2025-09-22) — 488b5e1 / https://github.com/pedjamusic/spatial-ring/commit/488b5e173f2e41d5d264550bce766c01de9f49bc
- Generic Field Name Mapping and moved logging to useEffect (2025-09-19) — 4440258 / https://github.com/pedjamusic/spatial-ring/commit/444025865204576b205a483dd545834ead5d62e3
- Ruby on Rails scaffold equivalent (2025-09-18) — 3e0b38b / https://github.com/pedjamusic/spatial-ring/commit/3e0b38b226b9eedd0d1484b3f5905b9c33e73261
- ring & Prisma singleton lib (2025-09-16) — 584e8ce / https://github.com/pedjamusic/spatial-ring/commit/584e8cee3c706a9b96becaad55c34f0ec59a4faf
- Authentication, route refacto (2025-09-14) — 0fd655e / https://github.com/pedjamusic/spatial-ring/commit/0fd655e6c877deb50fe3a51cc48c7b72c6593739
- Initial push :) (2025-09-12) — 15c0ace / https://github.com/pedjamusic/spatial-ring/commit/15c0ace867fb5f1f5355ab3e0a661fb0d7928950
- Initial push (2025-09-12) — bca77e2 / https://github.com/pedjamusic/spatial-ring/commit/bca77e21fa8d1bf2e64341e579a075510b666dd7
