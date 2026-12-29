// Row locks for the reserve flow. Always take the line first, then the asset: a path that takes
// them the other way round can deadlock against a reservation. tx must be a transaction client;
// the locks last until it commits. Both the requirements PUT and the reservations PUT call
// lockRequirementLine, so "the same lock" is literally the same statement.

// Returns false when no such line exists under that event.
export async function lockRequirementLine(tx, eventId, requirementId) {
  const rows = await tx.$queryRaw`SELECT "id" FROM "EventRequirement" WHERE "id" = ${requirementId} AND "eventId" = ${eventId} FOR UPDATE`;
  return rows.length > 0;
}

// Serialises stock checks on one asset. Returns false when the asset doesn't exist.
export async function lockAsset(tx, assetId) {
  const rows = await tx.$queryRaw`SELECT "id" FROM "Asset" WHERE "id" = ${assetId} FOR UPDATE`;
  return rows.length > 0;
}

// For deleting an event, before lockEventLines. Its SHARE lock lets two deletes both in, and each
// would then wait for the other to upgrade; taking the stronger lock first makes them queue.
export async function lockEventForDelete(tx, eventId) {
  await tx.$queryRaw`SELECT "id" FROM "Event" WHERE "id" = ${eventId} FOR UPDATE`;
}

// Auto-fill takes many rows at once. One statement per table, in id order, so two calls that want
// the same rows queue up instead of deadlocking. Both return the locked ids.
//
// The event row comes first: deleting an event locks it, then its lines in stored order, which
// could deadlock with the id order used here. SHARE makes the delete wait and still lets lines be added.
export async function lockEventLines(tx, eventId) {
  await tx.$queryRaw`SELECT "id" FROM "Event" WHERE "id" = ${eventId} FOR SHARE`;
  const rows = await tx.$queryRaw`SELECT "id" FROM "EventRequirement" WHERE "eventId" = ${eventId} ORDER BY "id" FOR UPDATE`;
  return rows.map((row) => row.id);
}

export async function lockAssets(tx, { categoryIds, assetIds }) {
  const rows = await tx.$queryRaw`SELECT "id" FROM "Asset" WHERE "categoryId" = ANY(${categoryIds}) OR "id" = ANY(${assetIds}) ORDER BY "id" FOR UPDATE`;
  return rows.map((row) => row.id);
}
