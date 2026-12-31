# Event Planning — Design

Status: **partly built** (agreed 2026-12-06). Requirements, reservations, the event page,
auto-fill and the pull sheet are in, and so is milestone 2: kits, copying another event's requirements and
accessory rules. Of milestone 3 the check-out and return checklist, working offline and overdue-aware
availability are in. Milestone 4 is not started. Roadmap and progress live in
[`TODO.md`](../TODO.md#roadmap--event-planning); this file records the model and why it is shaped this way.

## Purpose

Spatial Ring is an inventory app built around events rather than stock levels. It answers one question:

> We have this event with these requirements. What do we need to pull to supply and support it, and do we have it?

The users are a theater and sound crew who work fast and on paper. The app has to save time, never cost it.

## Constraint: planning time vs crew time

| | Planning | Execution |
|---|---|---|
| Who | One planner, before the show | The whole crew, at load-out / load-in |
| Where | Desk: event page | Storage: printed pull sheet or phone checklist |
| Interaction | The app proposes, the planner fixes exceptions | Tick boxes only: no typing, no searching, no decisions |

Every shortfall is resolved during planning, so nothing on the execution screen needs a decision.

## Lifecycle

| Stage | Meaning | Model | Effect on availability |
|---|---|---|---|
| Needed | "This show needs 4 vocal mics" | `EventRequirement` | None |
| Reserved | Imminent, accounted for, set aside | `Reservation` | Unavailable to events whose gear window overlaps |
| Out | Physically on the truck | `Movement` check-out (`InUse`) | Reserved until the gear window ends. After that, what isn't ticked back blocks every later event |
| Back | Returned to its shelf | `Movement` return (`Stored`) | As reserved until the gear window ends |

## Model

New and changed fields only. Existing fields are unchanged.

```prisma
model Event {
  // When gear leaves and returns. Null falls back to startsAt / endsAt.
  gearOutAt    DateTime?
  gearBackAt   DateTime?
  requirements EventRequirement[]
}

model AssetCategory {
  // Tree: top levels for browsing and pull-sheet labels, lower levels for requirements.
  parentId String?
  parent   AssetCategory?  @relation("CategoryTree", fields: [parentId], references: [id])
  children AssetCategory[] @relation("CategoryTree")
  requirements EventRequirement[]
}

model Warehouse {
  // Route through the storages on the pull sheet: lower first.
  visitOrder Int @default(0)
}

model EventRequirement {
  id         String   @id @default(cuid())
  eventId    String
  event      Event    @relation(fields: [eventId], references: [id], onDelete: Cascade)
  // Exactly one of categoryId / assetId: CHECK constraint in the migration + route validation.
  categoryId String?
  category   AssetCategory? @relation(fields: [categoryId], references: [id])
  assetId    String?
  asset      Asset?   @relation(fields: [assetId], references: [id])
  quantity   Int
  notes      String?
  createdAt  DateTime @default(now())
  reservations Reservation[]

  @@index([eventId])
}

model Reservation {
  id            String   @id @default(cuid())
  requirementId String
  requirement   EventRequirement @relation(fields: [requirementId], references: [id], onDelete: Cascade)
  assetId       String   // always a concrete asset, even for a category requirement
  asset         Asset    @relation(fields: [assetId], references: [id])
  quantity      Int
  createdById   String
  createdBy     User     @relation(fields: [createdById], references: [id])
  createdAt     DateTime @default(now())
  movements     Movement[]

  @@index([assetId])
  @@index([requirementId])
}

// Check-out and return (milestone 3). InUse holds the total out, Stored the total back.
model Movement {
  reservationId String?
  reservation   Reservation? @relation(fields: [reservationId], references: [id], onDelete: Restrict)

  @@unique([reservationId, type])
}

// A reusable requirement list (agreed 2026-12-28).
model Kit {
  id        String    @id @default(cuid())
  name      String    @unique
  notes     String?
  createdAt DateTime  @default(now())
  lines     KitLine[]
}

model KitLine {
  id         String   @id @default(cuid())
  kitId      String
  kit        Kit      @relation(fields: [kitId], references: [id], onDelete: Cascade)
  // Exactly one of categoryId / assetId, as on EventRequirement.
  categoryId String?
  category   AssetCategory? @relation(fields: [categoryId], references: [id], onDelete: Restrict)
  assetId    String?
  asset      Asset?   @relation(fields: [assetId], references: [id], onDelete: Restrict)
  quantity   Int
  notes      String?
  createdAt  DateTime @default(now())

  @@index([kitId])
}

// What an item brings with it (agreed 2026-12-29): each truss needs 4 couplers.
model AccessoryRule {
  id           String   @id @default(cuid())
  assetId      String
  asset        Asset    @relation("AccessoryRuleItem", fields: [assetId], references: [id], onDelete: Cascade)
  accessoryId  String
  accessory    Asset    @relation("AccessoryRuleAccessory", fields: [accessoryId], references: [id], onDelete: Restrict)
  quantity     Int
  oncePerEvent Boolean  @default(false)
  createdAt    DateTime @default(now())

  @@unique([assetId, accessoryId])
  @@index([accessoryId])
}
```

`Asset`, `AssetCategory` and `User` gain the matching back-relations.

### Why it is shaped this way

- **One gear window per event.** A reservation has no dates of its own; it uses its event's window. If the
  show moves, its reservations move with it, and any new clash shows up immediately.
- **Reservation → requirement, not → event.** A substitute keeps its link to the need it fills, so the
  pull sheet can show "Beta 58 (for SM58)".
- **Category tree, not tags.** Each item has one place on the shelf and on the sheet, which keeps auto-fill
  and grouping unambiguous. The table has a few dozen rows, so subtrees are walked in JS. Prisma can't
  express recursive CTEs.
- **Two kinds of interchangeability.** Identical units are one asset with `quantity` (40× 10m XLR).
  Different items that do the same job share a category (SM58, Beta 58 → "Vocal dynamic").
- **A kit line is its own table, not a requirement without an event.** Every reservation and availability
  query relies on a requirement having an event; a nullable one would weaken all of them.
- **An accessory rule names specific items, not categories.** `quantity` is per piece of the item (4 couplers
  for each truss), or with `oncePerEvent` the whole amount however many pieces there are (1 cable crate for
  the floor).

## Rules

**Gear window.** `[gearOutAt ?? startsAt, gearBackAt ?? endsAt + 1 day)`, half-open. Show dates are whole days
(a date-only show is stored at the start of its last day), so the fallback end is a day later; a planner sets
"Gear back" when gear stays out overnight. An event without both ends of a window can
hold requirements but not reservations; reserve and auto-fill stay disabled until it has dates.

**Availability** of asset X for window [a, b]:

```
X.quantity
  − Σ reservations on X from other events whose window overlaps [a, b]   (other.start < b AND other.end > a)
  − Σ (out − back) on X from other events that are overdue               (other.end <= now AND a >= other.end)
  − all of it, if X.status = Maintenance
```

The sum is deliberately cautious: two non-overlapping reservations inside the window both count. Exact
peak-concurrency can replace it later behind the same function.

**Overdue gear.** Gear that went out and was not ticked back counts as taken once its event's gear window is over.
It is worked out on every load from the checklist's movements.
- It blocks every window that starts after that event's window. It never blocks an earlier one, and a running
  event blocks only its own window.
- It lasts until someone ticks it back, on that event's checklist.
- Ticks can arrive late. Gear may show as taken for a while, and frees itself when the tick arrives.
- Lost gear stays out too. Tick it back, then lower the item's stock. Lowering only the stock subtracts it twice.
- Gear that goes straight to another show stays out for the first event until ticked back. The app doesn't
  guess which units moved.
- Reservations already made on later events stay. They turn overbooked when too little is left.
- The event page says why, as in "4 not ticked back from Summer Fest". The Reserve menu shows it under every
  item with overdue gear. An overbooked line shows it under the reservation it concerns. There the event name
  is a link to that event's checklist, where the gear can be ticked back.

**Line status.** covered = Σ its reservations. Green when covered = quantity, amber when partly covered,
red when nothing is covered, or when a date change or overdue gear has pushed reservations past availability
(overbooked).

**"Free right now"** on the asset list is the same calculation for this instant. An event whose dates were
removed still holds its reservations and blocks every window, so its gear shows as unavailable until it gets
dates or the reservations are removed.

**Concurrency.** Reserving runs in one transaction that locks the requirement line, then the asset row
(`SELECT … FOR UPDATE`), and only then checks and writes. The line lock keeps `covered` at or below the line's
quantity; the asset lock keeps reservations at or below stock. Always line first, then asset: anything that
takes both in the other order can deadlock against a reservation. Auto-fill takes many at once: the event row
(shared, so deleting the event waits), then all its lines, then all the assets it could use, each in id order.

**Substitutes.** These are the other items in the same category. They are not a separate table.
- On a category line, the dropdown lists every item in the category and below it, with its free quantity.
  One click reserves `min(still short, free)`.
- On a specific-asset line that is short, the dropdown offers items from that asset's own category.

**Auto-fill.** One button fills every short line from available gear. It only adds: existing reservations stay.
- Narrowest line first: asset lines, then categories from the smallest subtree up, oldest first among equals.
  Otherwise a broad line could take the only gear a narrower one can use.
- A category line tops up what it already holds, then prefers the fewest separate items (largest free quantity
  first), with storage `visitOrder` as the tie-break. Everything in the category counts as interchangeable.
- An asset line fills only from that asset; a substitute is the planner's choice.

**Pull sheet.** Printed A4 (`@media print`). Grouped by storage (`visitOrder`), then shelf in natural order
(`B2` before `B10`). Each row: out box, quantity, item, shelf, department (top-level category), back box.
Storages with nothing reserved are omitted. An item reserved by several lines is one row with the total.
Items with a storage but no shelf come last in that storage; items with no storage go into an "Unknown
location" group at the end. Unfilled lines are listed after that as "source / hire". Overbooked items are
named in a warning at the top. Location means the item's home
(`restingLocation`): the checklist doesn't record where returned gear is put.

**Checklist.** The pull sheet for a phone (`/admin/events/:id/checklist`), with a Load-out and a Load-in tab.
Rows are grouped and ordered as on the sheet, and one tap on a row ticks all units of that item.
- **It opens on Load-in** as soon as anything is back or nothing is still to go out, otherwise on Load-out.
  It doesn't switch tabs by itself.
- **A partly ticked row** reads "2 of 4", and a tap ticks the rest. A tap on a full row unticks it.
- **A ± button saves part of a row** (3 of 4 mics) on rows with more than one unit. It opens a counter that starts
  at the stored count, or at all of them if that is none. Load-out can't go below what is already back, and
  Load-in can't go above what is out. Save closes it at once.
- **Load-in lists only what went out**, and says how many items were never ticked out.
- **A tick is saved on the phone first, then sent** (`checklistQueue.js`), one at a time. The row counts as ticked
  at once and shows "Saving…", or "Waiting" when it could not be sent. Load-in lists gear whose load-out tick still
  waits. Ticks survive a reload, and are sent again on a new tick, when the connection or the page comes back, and
  every 30 seconds while the page is on screen.
- **Another phone's count is never overwritten unseen.** The tick that lost shows "Not saved" next to the stored
  count, also after a reload. Tap the row to try again, or save the right number with ±.
- **The phone keeps the last pull sheet** of each event it opened and shows it when the server doesn't answer, with
  "list from" and its time. It is dropped 30 days after its last load, unless ticks are still on it.
- **Other phones' ticks arrive** on a tab change, on returning to the page and after a refused tick.
- **An expired login keeps the list open** when the phone has a saved one. Ticking goes on, and a bar at the bottom
  says "Log in to send 5 ticks". After the login the page returns and sends them. Ticks are recorded under whoever
  is logged in when they are sent. Every other page still goes to the login page.
- **Every other page shows and sends what is left**, of all events. A notice at the top names the event and says
  "3 ticks to send" or "1 tick not saved", with a button to its checklist, or to the login when that has expired.
  Once all is sent it says "Nothing left to send" until the next page, so the page doesn't move. Ticks are sent when
  the app opens or comes back on screen, when the signal returns and every 30 seconds.
- **The app itself opens without signal** from a copy saved on the phone (see [DEPLOY.md](DEPLOY.md), "Saved Copy on
  Phones"). It needs one opening with signal first. Checklists that phone has opened before work; other pages open
  but can't load their data.
- **Limits.** An event this phone never opened needs signal. iPhone Safari deletes saved ticks and lists after 7 days
  of use without opening the app, unless it is on the Home Screen.

**Kits.** A kit is a named list of lines like an event's, e.g. "Small stage floor": 17 full floor pieces,
1 half piece, 1 cable crate.
- **Applying a kit copies its lines.** Changing the kit later never changes an event already planned.
- **Lines are added, not merged.** An event that lists 4 truss and gets a kit with 8 has both lines; the pull
  sheet totals what is reserved.
- **Applying reserves nothing**, so it also works on an event without dates. Auto-fill does the reserving.
- An asset or category used in a kit can't be deleted until its line is removed.

**Copying another event.** The same rules as applying a kit: lines are copied, added and never merged, and the
source's reservations stay with the source.
- **Any other event with lines can be the source**, past or upcoming: two shows still ahead can need the same gear.
- The event page offers kits and events in one searchable "Add from" menu, events newest first, undated last.

**Accessory rules.** The event page lists what the listed gear still needs ("Also needed: 24 × Coupler, for
Truss") with an Add button. Nothing is added by itself, nothing is removed or lowered, and nothing is stored:
it is worked out on every load (`lib/accessories.js`).
- **Needed** is, for each accessory, Σ (listed quantity of an item × its per-piece rule) plus the largest
  matching once-per-event amount. Full and half floor pieces that both bring the crate bring one, not two.
  Two unrelated items that share a once-per-event accessory also get the larger amount, not the sum.
- **Only specific-item lines trigger rules.** A category line never does, because it doesn't say which item
  is coming.
- **Already on the list** is the accessory's own lines plus every category line whose subtree holds the
  accessory's category, so "10 of any DMX cable" covers a DMX cable. Each unit of a category line
  counts once: 10 cables cover ten of two suggested cable types together, not ten of each. The narrowest
  category is used first, and accessories take their share in name order.
- **Shown is needed − already on the list**, when above zero. Add creates a new line with that amount. A
  raised quantity offers the difference; a lowered or deleted line leaves the accessory lines alone.
- An accessory's own rules apply once it is listed.
- A suggestion can't be dismissed. It goes when the list covers it or the rule is removed.

## Requirements API

Nested under the event in `api/src/routes/eventRequirements.js`. Every response line carries `covered`
(Σ its reservations), `reservations` (asset, quantity and `ticked`: moved on the checklist; oldest first) and
`overbooked`. The event page turns these into the line's colour. It calls a category line "Any item of a
kind" and an asset line "One specific item", because "category" read as adding the whole category to the event.

| Method | Path | Body | Success | Errors |
|---|---|---|---|---|
| GET | `/api/events/:eventId/requirements` | – | 200 `{ data: [line], hasGearWindow, accessories }`, lines oldest first; `accessories` is `[{ asset, quantity, neededFor }]` by name, `asset` and each of `neededFor` as `{ id, name, make, model }` | 404 event |
| GET | `…/requirements/:id/candidates` | – | 200 `{ data: [{ id, name, make, model, free, reserved, notReturned }] }` | 404, 409 no gear window |
| POST | `…/requirements` | `{ categoryId \| assetId, quantity, notes? }` | 201 line | 400, 404 event |
| POST | `…/requirements/auto-fill` | – | 200 `{ reserved, linesShort }`: units added, lines still short | 404 event, 409 no gear window |
| POST | `…/requirements/add-kit` | `{ kitId }` | 201 `{ added }`: the kit's lines copied, in its order | 400 no or unknown kit, 404 event, 409 empty kit |
| GET | `…/requirements/copy-sources` | – | 200 `{ data: [{ id, name, startsAt, lines }] }`: the other events with lines, and how many | 404 event |
| POST | `…/requirements/copy-event` | `{ sourceEventId }` | 201 `{ added }`: the source's lines copied, in its order | 400 no or unknown source, or the event itself, 404 event, 409 source without lines |
| PUT | `…/requirements/:id` | `{ quantity?, notes? }` | 200 line | 400, 404, 409 |
| DELETE | `…/requirements/:id` | – | 204 (its reservations go too) | 404, 409 still out |
| GET | `/api/events/:eventId/pull-sheet` | – | 200 `{ storages, shortages, hasGearWindow }`, grouped and in walking order; each item carries `out` and `back` (`eventPullSheet.js`) | 404 event |
| PUT | `/api/events/:eventId/pull-sheet/:assetId` | `{ direction: "out" \| "back", quantity, seen }` | 200 `{ quantity, out, back }`, `quantity` being what is reserved | 400, 404 event or nothing of that asset reserved, 409 |

- **The target can't be changed.** A PUT with `categoryId` or `assetId` is a 400: reservations fill that
  target, so switching it would leave them filling the wrong need. Delete the line and add a new one.
- **Quantity can't drop below `covered`** (409): unreserve first.
- **`overbooked` is judged per event, not per line:** the event's lines share the same units, so it compares
  everything the event holds of an asset with what is free without this event.
- **Candidates are every asset that fits the line**, the requested asset first, then the most free. Assets with
  none free are included so the dropdown can show them disabled. `free` is how many more can be reserved;
  `reserved` is what this line already holds. The fit rule is shared with the reservations PUT (`lib/assetFit.js`).
- **`notReturned` says which earlier events still have an item out:** `[{ event: { id, name }, quantity }]`,
  one entry per event, oldest reservation first. Candidates always carry it. A line's reservation carries it
  only when the item is overbooked for this event and has overdue gear. Otherwise it is `[]`.
- **Quantity isn't capped at stock.** A shortfall is a real state, shown as "source / hire".
- Duplicate targets on one event are allowed (different notes, e.g. band vs MC), and so is any category level.
- A referenced category or asset that doesn't exist is a 400, checked before the insert so the CHECK
  constraint and foreign keys never surface as raw database errors.

### Check-out and return

- **A PUT sets the asset's total for the event, it never adds.** Repeating one writes nothing and answers 200.
- **`seen` is the total the phone last showed.** If the stored total is neither that nor `quantity`, someone
  else changed it: 409, nothing written.
- **Limits (409):** out can't exceed what is reserved or drop below what is back; back can't exceed out.
- **Totals are spread over the asset's reservations, oldest first**, as at most one `InUse` and one `Stored`
  movement per reservation. Both are spread again on every change, because a reservation may have grown.
- Missing dates and overbooking don't block a tick, and `Asset.status` is never changed.
- **Gear that is out keeps its record.** Deleting a reservation, a requirement line or the event
  (`DELETE /api/events/:id`) is a 409, `Still out: n. Return the gear first.`, while any affected reservation
  has more out than back. Otherwise the movements lose their `reservationId` and stay as history, in the
  same transaction as the delete (`lib/releaseReservations.js`). The event delete locks the event row, then
  its lines.
- **A linked movement belongs to the checklist:** `PUT` and `DELETE /api/movements/:id` answer 409. Once the
  link is cleared it is ordinary history.

## Reservations API

Nested under the line in `api/src/routes/eventReservations.js`. One row per (line, asset), so the asset id
names the reservation.

| Method | Path | Body | Success | Errors |
|---|---|---|---|---|
| GET | `/api/events/:eventId/requirements/:requirementId/reservations` | – | 200 `{ data: [reservation] }` | 404 line |
| PUT | `…/reservations/:assetId` | `{ quantity }` | 200 reservation + the line's `covered` | 400, 404, 409 |
| DELETE | `…/reservations/:assetId` | – | 204 | 404, 409 still out |

- **PUT sets the count, it doesn't add to it.** A retried click converges instead of reserving twice.
- **The line is locked with the same statement the requirements PUT uses**, so a reservation and a quantity
  change on one line run one after the other. Then the asset row is locked (see Concurrency).
- **The asset must fit the line** (400): in the category's subtree on a category line; on an asset line, that
  asset or a substitute from its category's subtree.
- **The line can't be over-covered** (409): what the line's other assets cover plus the new quantity must not
  exceed the line's quantity.
- **Stock** (409): the new quantity must not exceed the asset's free count plus what this row already holds.
  Free is counted with this event's other lines included: two lines of one show can't hold the same unit.
- **An event without a gear window can't reserve** (409).
- **The count can't drop below what went out** (409), also after all of it is back, so back ≤ out ≤ reserved.
- **DELETE locks the line**, as a tick does, and refuses while gear is still out (see Check-out and return).

## Kits API

Kits in `api/src/routes/kits.js`, their lines in `api/src/routes/kitLines.js`. A line is parsed and checked by
the same code as a requirement line (`lib/lineBody.js`), so its target can't be changed here either.

| Method | Path | Body | Success | Errors |
|---|---|---|---|---|
| GET | `/api/kits` | – | 200 paged list, by name; `search` matches the name | – |
| GET | `/api/kits/:id` | – | 200 kit, without its lines | 404 |
| POST | `/api/kits` | `{ name, notes? }` | 201 kit | 400, 409 name taken |
| PUT | `/api/kits/:id` | `{ name?, notes? }` | 200 kit | 400, 404, 409 name taken |
| DELETE | `/api/kits/:id` | – | 204 (its lines go too) | 404 |
| GET | `/api/kits/:kitId/lines` | – | 200 `{ data: [line] }`, oldest first | 404 kit |
| POST | `…/lines` | `{ categoryId \| assetId, quantity, notes? }` | 201 line | 400, 404 kit |
| PUT | `…/lines/:id` | `{ quantity?, notes? }` | 200 line | 400, 404 |
| DELETE | `…/lines/:id` | – | 204 | 404 |

## Accessory rules API

In `api/src/routes/accessoryRules.js`. Every rule carries `asset` and `accessory` as `{ id, name }`. Rules are
edited on the generic Accessory Rules page.

| Method | Path | Body | Success | Errors |
|---|---|---|---|---|
| GET | `/api/accessoryRules` | – | 200 paged list, by item then accessory name; `search` matches either name | – |
| GET | `/api/accessoryRules/:id` | – | 200 rule | 404 |
| POST | `/api/accessoryRules` | `{ assetId, accessoryId, quantity, oncePerEvent? }` | 201 rule | 400, 409 pair has a rule |
| PUT | `/api/accessoryRules/:id` | `{ assetId?, accessoryId?, quantity?, oncePerEvent? }` | 200 rule | 400, 404, 409 pair has a rule |
| DELETE | `/api/accessoryRules/:id` | – | 204 | 404 |

- A 400 covers an invalid body, an unknown item or accessory, and an item named as its own accessory.
- Deleting an item deletes its own rules. An item that another rule names as the accessory can't be deleted
  until that rule is removed.

## Effect on existing code

- "Reserve" replaced the event "assign asset" flow and its three endpoints. From an event, only the
  checklist writes `InUse` movements; nothing sets `Asset.status`. Availability counts only movements linked
  to a reservation, and only for overdue gear.
- `InUse` movements from before the checklist stay as history. They have no `reservationId`, so the checklist
  doesn't count them.
- Requirements and reservations are edited from the event page through dedicated endpoints that validate.
  They get no generic CRUD routes and are hidden from the sidebar in `ui-configs.json`.
- `Asset.status` is a manual flag; only `Maintenance` affects availability.

## Suggestions (milestones 2 and 4)

Two separate problems:

1. **Which item does this phrase mean?** This is matching: simple type-ahead first (built), embeddings later.
2. **How many, and what comes with it?** Vectors can't answer this. The answers come from:
   - kits, written once by the planner
   - accessory rules (per wedge: 1 Speakon, 1 power cable) (built)
   - copying another event (built)
   - an AI draft built from the event description (wishful thinking, not planned)

The AI draft is constrained to existing categories and uses kits as examples. Its output is always a draft
for the planner to accept. It never reserves anything. Kits come before AI because there is no usage
history to learn from yet.

Item names are model numbers and abbreviations (`SM58`, `SM-58`, `QL1`). The type-ahead matches them in
the browser (`web/src/lib/matchesTyped.js`): it ignores spaces, punctuation, capitals and accents, and each
typed word must appear in the name or match the first letters of its words. `pg_trgm` was tried on 18 sample
names and dropped: it ranked SM57 above SM-58, tied 3-pin with 5-pin, and found no moving heads for `mh`.

## Out of scope

Tentative holds for unconfirmed shows, per-unit serial tracking, partial maintenance (1 of 10 broken),
hiring in from other companies, multiple gear windows per event.
