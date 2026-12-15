// Shared by the reservation and requirement routes: both answer 409 with this message.
export const NO_GEAR_WINDOW = 'Give the event dates before reserving gear';

// Every field gearWindow() reads. A field missing from a select would silently read as "not set".
export const GEAR_WINDOW_SELECT = { startsAt: true, endsAt: true, gearOutAt: true, gearBackAt: true };

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

// Explicit gear times are exact instants. Show dates are whole days: a date-only
// show is stored at the start of its last day, so the fallback end is a day later.
// Adding 24h misses the last hour on the autumn clock change; accepted.
export function gearWindow(event) {
  const start = event.gearOutAt ?? event.startsAt ?? null;
  const end = event.gearBackAt
    ?? (event.endsAt ? new Date(event.endsAt.getTime() + ONE_DAY_MS) : null);
  if (start === null || end === null) return null;
  return { start, end };
}

// Half-open windows: one that ends exactly where another starts does not overlap it.
export function overlaps(a, b) {
  return a.start < b.end && b.start < a.end;
}
