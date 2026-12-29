# Agent rules

Spatial Ring is an inventory management app: Express + Prisma + PostgreSQL API, React + Vite +
Tailwind v4 web app, npm workspaces (`api/`, `web/`; `mobile/` is an empty placeholder). Solo
developer, small team of end users.

## Commands

| Task | Command |
|---|---|
| API + web (dev) | `npm run dev` (or `dev:api` :3000, `dev:web` :5173) |
| API tests, one file | `npm run test --workspace=api -- --run test/assets.test.js` (all: `npm run test`) |
| Web tests, one file | `npm run test --workspace=web -- src/path/to/file.test.js` (all: `npm run test:web`) |
| Lint (web) | `npx eslint <changed files>` from `web/` (no npm script) |
| Build | `npm run build` |
| Prisma Studio / migrate / generate | `npm run db` / `db:migrate` / `db:generate` |
| Regenerate CRUD resources, add missing UI configs | `npm run scaffold` |

- API tests need the Docker Postgres and a separate `.env.test`. First time: `npm run test:setup --workspace=api`.
  A sandboxed run can fail with `P1001` while the container is healthy; rerun with host access.
- The test database is reset from `prisma/migrations` by `api/scripts/test-db.mjs`, which refuses any database
  whose name doesn't end in `_test` or that differs from `api/.env.test`. Agent runs need
  `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION` in `api/.env.test`, added by the user, never by an agent.
- Don't run `prettier --write` on whole files: it reformats untouched lines.
- In the shell, prefer `rg`, `fd` and `bat` over `grep`, `find` and `cat`.

## Workflow

- When asked for an opinion, discuss; don't change code or files.
- Put open choices on one question card, up to four, with a recommendation for each. No second card:
  take the recommended choice for anything left and say so.
- Work in small steps: short design in chat, wait for approval, then implement. Never build a
  whole feature in one go. Don't mix unrelated changes.
- State what you verified and what you assumed. Flag uncertainty. Revise conclusions when evidence disagrees.
- Keep tests, probes and builds few and small: see Testing.
- One task per session. When it is done, stop and give a prompt to paste into the next session. Never
  start or offer child sessions or session cards unless the user asks.
- When the user corrects the workflow, change it in this file, not only in memory, and say that their
  other projects may need the same change.
- If something in this file turns out wrong, fix it in the same change.

## Subagents

The session model is the supervisor and the reviewer: it designs with the user, hands fixes, tasks
and lookups to subagents, reviews every result by reading the diff, runs the focused check itself,
and sends back anything that is wrong, adds unrequested scope, or breaks the API/web boundary. Each
tool's own instructions say which model fills each role.

- Explorer: reads and searches, reports short conclusions. Never edits.
- Implementer: one small, specified task per dispatch: code, plus a test only where Testing earns one.
  Its brief names the one check it may run and repeats the laptop limits from Testing.

## Git and releasing

- `main` only receives work the user has confirmed with a manual test ("Pass"). Small change: work
  on `main`. Anything committed before "Pass" (phases, long or overnight sessions, a review PR) goes
  on a branch; open a PR only when asked.
- A task with several steps gets its own branch before the first commit. Each "Pass" commits there; it is
  merged into `main` after the last step.
- After "Pass", without asking again. When a task has several steps, a "Pass" on one commits that step;
  the list below runs once, after the last one:
  1. Mark the task done in `TODO.md`: keep the existing checkbox, effort tag (`⚡ quick`, `🟢 easy`,
     `🟡 medium`, `🔴 large`) and phrasing; no freeform status paragraphs.
  2. Version sync: `CHANGELOG.md` (dated version section, never `[Unreleased]`; narrative and
     implementation notes live here, never in `TODO.md`) and a patch bump of `version` in root, `api/`
     and `web/` `package.json` plus `package-lock.json`. Edits to docs or rules only get no version.
  3. Commit, merge the branch if there is one and delete it.
- Never rewrite the history of `main`.

## Code

- Comments say why it was done this way (the constraint, the tradeoff, the bug it avoids).
  A short note on what the code does is fine too; we forget.
- If a workaround needs a paragraph of comment, fix the code. If the cause is outside our code
  (library, browser, Docker), explain it in `docs/<topic>.md` and leave a one-line pointer.
- A seam left for later gets a one-line comment naming the `TODO.md` item that will use it. Don't build for it.
- Before writing a helper, search for an existing one. When you find the same logic in several
  places, extract it if your change touches those places; otherwise point it out.
