import { gearWindow, overlaps } from './gearWindow.js';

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
          select: { event: { select: { startsAt: true, endsAt: true, gearOutAt: true, gearBackAt: true } } },
        },
      },
    }),
  ]);

  // Overlap is decided here, not in SQL: Prisma can't express COALESCE plus one day, and one
  // definition of the window (gearWindow) matters more than pushing the filter into the query.
  const reserved = new Map();
  for (const r of reservations) {
    const other = gearWindow(r.requirement.event);
    // An event without a window blocks every window: blocking is the safe default.
    if (other !== null && !overlaps(window, other)) continue;
    reserved.set(r.assetId, (reserved.get(r.assetId) ?? 0) + r.quantity);
  }

  const free = new Map();
  for (const a of assets) {
    // Clamped at 0: an over-booked asset just has none free.
    const value = a.status === 'Maintenance' ? 0 : Math.max(0, a.quantity - (reserved.get(a.id) ?? 0));
    free.set(a.id, value);
  }
  return free;
}
