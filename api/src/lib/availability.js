import { movedTotals } from './checkout.js';
import { GEAR_WINDOW_SELECT, gearWindow, overlaps } from './gearWindow.js';
import { MOVEMENT_SELECT, OLDEST_FIRST } from './selects.js';

// Units one reservation takes from the asked window, and whether they count only because they are overdue.
function takenFrom(reservation, window, now) {
  const event = gearWindow(reservation.requirement.event);
  // An event without a window blocks every window: blocking is the safe default.
  if (event === null || overlaps(window, event)) return { units: reservation.quantity, overdue: false };
  // A running event's gear is still expected back in time, and gear that is late now was not
  // missing for a window before the event.
  if (event.end > now || window.start < event.end) return { units: 0, overdue: false };
  // Overdue. A return may only be waiting on a phone: the late tick frees the gear by itself.
  const { out, back } = movedTotals([reservation]);
  return { units: out - back, overdue: true };
}

// db is the prisma client or a transaction client (a later step calls this inside a transaction
// with the asset rows locked), so this file never imports prisma itself.
//
// Returns Map<assetId, { free, notReturned }> for the given window ({ start, end } from gearWindow()).
// notReturned says which earlier events still have the asset out: [{ event: { id, name }, quantity }],
// by their oldest reservation. Unknown asset ids are absent from the map.
export async function availability(db, assetIds, window, excludeEventId) {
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
          select: { event: { select: { id: true, name: true, ...GEAR_WINDOW_SELECT } } },
        },
        movements: { select: MOVEMENT_SELECT },
      },
      orderBy: OLDEST_FIRST,
    }),
  ]);

  // Overlap is decided here, not in SQL: Prisma can't express COALESCE plus one day, and one
  // definition of the window (gearWindow) matters more than pushing the filter into the query.
  const now = new Date();
  // Map<assetId, { units, late: Map<eventId, notReturned entry> }>
  const taken = new Map();
  for (const r of reservations) {
    const { units, overdue } = takenFrom(r, window, now);
    const total = taken.get(r.assetId) ?? { units: 0, late: new Map() };
    total.units += units;
    if (overdue && units > 0) {
      const { id, name } = r.requirement.event;
      const entry = total.late.get(id) ?? { event: { id, name }, quantity: 0 };
      entry.quantity += units;
      total.late.set(id, entry);
    }
    taken.set(r.assetId, total);
  }

  const result = new Map();
  for (const a of assets) {
    const total = taken.get(a.id);
    // Clamped at 0: an over-booked asset just has none free.
    const free = a.status === 'Maintenance' ? 0 : Math.max(0, a.quantity - (total?.units ?? 0));
    result.set(a.id, { free, notReturned: [...(total?.late.values() ?? [])] });
  }
  return result;
}

// availability() for callers that only need the counts: Map<assetId, free quantity>.
export async function freeQuantities(db, assetIds, window, excludeEventId) {
  const byAsset = await availability(db, assetIds, window, excludeEventId);
  return new Map([...byAsset].map(([id, { free }]) => [id, free]));
}

// The assets this event holds in a larger quantity than is free for its window, as
// Map<assetId, notReturned> (see availability()). Free is counted without this event (it is clamped at 0,
// so including it would hide an over-booking), and the event's holding is summed over all its lines:
// two lines of one show share the same units.
// Maintenance assets report 0 free, so any holding of one is flagged: intended.
// Empty without a lookup when there is nothing to check: no reservations, or an event without dates (null window).
export async function overbookedAssets(db, eventId, window, assetIds) {
  if (window === null || assetIds.length === 0) return new Map();

  const [held, byAsset] = await Promise.all([
    db.reservation.groupBy({
      by: ['assetId'],
      where: { assetId: { in: assetIds }, requirement: { eventId } },
      _sum: { quantity: true },
    }),
    availability(db, assetIds, window, eventId),
  ]);
  const overbooked = new Map();
  for (const { assetId, _sum } of held) {
    const item = byAsset.get(assetId);
    // No item: it was deleted between the two reads.
    if (item && _sum.quantity > item.free) overbooked.set(assetId, item.notReturned);
  }
  return overbooked;
}
