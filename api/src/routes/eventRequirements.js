import express from 'express';
import prisma from '../lib/prisma.js';
import { FieldError, optionalId, optionalInt, optionalText } from '../lib/fields.js';

// Mounted at /events/:eventId/requirements, so the event id arrives in req.params.
const router = express.Router({ mergeParams: true });

const HTTP_CREATED = 201;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;

const MIN_QUANTITY = 1;
const EVENT_NOT_FOUND = 'Event not found';
const REQUIREMENT_NOT_FOUND = 'Requirement not found';
const TARGET_REQUIRED_ERROR = 'Give exactly one of categoryId or assetId';
const TARGET_IMMUTABLE_ERROR = 'The category or asset of a requirement cannot be changed; delete the line and add a new one';

// One definition for every endpoint, so a line looks the same wherever it comes from.
// The reservation rows are only read to sum `covered`; toLine() drops them.
const LINE_SELECT = {
  id: true,
  eventId: true,
  categoryId: true,
  assetId: true,
  quantity: true,
  notes: true,
  createdAt: true,
  category: { select: { id: true, name: true } },
  asset: { select: { id: true, name: true, make: true, model: true } },
  reservations: { select: { quantity: true } },
};

function sumQuantities(reservations) {
  return reservations.reduce((sum, reservation) => sum + reservation.quantity, 0);
}

function toLine({ reservations, ...line }) {
  return { ...line, covered: sumQuantities(reservations) };
}

function requiredQuantity(value) {
  const quantity = optionalInt(value, 'Quantity');
  if (quantity === undefined || quantity < MIN_QUANTITY) {
    throw new FieldError(`Quantity must be a whole number of at least ${MIN_QUANTITY}`);
  }
  return quantity;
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

async function eventExists(eventId) {
  const event = await prisma.event.findUnique({ where: { id: eventId }, select: { id: true } });
  return event !== null;
}

// GET /api/events/:eventId/requirements
router.get('/', async (req, res) => {
  const { eventId } = req.params;
  if (!(await eventExists(eventId))) return res.status(HTTP_NOT_FOUND).json({ error: EVENT_NOT_FOUND });

  const rows = await prisma.eventRequirement.findMany({
    where: { eventId },
    select: LINE_SELECT,
    // id breaks ties between lines created in the same millisecond.
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  res.json({ data: rows.map(toLine) });
});

// POST /api/events/:eventId/requirements
router.post('/', async (req, res) => {
  const { eventId } = req.params;
  if (!(await eventExists(eventId))) return res.status(HTTP_NOT_FOUND).json({ error: EVENT_NOT_FOUND });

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
  res.status(HTTP_CREATED).json(toLine(row));
});

// PUT /api/events/:eventId/requirements/:id
router.put('/:id', async (req, res) => {
  const { eventId, id } = req.params;
  if (!(await eventExists(eventId))) return res.status(HTTP_NOT_FOUND).json({ error: EVENT_NOT_FOUND });

  const parsed = parseOrReject(res, req.body, { creating: false });
  if (!parsed) return;
  const { quantity, notes } = parsed;

  // Lock the line while comparing: a reservation added between the check and the update
  // would otherwise leave covered above quantity. TODO.md "Reservations API" must take the same lock.
  const outcome = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "EventRequirement" WHERE "id" = ${id} AND "eventId" = ${eventId} FOR UPDATE`;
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
  res.json(toLine(outcome.row));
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
