// Request-body field parsers. Rule for the optional ones: an omitted field (undefined)
// stays undefined, so Prisma skips it and a PUT keeps the stored value.

const POSTGRES_INT_MIN = -2147483648;
const POSTGRES_INT_MAX = 2147483647;
const WHOLE_NUMBER_PATTERN = /^-?\d+$/;

export class FieldError extends Error {}

const HTTP_BAD_REQUEST = 400;

// Sends the 400 itself and returns null for bad input; anything else is a bug and propagates
// to the app error handler (500).
export function parseOrReject(res, parse) {
  try {
    return parse();
  } catch (error) {
    if (!(error instanceof FieldError)) throw error;
    res.status(HTTP_BAD_REQUEST).json({ error: error.message });
    return null;
  }
}

export function requiredText(value, label) {
  if (typeof value === 'string' && value.trim() !== '') return value.trim();
  throw new FieldError(`${label} is required`);
}

export function optionalText(value, label) {
  if (value === undefined || value === null) return value;
  if (typeof value === 'string') return value;
  throw new FieldError(`${label} must be text or null`);
}

export function optionalBoolean(value, label) {
  if (value === undefined || typeof value === 'boolean') return value;
  throw new FieldError(`${label} must be true or false`);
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

export function requiredInt(value, label, min) {
  const parsed = optionalInt(value, label);
  if (parsed === undefined || parsed < min) throw new FieldError(`${label} must be a whole number of at least ${min}`);
  return parsed;
}

export function optionalId(value, label) {
  if (value === undefined) return undefined;
  // The form's "Select..." option sends "".
  if (value === null || value === '') return null;
  if (typeof value === 'string') return value;
  throw new FieldError(`${label} must be an id or null`);
}
