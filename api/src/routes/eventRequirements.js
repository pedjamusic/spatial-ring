import express from 'express';
import prisma from '../lib/prisma.js';
import { parseOrReject, requiredText } from '../lib/fields.js';
import { missingTargetError, parseLineChanges, parseNewLine } from '../lib/lineBody.js';
import { sumQuantities } from '../lib/coverage.js';
import { missingAccessories } from '../lib/accessories.js';
import { lockAssets, lockEventLines, lockRequirementLine } from '../lib/requirementLock.js';
import { releaseReservations } from '../lib/releaseReservations.js';
import { autoFillTargets, planAutoFill } from '../lib/autoFill.js';
import { availability, freeQuantities, overbookedAssets } from '../lib/availability.js';
import { GEAR_WINDOW_SELECT, gearWindow, NO_GEAR_WINDOW } from '../lib/gearWindow.js';
import { fittingAssetsWhere } from '../lib/assetFit.js';
import { ASSET_SUMMARY_SELECT, LINE_FIELDS_SELECT, OLDEST_FIRST } from '../lib/selects.js';

// Mounted at /events/:eventId/requirements, so the event id arrives in req.params.
const router = express.Router({ mergeParams: true });

const HTTP_CREATED = 201;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;

const PRISMA_FOREIGN_KEY_VIOLATION = 'P2003';

const EVENT_NOT_FOUND = 'Event not found';
const REQUIREMENT_NOT_FOUND = 'Requirement not found';
const KIT_NOT_FOUND = 'Kit not found';
const KIT_EMPTY = 'This kit is empty';
const SOURCE_EVENT_NOT_FOUND = 'Source event not found';
const SOURCE_EVENT_EMPTY = 'This event has no requirements to copy';
const SOURCE_IS_TARGET = "An event can't be copied into itself";
const DELETED_MEANWHILE = 'The event or the item was just deleted';

// One definition for every endpoint, so a line looks the same wherever it comes from.
const LINE_SELECT = {
  ...LINE_FIELDS_SELECT,
  eventId: true,
  reservations: {
    select: {
      assetId: true,
      quantity: true,
      asset: { select: ASSET_SUMMARY_SELECT },
      _count: { select: { movements: true } },
    },
    orderBy: OLDEST_FIRST,
  },
};

// The one place rows become lines, for every endpoint. At most one availability lookup per call.
async function toLines(event, rows) {
  const assetIds = [...new Set(rows.flatMap((row) => row.reservations.map((r) => r.assetId)))];
  const overbooked = await overbookedAssets(prisma, event.id, gearWindow(event), assetIds);
  return rows.map((row) => ({
    ...row,
    reservations: row.reservations.map(({ _count, ...r }) => ({
      ...r,
      // Removing unlinks the movements, so the page must ask first instead of offering Undo.
      ticked: _count.movements > 0,
      // Why it is short, said only where it matters: on an over-booked asset.
      notReturned: overbooked.get(r.assetId) ?? [],
    })),
    covered: sumQuantities(row.reservations),
    overbooked: row.reservations.some((r) => overbooked.has(r.assetId)),
  }));
}

// Loads the dates with the existence check, so no endpoint asks for the event twice.
function findEvent(eventId) {
  return prisma.event.findUnique({ where: { id: eventId }, select: { id: true, ...GEAR_WINDOW_SELECT } });
}

// The accessories the lines still need. Only rules of listed items are read, and the categories only
// when there is such a rule.
async function accessoriesFor(lines) {
  const assetIds = [...new Set(lines.map((line) => line.assetId).filter(Boolean))];
  const rules = await prisma.accessoryRule.findMany({
    where: { assetId: { in: assetIds } },
    select: {
      assetId: true,
      quantity: true,
      oncePerEvent: true,
      asset: { select: ASSET_SUMMARY_SELECT },
      accessory: { select: { ...ASSET_SUMMARY_SELECT, categoryId: true } },
    },
  });
  if (rules.length === 0) return [];
  const categories = await prisma.assetCategory.findMany({ select: { id: true, parentId: true } });
  return missingAccessories({ lines, rules, categories });
}

