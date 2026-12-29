import { requiredInt } from './fields.js';

// Shared by the requirement, reservation and kit line routes so a line's quantity and `covered`
// are parsed and summed by one definition.
const MIN_QUANTITY = 1;

export function sumQuantities(reservations) {
  return reservations.reduce((sum, reservation) => sum + reservation.quantity, 0);
}

// Units a line still needs: what auto-fill tries to reserve and the pull sheet lists to source or hire.
export function stillShort(line) {
  return line.quantity - sumQuantities(line.reservations);
}

export function requiredQuantity(value) {
  return requiredInt(value, 'Quantity', MIN_QUANTITY);
}
