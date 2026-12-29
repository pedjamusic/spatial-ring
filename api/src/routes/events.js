import express from 'express';
import prisma from '../lib/prisma.js';
import { paginateQuery, paginateResponse } from '../lib/pagination.js';
import { FieldError, optionalDate } from '../lib/fields.js';
import { gearWindow } from '../lib/gearWindow.js';
import { releaseReservations } from '../lib/releaseReservations.js';
import { lockEventForDelete, lockEventLines } from '../lib/requirementLock.js';

const router = express.Router();
const BAD_REQUEST = 400;
const CONFLICT = 409;
const GEAR_WINDOW_ERROR = 'The gear window ends before it starts';
const EVENT_ORDER_ERROR = 'The event ends before it starts';

function parseEventDates(body) {
  return {
    startsAt: optionalDate(body.startsAt, 'Start'),
    endsAt: optionalDate(body.endsAt, 'End'),
    gearOutAt: optionalDate(body.gearOutAt, 'Gear out'),
    gearBackAt: optionalDate(body.gearBackAt, 'Gear back'),
  };
}

// Incoming values (undefined = keep) merged over the stored row, if any.
// Returns the error message for invalid dates, or null.
function eventDatesError(incoming, stored) {
  const pick = (key) => (incoming[key] !== undefined ? incoming[key] : stored?.[key] ?? null);
  const merged = {
    startsAt: pick('startsAt'),
    endsAt: pick('endsAt'),
    gearOutAt: pick('gearOutAt'),
    gearBackAt: pick('gearBackAt'),
  };
  // Checked on its own: the +1 day fallback would let a show end hours before it starts.
  if (merged.startsAt && merged.endsAt && merged.endsAt < merged.startsAt) return EVENT_ORDER_ERROR;
  const window = gearWindow(merged);
  if (window && window.end <= window.start) return GEAR_WINDOW_ERROR;
  return null;
}

function getScopeWhere(scope) {
  const now = new Date();
  if (scope === 'archived') {
    return {
      OR: [
        { endsAt: { lt: now } },
        { AND: [{ endsAt: null }, { startsAt: { lt: now } }] },
      ],
    };
  }
  if (scope === 'active') {
    return {
      OR: [
        { endsAt: { gte: now } }, // future + ongoing
        { AND: [{ endsAt: null }, { startsAt: { gte: now } }] }, // no end, upcoming
        { AND: [{ startsAt: null }, { endsAt: null }] }, // unscheduled events
      ],
    };
  }
  return {};
}

// GET /api/events
router.get('/', async (req, res) => {
  try {
    const { rangeStart, rangeEnd, scope } = req.query;

    // Calendar date-range mode: return all events in range (no pagination)
    if (rangeStart && rangeEnd) {
      const start = new Date(rangeStart);
      const end = new Date(rangeEnd);
      const data = await prisma.event.findMany({
        where: {
          AND: [
            { startsAt: { lte: end } },
            {
              OR: [
                { endsAt: { gte: start } },
                { endsAt: null, startsAt: { gte: start } },
              ],
            },
          ],
        },
        include: { location: { select: { name: true } } },
        orderBy: { startsAt: 'asc' },
      });
      return res.json({ data });
    }

    // Default paginated mode
    const { skip, take, page, limit, search } = paginateQuery(req);
    const searchWhere = search
      ? { name: { contains: search, mode: 'insensitive' } }
      : {};
    const scopeWhere = getScopeWhere(scope);
    const where = {
      AND: [searchWhere, scopeWhere],
    };

    const [data, total] = await Promise.all([
      prisma.event.findMany({
        where,
        skip,
        take,
        include: { location: { select: { name: true } } },
        // id breaks ties: events can share a start time, and an unstable order could skip one between pages.
        orderBy: [{ startsAt: 'asc' }, { id: 'asc' }]
      }),
      prisma.event.count({ where }),
    ]);
    res.json(paginateResponse(data, total, { page, limit }))
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch events' })
  }
})

// GET /api/events/:id
router.get('/:id', async (req, res) => {
  try {
    const event = await prisma.event.findUnique({
      where: { id: req.params.id },
      include: { location: { select: { name: true } } },
    });
    if (!event) return res.status(404).json({ error: 'Event not found' });
    res.json(event);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch event' });
  }
});

// POST /api/events
router.post('/', async (req, res) => {
  try {
    const { name, locationId, notes } = req.body
    const dates = parseEventDates(req.body)
    const datesError = eventDatesError(dates, null)
    if (datesError) return res.status(BAD_REQUEST).json({ error: datesError })
    const event = await prisma.event.create({
      data: { name, locationId, ...dates, notes }
    })
    res.status(201).json(event)
  } catch (error) {
    if (error instanceof FieldError) return res.status(BAD_REQUEST).json({ error: error.message })
    res.status(400).json({ error: 'Failed to create event' })
  }
})

// PUT /api/events/:id
router.put('/:id', async (req, res) => {
  try {
    const { name, locationId, notes } = req.body
    const dates = parseEventDates(req.body)
    const stored = await prisma.event.findUnique({ where: { id: req.params.id } })
    if (!stored) return res.status(404).json({ error: 'Event not found' })
    const datesError = eventDatesError(dates, stored)
    if (datesError) return res.status(BAD_REQUEST).json({ error: datesError })
    const event = await prisma.event.update({
      where: { id: req.params.id },
      data: { name, locationId, ...dates, notes }
    })
    res.json(event)
  } catch (error) {
    if (error instanceof FieldError) return res.status(BAD_REQUEST).json({ error: error.message })
    res.status(400).json({ error: 'Failed to update event' })
  }
})

// DELETE /api/events/:id
router.delete('/:id', async (req, res) => {
  const { id } = req.params
  try {
    const stillOut = await prisma.$transaction(async (tx) => {
      // Event first, FOR UPDATE: it shuts out ticks and new lines and makes a second delete wait.
      // Then the lines, which also waits out a reservation change. What is out is read after both.
      await lockEventForDelete(tx, id)
      await lockEventLines(tx, id)
      const error = await releaseReservations(tx, { requirement: { eventId: id } })
      // An unknown id throws here, which answers 400 below.
      if (!error) await tx.event.delete({ where: { id } })
      return error
    })
    if (stillOut) return res.status(CONFLICT).json({ error: stillOut })
    res.status(204).send()
  } catch (error) {
    res.status(400).json({ error: 'Failed to delete event' })
  }
})

export default router;