// What a copy takes from a kit or another event, in the source's order.
const COPIED_LINES = {
  select: { categoryId: true, assetId: true, quantity: true, notes: true },
  orderBy: OLDEST_FIRST,
};

// Adds the copies to the event and sends the response.
async function addLineCopies(res, eventId, lines) {
  // Rows of one createMany share a createdAt, which would leave the source's order to how ids are
  // generated. A millisecond apart, it is stored.
  const firstCreatedAt = Date.now();
  const data = lines.map((line, index) => ({ ...line, eventId, createdAt: new Date(firstCreatedAt + index) }));

  try {
    const { count } = await prisma.eventRequirement.createMany({ data });
    res.status(HTTP_CREATED).json({ added: count });
  } catch (error) {
    // Someone can delete the event or an item between the reads above and this insert.
    if (error.code !== PRISMA_FOREIGN_KEY_VIOLATION) throw error;
    res.status(HTTP_NOT_FOUND).json({ error: DELETED_MEANWHILE });
  }
}

// GET /api/events/:eventId/requirements
router.get('/', async (req, res) => {
  const { eventId } = req.params;
  const event = await findEvent(eventId);
  if (!event) return res.status(HTTP_NOT_FOUND).json({ error: EVENT_NOT_FOUND });

  const rows = await prisma.eventRequirement.findMany({
    where: { eventId },
    select: LINE_SELECT,
    orderBy: OLDEST_FIRST,
  });
  // hasGearWindow tells the web app whether reserving is possible, so it never re-implements gearWindow().
  const [data, accessories] = await Promise.all([toLines(event, rows), accessoriesFor(rows)]);
  res.json({ data, hasGearWindow: gearWindow(event) !== null, accessories });
});

// Requested asset first (an asset line's own asset), then the most free, then name, then id.
function compareCandidates(requestedAssetId) {
  return (a, b) => {
    if (a.id === requestedAssetId) return -1;
    if (b.id === requestedAssetId) return 1;
    return b.free - a.free || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  };
}

// GET /api/events/:eventId/requirements/:id/candidates
// Every asset that can fill the line, with how many more units can be reserved now. Assets with
// nothing free are included: the dropdown shows them disabled.
router.get('/:id/candidates', async (req, res) => {
  const { eventId, id } = req.params;
  const event = await findEvent(eventId);
  if (!event) return res.status(HTTP_NOT_FOUND).json({ error: EVENT_NOT_FOUND });

  const line = await prisma.eventRequirement.findFirst({
    where: { id, eventId },
    select: {
      categoryId: true,
      assetId: true,
      asset: { select: { categoryId: true } },
      reservations: { select: { assetId: true, quantity: true } },
    },
  });
  if (!line) return res.status(HTTP_NOT_FOUND).json({ error: REQUIREMENT_NOT_FOUND });

  const window = gearWindow(event);
  if (window === null) return res.status(HTTP_CONFLICT).json({ error: NO_GEAR_WINDOW });

  const categories = await prisma.assetCategory.findMany({ select: { id: true, parentId: true } });
  const assets = await prisma.asset.findMany({
    where: fittingAssetsWhere(line, categories),
    select: ASSET_SUMMARY_SELECT,
  });

  // No excludeEventId, exactly as the reservations PUT: this event's other lines count as taken.
  const byAsset = await availability(prisma, assets.map((a) => a.id), window);
  const heldByLine = new Map(line.reservations.map((r) => [r.assetId, r.quantity]));
  const data = assets
    // An item deleted since the read above is no longer a candidate.
    .filter((a) => byAsset.has(a.id))
    .map((a) => ({ ...a, ...byAsset.get(a.id), reserved: heldByLine.get(a.id) ?? 0 }))
    .sort(compareCandidates(line.assetId));
  res.json({ data });
});

