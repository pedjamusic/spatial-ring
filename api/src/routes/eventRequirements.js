import express from 'express';
import prisma from '../lib/prisma.js';
import { FieldError, optionalId, optionalText } from '../lib/fields.js';
import { MIN_QUANTITY, requiredQuantity, sumQuantities } from '../lib/coverage.js';
import { lockAssets, lockEventLines, lockRequirementLine } from '../lib/requirementLock.js';
import { autoFillTargets, planAutoFill } from '../lib/autoFill.js';
import { freeQuantities } from '../lib/availability.js';
import { GEAR_WINDOW_SELECT, gearWindow, NO_GEAR_WINDOW } from '../lib/gearWindow.js';
import { fittingAssetsWhere } from '../lib/assetFit.js';

// Mounted at /events/:eventId/requirements, so the event id arrives in req.params.
const router = express.Router({ mergeParams: true });

const HTTP_CREATED = 201;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;

const EVENT_NOT_FOUND = 'Event not found';
const REQUIREMENT_NOT_FOUND = 'Requirement not found';
const TARGET_REQUIRED_ERROR = 'Give exactly one of categoryId or assetId';
const TARGET_IMMUTABLE_ERROR = 'The category or asset of a requirement cannot be changed; delete the line and add a new one';

const ASSET_SUMMARY_SELECT = { id: true, name: true, make: true, model: true };

// id breaks ties between rows created in the same millisecond.
const OLDEST_FIRST = [{ createdAt: 'asc' }, { id: 'asc' }];

// One definition for every endpoint, so a line looks the same wherever it comes from.
const LINE_SELECT = {
  id: true,
  eventId: true,
  categoryId: true,
  assetId: true,
  quantity: true,
  notes: true,
  createdAt: true,
  category: { select: { id: true, name: true } },
  asset: { select: ASSET_SUMMARY_SELECT },
  reservations: {
    select: { assetId: true, quantity: true, asset: { select: ASSET_SUMMARY_SELECT } },
    orderBy: OLDEST_FIRST,
  },
};

// Ids of the assets this event holds in a larger quantity than is free for its window. Free is
// counted without this event (freeQuantities clamps at 0, so including it would hide an over-booking),
// and the event's holding is summed over all its lines: two lines of one show share the same units.
// Maintenance assets report 0 free, so any holding of one is flagged: intended.
async function overbookedAssetIds(eventId, window, assetIds) {
  const [held, free] = await Promise.all([
    prisma.reservation.groupBy({
      by: ['assetId'],
      where: { assetId: { in: assetIds }, requirement: { eventId } },
      _sum: { quantity: true },
    }),
    freeQuantities(prisma, assetIds, window, eventId),
  ]);
  return new Set(held.filter((h) => h._sum.quantity > free.get(h.assetId)).map((h) => h.assetId));
}

// The one place rows become lines, for every endpoint. One availability lookup per call, and none
// when there is nothing to check (no reservations, or an event without dates).
async function toLines(event, rows) {
  const window = gearWindow(event);
  const assetIds = [...new Set(rows.flatMap((row) => row.reservations.map((r) => r.assetId)))];
  const overbooked = window === null || assetIds.length === 0
    ? new Set()
    : await overbookedAssetIds(event.id, window, assetIds);
  return rows.map((row) => ({
    ...row,
    covered: sumQuantities(row.reservations),
    overbooked: row.reservations.some((r) => overbooked.has(r.assetId)),
  }));
}

// Boundary parser. Undefined keys mean "keep" on an update. The target (category or asset)
// can only be chosen when creating: the reservations are tied to it.
function parseRequirementBody(body, { creating }) {
  const input = body ?? {};
  const notes = optionalText(input.notes, 'Notes');

  if (!creating) {
    if (Object.hasOwn(input, 'categoryId') || Object.hasOwn(input, 'assetId')) {
      throw new FieldError(TARGET_IMMUTABLE_ERROR);
    }
    const quantity = input.quantity === undefined ? undefined : requiredQuantity(input.quantity);
    return { categoryId: undefined, assetId: undefined, quantity, notes };
  }

  // optionalId maps "" to null, so the form's empty "Select..." counts as absent.
  const categoryId = optionalId(input.categoryId, 'Category') ?? null;
  const assetId = optionalId(input.assetId, 'Asset') ?? null;
  if ((categoryId === null) === (assetId === null)) throw new FieldError(TARGET_REQUIRED_ERROR);
  return { categoryId, assetId, quantity: requiredQuantity(input.quantity), notes };
}

// Sends the 400 itself and returns null for bad input; anything else is a bug and propagates
// to the app error handler (500).
function parseOrReject(res, body, options) {
  try {
    return parseRequirementBody(body, options);
  } catch (error) {
    if (!(error instanceof FieldError)) throw error;
    res.status(HTTP_BAD_REQUEST).json({ error: error.message });
    return null;
  }
}

// Loads the dates with the existence check, so no endpoint asks for the event twice.
function findEvent(eventId) {
  return prisma.event.findUnique({ where: { id: eventId }, select: { id: true, ...GEAR_WINDOW_SELECT } });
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
  res.json({ data: await toLines(event, rows), hasGearWindow: gearWindow(event) !== null });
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
  const free = await freeQuantities(prisma, assets.map((a) => a.id), window);
  const heldByLine = new Map(line.reservations.map((r) => [r.assetId, r.quantity]));
  const data = assets
    .map((a) => ({ ...a, free: free.get(a.id), reserved: heldByLine.get(a.id) ?? 0 }))
    .sort(compareCandidates(line.assetId));
  res.json({ data });
});

// POST /api/events/:eventId/requirements
router.post('/', async (req, res) => {
  const { eventId } = req.params;
  const event = await findEvent(eventId);
  if (!event) return res.status(HTTP_NOT_FOUND).json({ error: EVENT_NOT_FOUND });

  const parsed = parseOrReject(res, req.body, { creating: true });
  if (!parsed) return;
  const { categoryId, assetId, quantity, notes } = parsed;

  // Checked here so the client gets a 400, not a foreign-key error from Postgres.
  if (categoryId !== null) {
    const category = await prisma.assetCategory.findUnique({ where: { id: categoryId }, select: { id: true } });
    if (!category) return res.status(HTTP_BAD_REQUEST).json({ error: 'Category not found' });
  } else {
    const asset = await prisma.asset.findUnique({ where: { id: assetId }, select: { id: true } });
    if (!asset) return res.status(HTTP_BAD_REQUEST).json({ error: 'Asset not found' });
  }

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

// PUT /api/events/:eventId/requirements/:id
router.put('/:id', async (req, res) => {
  const { eventId, id } = req.params;
  const event = await findEvent(eventId);
  if (!event) return res.status(HTTP_NOT_FOUND).json({ error: EVENT_NOT_FOUND });

  const parsed = parseOrReject(res, req.body, { creating: false });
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
router.delete('/:id', async (req, res) => {
  const { eventId, id } = req.params;
  // deleteMany so the event scope and the delete are one statement; its reservations go with it (schema cascade).
  const { count } = await prisma.eventRequirement.deleteMany({ where: { id, eventId } });
  if (count === 0) return res.status(HTTP_NOT_FOUND).json({ error: REQUIREMENT_NOT_FOUND });
  res.status(HTTP_NO_CONTENT).send();
});

export default router;
