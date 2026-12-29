import { movedTotals } from './checkout.js';
import { MOVEMENT_SELECT } from './selects.js';

// Call before deleting reservations, directly or through their line or event, in the same
// transaction and after locking their lines, so no tick can land in between. Returns the 409
// message while any gear is still out. Otherwise unlinks their movements, which stay as history
// (the foreign key would refuse the delete), and returns null.
export async function releaseReservations(tx, where) {
  const reservations = await tx.reservation.findMany({
    where,
    select: { id: true, movements: { select: MOVEMENT_SELECT } },
  });
  const { out, back } = movedTotals(reservations);
  if (out > back) return `Still out: ${out - back}. Return the gear first.`;

  await tx.movement.updateMany({
    where: { reservationId: { in: reservations.map((r) => r.id) } },
    data: { reservationId: null },
  });
  return null;
}