// POST /api/events/:eventId/requirements
router.post('/', async (req, res) => {
  const { eventId } = req.params;
  const event = await findEvent(eventId);
  if (!event) return res.status(HTTP_NOT_FOUND).json({ error: EVENT_NOT_FOUND });

  const parsed = parseOrReject(res, () => parseNewLine(req.body));
  if (!parsed) return;
  const { categoryId, assetId, quantity, notes } = parsed;

  const targetError = await missingTargetError(parsed);
  if (targetError) return res.status(HTTP_BAD_REQUEST).json({ error: targetError });

  const row = await prisma.eventRequirement.create({
    data: { eventId, categoryId, assetId, quantity, notes },
    select: LINE_SELECT,
  });
  const [line] = await toLines(event, [row]);
  res.status(HTTP_CREATED).json(line);
});

// POST /api/events/:eventId/requirements/auto-fill
// Reserves free gear for every line that is still short, in one transaction. A line can end up
// partly filled. It only ever adds.
router.post('/auto-fill', async (req, res) => {
  const { eventId } = req.params;

  // Lock order: the event, its lines, then the assets (see requirementLock.js). Everything is read
  // after the lock that protects it.
  const outcome = await prisma.$transaction(async (tx) => {
    const lineIds = await lockEventLines(tx, eventId);
    const event = await tx.event.findUnique({
      where: { id: eventId },
      select: {
        ...GEAR_WINDOW_SELECT,
        // Only the locked lines: one added since the lock must not be filled.
        requirements: {
          where: { id: { in: lineIds } },
          select: {
            id: true,
            categoryId: true,
            assetId: true,
            quantity: true,
            reservations: { select: { assetId: true, quantity: true } },
          },
          orderBy: OLDEST_FIRST,
        },
      },
    });
    if (!event) return { status: HTTP_NOT_FOUND, error: EVENT_NOT_FOUND };
    const window = gearWindow(event);
    if (window === null) return { status: HTTP_CONFLICT, error: NO_GEAR_WINDOW };

    const lines = event.requirements;
    const categories = await tx.assetCategory.findMany({ select: { id: true, parentId: true } });
    const assetIds = await lockAssets(tx, autoFillTargets(lines, categories));
    const assets = await tx.asset.findMany({
      where: { id: { in: assetIds } },
      select: { id: true, name: true, categoryId: true, restingLocation: { select: { visitOrder: true } } },
    });
    // No excludeEventId, as in the reservations PUT: this event's other lines count as taken.
    const free = await freeQuantities(tx, assetIds, window);
    const { picks, linesShort } = planAutoFill({ lines, assets, categories, free });

    for (const { requirementId, assetId, quantity } of picks) {
      // createdById is set on create only: topping up keeps whoever first reserved it.
      await tx.reservation.upsert({
        where: { requirementId_assetId: { requirementId, assetId } },
        create: { requirementId, assetId, quantity, createdById: req.user.id },
        update: { quantity: { increment: quantity } },
      });
    }
    return { reserved: sumQuantities(picks), linesShort };
  });

  if (outcome.error) return res.status(outcome.status).json({ error: outcome.error });
  res.json(outcome);
});

// POST /api/events/:eventId/requirements/add-kit
// Copies the kit's lines, so changing the kit later leaves the event alone. It only adds: nothing is
// merged with existing lines and nothing is reserved.
router.post('/add-kit', async (req, res) => {
  const { eventId } = req.params;
  const event = await findEvent(eventId);
  if (!event) return res.status(HTTP_NOT_FOUND).json({ error: EVENT_NOT_FOUND });

  const kitId = parseOrReject(res, () => requiredText(req.body?.kitId, 'Kit'));
  if (!kitId) return;

  const kit = await prisma.kit.findUnique({ where: { id: kitId }, select: { lines: COPIED_LINES } });
  // A 400, not a 404: a reference in the body that doesn't exist is bad input.
  if (!kit) return res.status(HTTP_BAD_REQUEST).json({ error: KIT_NOT_FOUND });
  if (kit.lines.length === 0) return res.status(HTTP_CONFLICT).json({ error: KIT_EMPTY });

  await addLineCopies(res, eventId, kit.lines);
});

