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
