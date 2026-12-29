// Check-out and return counts (docs/EVENT-PLANNING.md). Pure: the route reads and writes.
// A reservation is [{ id, quantity, movements: [{ type, quantity }] }]: at most one movement per type.

const MOVEMENT_TYPE = { out: 'InUse', back: 'Stored' };

export const DIRECTIONS = Object.keys(MOVEMENT_TYPE);

const movedQuantity = (reservation, direction) =>
  reservation.movements.find((movement) => movement.type === MOVEMENT_TYPE[direction])?.quantity ?? 0;

export function movedTotals(reservations) {
  const total = (direction) => reservations.reduce((sum, r) => sum + movedQuantity(r, direction), 0);
  return { out: total('out'), back: total('back') };
}

// Checked on the resulting totals, whichever direction was ticked, so a spread never drops units:
// a reservation lowered below what is out would otherwise shrink "out" on the next return.
export function limitError({ out, back }, reserved, direction) {
  if (out > reserved) return `Only ${reserved} reserved for this event`;
  if (back > out) {
    return direction === 'out' ? `${back} already back, so no fewer can be out` : `Only ${out} out`;
  }
  return null;
}

// Spreads one asset's event totals over its reservations, oldest first, and returns only the rows
// that must change (quantity 0 means delete). Both directions are spread together because a
// reservation may have grown since the last tick. limitError() must have passed: needs back <= out <= reserved.
export function spreadChanges(reservations, totals) {
  let outLeft = totals.out;
  let backLeft = totals.back;
  return reservations.flatMap((reservation) => {
    const out = Math.min(reservation.quantity, outLeft);
    const back = Math.min(out, backLeft);
    outLeft -= out;
    backLeft -= back;
    return Object.entries({ out, back })
      .filter(([direction, quantity]) => movedQuantity(reservation, direction) !== quantity)
      .map(([direction, quantity]) => ({ reservationId: reservation.id, type: MOVEMENT_TYPE[direction], quantity }));
  });
}