// GET /api/events/:eventId/requirements/copy-sources
// Every other event with something to copy, past or upcoming: newest first, undated last.
router.get('/copy-sources', async (req, res) => {
  const { eventId } = req.params;
  const event = await findEvent(eventId);
  if (!event) return res.status(HTTP_NOT_FOUND).json({ error: EVENT_NOT_FOUND });

  const sources = await prisma.event.findMany({
    where: { id: { not: eventId }, requirements: { some: {} } },
    select: { id: true, name: true, startsAt: true, _count: { select: { requirements: true } } },
    orderBy: [{ startsAt: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }],
  });
  res.json({ data: sources.map(({ _count, ...source }) => ({ ...source, lines: _count.requirements })) });
});

// POST /api/events/:eventId/requirements/copy-event
// Copies another event's lines, under the same rules as add-kit. Reservations stay with the source.
router.post('/copy-event', async (req, res) => {
  const { eventId } = req.params;
  const event = await findEvent(eventId);
  if (!event) return res.status(HTTP_NOT_FOUND).json({ error: EVENT_NOT_FOUND });

  const sourceEventId = parseOrReject(res, () => requiredText(req.body?.sourceEventId, 'Source event'));
  if (!sourceEventId) return;
  if (sourceEventId === eventId) return res.status(HTTP_BAD_REQUEST).json({ error: SOURCE_IS_TARGET });

  const source = await prisma.event.findUnique({
    where: { id: sourceEventId },
    select: { requirements: COPIED_LINES },
  });
  if (!source) return res.status(HTTP_BAD_REQUEST).json({ error: SOURCE_EVENT_NOT_FOUND });
  if (source.requirements.length === 0) return res.status(HTTP_CONFLICT).json({ error: SOURCE_EVENT_EMPTY });

  await addLineCopies(res, eventId, source.requirements);
});

// PUT /api/events/:eventId/requirements/:id
router.put('/:id', async (req, res) => {
  const { eventId, id } = req.params;
  const event = await findEvent(eventId);
  if (!event) return res.status(HTTP_NOT_FOUND).json({ error: EVENT_NOT_FOUND });

  const parsed = parseOrReject(res, () => parseLineChanges(req.body));
  if (!parsed) return;
  const { quantity, notes } = parsed;

  // Lock the line while comparing: a reservation added between the check and the update
  // would otherwise leave covered above quantity. The reservations PUT (eventReservations.js) takes
  // the same lock, line first and then the asset, so the two run one after the other.
  const outcome = await prisma.$transaction(async (tx) => {
    await lockRequirementLine(tx, eventId, id);
    const stored = await tx.eventRequirement.findFirst({ where: { id, eventId }, select: LINE_SELECT });
    if (!stored) return { status: HTTP_NOT_FOUND };

    const covered = sumQuantities(stored.reservations);
    if (quantity !== undefined && quantity < covered) return { status: HTTP_CONFLICT, covered };

    const row = await tx.eventRequirement.update({
      where: { id },
      data: { quantity, notes },
      select: LINE_SELECT,
    });
    return { row };
  });

  if (outcome.status === HTTP_NOT_FOUND) return res.status(HTTP_NOT_FOUND).json({ error: REQUIREMENT_NOT_FOUND });
  if (outcome.status === HTTP_CONFLICT) {
    return res.status(HTTP_CONFLICT).json({
      error: `${outcome.covered} already reserved; unreserve some before lowering the quantity`,
    });
  }
  const [line] = await toLines(event, [outcome.row]);
  res.json(line);
});

// DELETE /api/events/:eventId/requirements/:id
// Its reservations go with it (schema cascade). The line lock is the one a tick takes.
router.delete('/:id', async (req, res) => {
  const { eventId, id } = req.params;

  const outcome = await prisma.$transaction(async (tx) => {
    if (!(await lockRequirementLine(tx, eventId, id))) {
      return { status: HTTP_NOT_FOUND, error: REQUIREMENT_NOT_FOUND };
    }
    const error = await releaseReservations(tx, { requirementId: id });
    if (error) return { status: HTTP_CONFLICT, error };
    await tx.eventRequirement.delete({ where: { id } });
    return {};
  });

  if (outcome.error) return res.status(outcome.status).json({ error: outcome.error });
  res.status(HTTP_NO_CONTENT).send();
});

export default router;
