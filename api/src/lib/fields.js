// Request-body field parsers. Rule for all of them: an omitted field (undefined)
// stays undefined, so Prisma skips it and a PUT keeps the stored value.

const POSTGRES_INT_MIN = -2147483648;
const POSTGRES_INT_MAX = 2147483647;
const WHOLE_NUMBER_PATTERN = /^-?\d+$/;

export class FieldError extends Error {}

export function optionalText(value, label) {
  if (value === undefined || value === null) return value;
  if (typeof value === 'string') return value;
  throw new FieldError(`${label} must be text or null`);
}

export function optionalDate(value, label) {
  if (value === undefined) return undefined;
  // A cleared date input arrives as "".
  if (value === null || value === '') return null;
  if (typeof value === 'string' || typeof value === 'number') {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date;
  }
  throw new FieldError(`${label} must be a valid date or null`);
}

export function optionalInt(value, label) {
  if (value === undefined) return undefined;
  const parsed = typeof value === 'string' && WHOLE_NUMBER_PATTERN.test(value)
    ? Number(value)
    : value;
  if (Number.isInteger(parsed) && parsed >= POSTGRES_INT_MIN && parsed <= POSTGRES_INT_MAX) {
    return parsed;
  }
  throw new FieldError(`${label} must be a whole number`);
}

export function optionalId(value, label) {
  if (value === undefined) return undefined;
  // The form's "Select..." option sends "".
  if (value === null || value === '') return null;
  if (typeof value === 'string') return value;
  throw new FieldError(`${label} must be an id or null`);
}
