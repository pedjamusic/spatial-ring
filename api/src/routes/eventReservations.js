import express from 'express';
import prisma from '../lib/prisma.js';
import { parseOrReject } from '../lib/fields.js';
import { requiredQuantity, sumQuantities } from '../lib/coverage.js';
import { lockAsset, lockRequirementLine } from '../lib/requirementLock.js';
import { movedTotals } from '../lib/checkout.js';
import { releaseReservations } from '../lib/releaseReservations.js';
import { freeQuantities } from '../lib/availability.js';
import { GEAR_WINDOW_SELECT, gearWindow, NO_GEAR_WINDOW } from '../lib/gearWindow.js';
import { fittingAssetsWhere } from '../lib/assetFit.js';
import { ASSET_SUMMARY_SELECT, MOVEMENT_SELECT, OLDEST_FIRST } from '../lib/selects.js';

// Mounted at /events/:eventId/requirements/:requirementId/reservations, so both ids arrive in req.params.
const router = express.Router({ mergeParams: true });

const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;

const REQUIREMENT_NOT_FOUND = 'Requirement not found';
const RESERVATION_NOT_FOUND = 'Reservation not found';
const ASSET_NOT_FOUND = 'Asset not found';
const ASSET_DOES_NOT_FIT = 'That asset does not fit this requirement';

const RESERVATION_SELECT = {
  id: true,
  requirementId: true,
  assetId: true,
  quantity: true,
  createdById: true,
  createdAt: true,
  asset: { select: ASSET_SUMMARY_SELECT },
};

// GET /api/events/:eventId/requirements/:requirementId/reservations
router.get('/', async (req, res) => {
  const { eventId, requirementId } = req.params;
  const line = await prisma.eventRequirement.findFirst({ where: { id: requirementId, eventId }, select: { id: true } });
  if (!line) return res.status(HTTP_NOT_FOUND).json({ error: REQUIREMENT_NOT_FOUND });

  const rows = await prisma.reservation.findMany({
    where: { requirementId },
    select: RESERVATION_SELECT,
    orderBy: OLDEST_FIRST,
  });
  res.json({ data: rows });
});

// PUT /api/events/:eventId/requirements/:requirementId/reservations/:assetId
// Sets (not adds) how many of this asset the line holds.
router.put('/:assetId', async (req, res) => {
  const { eventId, requirementId, assetId } = req.params;
  // The body is only { quantity }.
  const quantity = parseOrReject(res, () => requiredQuantity((req.body ?? {}).quantity));
  if (quantity === null) return;

  // Lock order is fixed: line, then asset. The line lock keeps covered <= quantity (the requirements
  // PUT takes it too); the asset lock keeps reservations <= stock. Everything is read after both locks.
  const outcome = await prisma.$transaction(async (tx) => {
    if (!(await lockRequirementLine(tx, eventId, requirementId))) {
      return { status: HTTP_NOT_FOUND, error: REQUIREMENT_NOT_FOUND };
    }
    const line = await tx.eventRequirement.findUniqueOrThrow({
      where: { id: requirementId },
      select: {
        categoryId: true,
        assetId: true,
        quantity: true,
        asset: { select: { categoryId: true } },
        event: { select: GEAR_WINDOW_SELECT },
        reservations: { select: { assetId: true, quantity: true, movements: { select: MOVEMENT_SELECT } } },
      },
    });

    if (!(await lockAsset(tx, assetId))) return { status: HTTP_BAD_REQUEST, error: ASSET_NOT_FOUND };

    const window = gearWindow(line.event);
    if (window === null) return { status: HTTP_CONFLICT, error: NO_GEAR_WINDOW };

    const categories = await tx.assetCategory.findMany({ select: { id: true, parentId: true } });
    const fits = await tx.asset.findFirst({
      where: { AND: [{ id: assetId }, fittingAssetsWhere(line, categories)] },
      select: { id: true },
    });
    if (!fits) return { status: HTTP_BAD_REQUEST, error: ASSET_DOES_NOT_FIT };

    const others = line.reservations.filter((r) => r.assetId !== assetId);
    const stillShort = line.quantity - sumQuantities(others);
    if (quantity > stillShort) {
      return { status: HTTP_CONFLICT, error: `Only ${Math.max(0, stillShort)} still short on this requirement` };
    }

    const held = line.reservations.find((r) => r.assetId === assetId);
    // Holds when all of it is back too: the checklist relies on back <= out <= reserved.
    const out = held ? movedTotals([held]).out : 0;
    if (quantity < out) return { status: HTTP_CONFLICT, error: `${out} went out, so no fewer can be reserved` };

    // No excludeEventId: this event's other lines must count, or two lines could hold the same unit.
    const free = (await freeQuantities(tx, [assetId], window)).get(assetId) ?? 0;
    const current = held?.quantity ?? 0;
    if (quantity > free + current) return { status: HTTP_CONFLICT, error: `Only ${free + current} free for this asset` };

    // createdById is set on create only: an update keeps whoever first reserved it.
    const row = await tx.reservation.upsert({
      where: { requirementId_assetId: { requirementId, assetId } },
      create: { requirementId, assetId, quantity, createdById: req.user.id },
      update: { quantity },
      select: RESERVATION_SELECT,
    });
    return { row, covered: sumQuantities(others) + quantity };
  });

  if (outcome.error) return res.status(outcome.status).json({ error: outcome.error });
  res.json({ ...outcome.row, covered: outcome.covered });
});

// DELETE /api/events/:eventId/requirements/:requirementId/reservations/:assetId
// The line lock is the one a tick takes, so gear can't go out between the check and the delete.
router.delete('/:assetId', async (req, res) => {
  const { eventId, requirementId, assetId } = req.params;
  const notFound = { status: HTTP_NOT_FOUND, error: RESERVATION_NOT_FOUND };

  const outcome = await prisma.$transaction(async (tx) => {
    if (!(await lockRequirementLine(tx, eventId, requirementId))) return notFound;
    const where = { requirementId, assetId };
    const error = await releaseReservations(tx, where);
    if (error) return { status: HTTP_CONFLICT, error };
    const { count } = await tx.reservation.deleteMany({ where });
    return count === 0 ? notFound : {};
  });

  if (outcome.error) return res.status(outcome.status).json({ error: outcome.error });
  res.status(HTTP_NO_CONTENT).send();
});

export default router;