- No magic numbers or hardcoded values: every number with a meaning gets a named constant;
  only 0 and 1 stay bare. API URLs go through `web/src/config.js`, never inline.
- Lint must not gain errors or warnings.
- No feature unless it is visible in the UI or testable in isolation.
- Validate input at trust boundaries (request bodies, uploads); never trust the client.

## Architecture

- API: flat `api/src/routes/*.js`, each exporting an Express router with standard CRUD. Shared Prisma
  client from `lib/prisma.js`. JWT via `middleware/auth.js` (`authenticateToken`). Public:
  `/auth/*`, `/api/meta/*`; everything else under `/api/*` is protected. Photo uploads go through
  `middleware/upload.js`.
- Schema at `api/prisma/schema.prisma`. A schema change needs a migration; never reset a non-test database.
- Web is metadata-driven: `GenericListPage.jsx` / `GenericFormPage.jsx` render `ModelTable.jsx` and
  `ModelForm.jsx` from `/api/meta/models/:name`. Field visibility, widgets (`textarea`, `photo`,
  `dateRangePicker`) and calendar views are configured in `web/public/meta/ui-configs.json`.
  Extend the generic pages and config; don't hand-build a one-off CRUD page.
- API calls only through `web/src/lib/api.js` (`resource(name)`).
- `npm run scaffold` regenerates `resources.json` from `api/config/resourceManifest.js`. In
  `ui-configs.json` it only adds missing models and never changes existing entries: configure new
  fields on an existing model there by hand.

## UI

- Use an existing component if one fits; a new one is a last resort.
- Use `react-aria-components` for interactive primitives. Errors surface as toasts via `lib/toast.js`,
  not inline blocks.
- Preline is a visual reference only: copy its Tailwind markup into our own components and wire the
  behaviour with `react-aria-components`. Don't install the `preline` package or use its `hs-*`
  classes and `data-hs-*` attributes; its JS would be a second behaviour layer working outside React.
  Copied snippets are our code and never update from Preline: to pick up a change, re-copy by hand.
- Don't restyle anything the task didn't ask for.
- Tailwind v4: no `tailwind.config.js`; the `@tailwindcss/vite` plugin handles it.
- Accessibility is first-class: keyboard navigation, screen readers, contrast.
- Events calendar colors are semantic: teal = start, blue = ongoing, amber = end.

## Testing

A probe is anything run to learn something: a database query, an API call, a browser check, a
temporary test or print.

- Proof is reading the code path, the running app and the user's manual test. Tests are a backstop, not
  the proof; green is not the goal.
- Question first: before a test or probe, say what it answers and which result would change the code.
  If none would, don't run it.
- Cheapest answer first: read the code, then earlier output, then a query on the dev database, then one
  test file, then one check in the running app.
- Smallest size that answers: few cases, and stop once it is answered. No sweeps over values or screen
  sizes nobody asked about, no reruns to feel sure or of something already measured.
- Run once: finish the related edits, then run the one test file that covers them and lint the changed
  files, once, on the final code. Docs, copy and styling need no tests. Save the output to a file and
  reread that. Don't rerun a check if nothing it covers changed. For before and after, save the output
  before the edit.
- The laptop overheats easily: one heavy process at a time, subagents included. No watch mode or loops.
  Use the dev server that is already running. Afterwards check that nothing you started is still
  running, and stop only what you started.
- Every API test run resets the one test database, so two at once delete each other's data and fail in
  ways that look real.
- Full suites (with `--maxWorkers 4`), whole-project lint, builds and long probes only when a focused
  check can't cover the risk (schema, dependencies, shared code used across the app). Say why and ask
  first, also before "Pass" and commits.
- A test must earn its place: add one only for logic that could break unnoticed (a formula, a rule, a
  branch), and name the bug it would catch. Small data, nothing another test already covers, nothing
  that restates the code or only checks the happy path. Break the code to prove a test only when you
  doubt it can fail.
- Never bend anything to get green: no weakened, skipped or deleted test, no mocking away the thing
  under test, no special case in the code for a test. When a test fails, first say whether the code or
  the test is wrong. Ask before changing what an existing test expects, unless the task changes it.
- Report exactly what ran and what it printed, failures included. If it didn't run, say so.
- Remove temporary probes and prints before asking for "Pass".
- API: Vitest + Supertest in `api/test/*.test.js`. Web: Vitest in `web/src/**/*.test.*`.
- jsdom has no layout: passing tests don't prove a CSS or layout change. Check it in the running
  app or say it's unverified.
