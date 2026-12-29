import express from 'express';
import prisma from '../lib/prisma.js';
import { paginateQuery, paginateResponse } from '../lib/pagination.js';
import { FieldError, optionalDate, optionalId, optionalInt } from '../lib/fields.js';

const router = express.Router();
const BAD_REQUEST = 400;
const CONFLICT = 409;
const PERFORMED_AT_EMPTY_ERROR = "Performed at can't be empty";
const CHECKLIST_OWNED_ERROR = "This movement belongs to an event's checklist. Change it there.";

// A linked row is what the checklist counts, so only the checklist may change it. No lock: this
// route can't link a movement, so one seen as unlinked stays unlinked.
async function belongsToChecklist(id) {
  const movement = await prisma.movement.findUnique({ where: { id }, select: { reservationId: true } });
  return Boolean(movement?.reservationId);
}

// performedById is not read from the body: the author is set by POST and never changes.
function parseMovementFields(body) {
  return {
    eventId: optionalId(body.eventId, 'Event'),
    quantity: optionalInt(body.quantity, 'Quantity'),
    performedAt: optionalDate(body.performedAt, 'Performed at'),
    expectedReturnAt: optionalDate(body.expectedReturnAt, 'Expected return'),
  };
}

// GET /api/movements
router.get('/', async (req, res) => {
  try {
    const { skip, take, page, limit, search } = paginateQuery(req);
    const where = search
      ? { notes: { contains: search, mode: 'insensitive' } }
      : {};

    const [data, total] = await Promise.all([
      prisma.movement.findMany({
        where,
        skip,
        take,
        include: { asset: true, event: true, performedBy: { select: { id: true, name: true } } },
        orderBy: { performedAt: 'desc' },
      }),
      prisma.movement.count({ where }),
    ]);
    res.json(paginateResponse(data, total, { page, limit }))
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch movements' })
  }
})

// GET /api/movements/:id
router.get('/:id', async (req, res) => {
  try {
    const movement = await prisma.movement.findUnique({
      where: { id: req.params.id },
      include: { asset: true, event: true, performedBy: { select: { id: true, name: true } } }
    });
    if (!movement) return res.status(404).json({ error: 'Movement not found' });
    res.json(movement)
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch movement' })
  }
})

// POST /api/movements
router.post('/', async (req, res) => {
  try {
    const { assetId, type, locationId, notes } = req.body
    const { performedAt, ...fields } = parseMovementFields(req.body)
    const movement = await prisma.movement.create({
      // A blank performedAt (null) falls back to the column default, now().
      data: { assetId, type, locationId, notes, ...fields, performedAt: performedAt ?? undefined, performedById: req.user.id }
    })
    res.status(201).json(movement)
  } catch (error) {
    if (error instanceof FieldError) return res.status(BAD_REQUEST).json({ error: error.message })
    res.status(400).json({ error: 'Failed to create movement' })
  }
})

// PUT /api/movements/:id
router.put('/:id', async (req, res) => {
  try {
    if (await belongsToChecklist(req.params.id)) return res.status(CONFLICT).json({ error: CHECKLIST_OWNED_ERROR })
    const { assetId, type, locationId, notes } = req.body
    const fields = parseMovementFields(req.body)
    // The column is non-null, so a cleared date input can't mean "no date" here.
    if (fields.performedAt === null) return res.status(BAD_REQUEST).json({ error: PERFORMED_AT_EMPTY_ERROR })
    const movement = await prisma.movement.update({
      where: { id: req.params.id },
      data: { assetId, type, locationId, notes, ...fields }
    })
    res.json(movement)
  } catch (error) {
    if (error instanceof FieldError) return res.status(BAD_REQUEST).json({ error: error.message })
    res.status(400).json({ error: 'Failed to update movement' })
  }
})

// DELETE /api/movements/:id
router.delete('/:id', async (req, res) => {
  try {
    if (await belongsToChecklist(req.params.id)) return res.status(CONFLICT).json({ error: CHECKLIST_OWNED_ERROR })
    await prisma.movement.delete({
      where: { id: req.params.id }
    })
    res.status(204).send()
  } catch (error) {
    res.status(400).json({ error: 'Failed to delete movement' })
  }
})

export default router;
