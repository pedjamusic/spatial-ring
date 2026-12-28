// The body of a line that asks for gear: an event requirement or a kit line.
import prisma from './prisma.js';
import { FieldError, optionalId, optionalText } from './fields.js';
import { requiredQuantity } from './coverage.js';

const TARGET_REQUIRED_ERROR = 'Give exactly one of categoryId or assetId';
const TARGET_IMMUTABLE_ERROR = 'The category or asset of a line cannot be changed; delete the line and add a new one';

export function parseNewLine(body) {
  const input = body ?? {};
  // optionalId maps "" to null, so the form's empty "Select..." counts as absent.
  const categoryId = optionalId(input.categoryId, 'Category') ?? null;
  const assetId = optionalId(input.assetId, 'Asset') ?? null;
  if ((categoryId === null) === (assetId === null)) throw new FieldError(TARGET_REQUIRED_ERROR);
  return {
    categoryId,
    assetId,
    quantity: requiredQuantity(input.quantity),
    notes: optionalText(input.notes, 'Notes'),
  };
}

// Undefined keys mean "keep". The target (category or asset) can only be chosen when creating:
// an event line's reservations are tied to it.
export function parseLineChanges(body) {
  const input = body ?? {};
  if (Object.hasOwn(input, 'categoryId') || Object.hasOwn(input, 'assetId')) {
    throw new FieldError(TARGET_IMMUTABLE_ERROR);
  }
  return {
    quantity: input.quantity === undefined ? undefined : requiredQuantity(input.quantity),
    notes: optionalText(input.notes, 'Notes'),
  };
}

// Checked before the insert so the client gets a 400, not a foreign-key error from Postgres.
// Returns the error message, or null when the target exists.
export async function missingTargetError({ categoryId, assetId }) {
  if (categoryId !== null) {
    const category = await prisma.assetCategory.findUnique({ where: { id: categoryId }, select: { id: true } });
    return category ? null : 'Category not found';
  }
  const asset = await prisma.asset.findUnique({ where: { id: assetId }, select: { id: true } });
  return asset ? null : 'Asset not found';
}
