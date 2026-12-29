import express from 'express';
import prisma from '../lib/prisma.js';
import { overbookedAssetIds } from '../lib/availability.js';
import { DIRECTIONS, limitError, movedTotals, spreadChanges } from '../lib/checkout.js';
import { sumQuantities } from '../lib/coverage.js';
import { FieldError, parseOrReject, requiredInt } from '../lib/fields.js';
import { GEAR_WINDOW_SELECT, gearWindow } from '../lib/gearWindow.js';
import { planPullSheet } from '../lib/pullSheet.js';
import { lockEventLines } from '../lib/requirementLock.js';
import { ASSET_SUMMARY_SELECT, OLDEST_FIRST } from '../lib/selects.js';

// Mounted at /events/:eventId/pull-sheet, so the event id arrives in req.params.
const router = express.Router({ mergeParams: true });

const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;

const EVENT_NOT_FOUND = 'Event not found';
const NOT_RESERVED = 'This event reserves none of that asset';
const CHANGED_SINCE_SEEN = 'Someone else changed this count';

const MOVEMENT_SELECT = { type: true, quantity: true };

const LINE_SELECT = {
  id: true,
  quantity: true,
  notes: true,
  category: { select: { id: true, name: true } },
  asset: { select: ASSET_SUMMARY_SELECT },
  reservations: {
    select: {
      quantity: true,
      movements: { select: MOVEMENT_SELECT },
      asset: {
        select: {
          ...ASSET_SUMMARY_SELECT,
          shelf: true,
          categoryId: true,
          restingLocation: { select: { id: true, name: true, visitOrder: true } },
        },
      },
    },
    // Orders an item's substituteFor entries the same way on every print.
    orderBy: OLDEST_FIRST,
  },
};

// GET /api/events/:eventId/pull-sheet
// An event without dates still gets its sheet: only the over-booking check needs a window.
router.get('/', async (req, res) => {
  const { eventId } = req.params;
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: { ...GEAR_WINDOW_SELECT, requirements: { select: LINE_SELECT, orderBy: OLDEST_FIRST } },
  });
  if (!event) return res.status(HTTP_NOT_FOUND).json({ error: EVENT_NOT_FOUND });

  const lines = event.requirements;
  const window = gearWindow(event);
  const assetIds = [...new Set(lines.flatMap((line) => line.reservations.map((r) => r.asset.id)))];
  const [categories, overbooked] = await Promise.all([
    prisma.assetCategory.findMany({ select: { id: true, name: true, parentId: true } }),
    overbookedAssetIds(prisma, eventId, window, assetIds),
  ]);

  res.json({ ...planPullSheet({ lines, categories, overbooked }), hasGearWindow: window !== null });
});

function parseTick(body) {
  const { direction, quantity, seen } = body ?? {};
  if (!DIRECTIONS.includes(direction)) throw new FieldError(`Direction must be ${DIRECTIONS.join(' or ')}`);
  return { direction, quantity: requiredInt(quantity, 'Quantity', 0), seen: requiredInt(seen, 'Seen', 0) };
}

async function writeChange(tx, { reservationId, type, quantity }, { assetId, eventId, performedById }) {
  const where = { reservationId_type: { reservationId, type } };
  if (quantity === 0) return tx.movement.delete({ where });
  return tx.movement.upsert({
    where,
    create: { reservationId, type, quantity, assetId, eventId, performedById },
    update: { quantity, performedById, performedAt: new Date() },
  });
}

// PUT /api/events/:eventId/pull-sheet/:assetId
// Sets (not adds) the asset's event total for one direction. `seen` is the total the phone last showed.
router.put('/:assetId', async (req, res) => {
  const { eventId, assetId } = req.params;
  const tick = parseOrReject(res, () => parseTick(req.body));
  if (tick === null) return;
  const { direction, quantity, seen } = tick;

  // The line locks make two ticks on one event run one after the other, so `seen` is compared
  // with what the earlier one wrote.
  const outcome = await prisma.$transaction(async (tx) => {
    await lockEventLines(tx, eventId);
    const reservations = await tx.reservation.findMany({
      where: { assetId, requirement: { eventId } },
      select: { id: true, quantity: true, movements: { select: MOVEMENT_SELECT } },
      orderBy: OLDEST_FIRST,
    });
    if (reservations.length === 0) {
      const event = await tx.event.findUnique({ where: { id: eventId }, select: { id: true } });
      return { status: HTTP_NOT_FOUND, error: event ? NOT_RESERVED : EVENT_NOT_FOUND };
    }

    const reserved = sumQuantities(reservations);
    const totals = movedTotals(reservations);
    // Before the `seen` check: a retry whose first try succeeded must not be a conflict.
    if (totals[direction] === quantity) return { quantity: reserved, ...totals };
    if (totals[direction] !== seen) return { status: HTTP_CONFLICT, error: CHANGED_SINCE_SEEN };

    const next = { ...totals, [direction]: quantity };
    const error = limitError(next, reserved, direction);
    if (error) return { status: HTTP_CONFLICT, error };

    const author = { assetId, eventId, performedById: req.user.id };
    for (const change of spreadChanges(reservations, next)) await writeChange(tx, change, author);
    return { quantity: reserved, ...next };
  });

  if (outcome.error) return res.status(outcome.status).json({ error: outcome.error });
  res.json(outcome);
});

export default router;
