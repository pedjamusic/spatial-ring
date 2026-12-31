import { movedTotals } from './checkout.js';
import { GEAR_WINDOW_SELECT, gearWindow, overlaps } from './gearWindow.js';
import { MOVEMENT_SELECT } from './selects.js';

// Units one reservation takes from the asked window.
function takenFrom(reservation, window, now) {
  const event = gearWindow(reservation.requirement.event);
  // An event without a window blocks every window: blocking is the safe default.
  if (event === null || overlaps(window, event)) return reservation.quantity;
  // A running event's gear is still expected back in time, and gear that is late now was not
  // missing for a window before the event.
  if (event.end > now || window.start < event.end) return 0;
  // Overdue. A return may only be waiting on a phone: the late tick frees the gear by itself.
  const { out, back } = movedTotals([reservation]);
  return out - back;
}

// db is the prisma client or a transaction client (a later step calls this inside a transaction
// with the asset rows locked), so this file never imports prisma itself.
//
// Returns Map<assetId, free quantity> for the given window ({ start, end } from gearWindow()).
// Unknown asset ids are absent from the map.
export async function freeQuantities(db, assetIds, window, excludeEventId) {
  if (assetIds.length === 0) return new Map();

  // Prisma drops a filter whose value is undefined, so build the exclusion only when there is one:
  // an undefined excludeEventId must mean "exclude nothing".
  const requirement = excludeEventId === undefined ? {} : { eventId: { not: excludeEventId } };

  const [assets, reservations] = await Promise.all([
    db.asset.findMany({ where: { id: { in: assetIds } }, select: { id: true, quantity: true, status: true } }),
    db.reservation.findMany({
      where: { assetId: { in: assetIds }, requirement },
      select: {
        assetId: true,
        quantity: true,
        requirement: {
          select: { event: { select: GEAR_WINDOW_SELECT } },
        },
        movements: { select: MOVEMENT_SELECT },
      },
    }),
  ]);

  // Overlap is decided here, not in SQL: Prisma can't express COALESCE plus one day, and one
  // definition of the window (gearWindow) matters more than pushing the filter into the query.
  const now = new Date();
  const reserved = new Map();
  for (const r of reservations) {
    reserved.set(r.assetId, (reserved.get(r.assetId) ?? 0) + takenFrom(r, window, now));
  }

  const free = new Map();
  for (const a of assets) {
    // Clamped at 0: an over-booked asset just has none free.
    const value = a.status === 'Maintenance' ? 0 : Math.max(0, a.quantity - (reserved.get(a.id) ?? 0));
    free.set(a.id, value);
  }
  return free;
}

// Ids of the assets this event holds in a larger quantity than is free for its window. Free is
// counted without this event (freeQuantities clamps at 0, so including it would hide an over-booking),
// and the event's holding is summed over all its lines: two lines of one show share the same units.
// Maintenance assets report 0 free, so any holding of one is flagged: intended.
// Empty without a lookup when there is nothing to check: no reservations, or an event without dates (null window).
export async function overbookedAssetIds(db, eventId, window, assetIds) {
  if (window === null || assetIds.length === 0) return new Set();

  const [held, free] = await Promise.all([
    db.reservation.groupBy({
      by: ['assetId'],
      where: { assetId: { in: assetIds }, requirement: { eventId } },
      _sum: { quantity: true },
    }),
    freeQuantities(db, assetIds, window, eventId),
  ]);
  return new Set(held.filter((h) => h._sum.quantity > free.get(h.assetId)).map((h) => h.assetId));
}
