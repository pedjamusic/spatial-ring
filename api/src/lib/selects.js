// Query shapes more than one endpoint has to agree on.
export const ASSET_SUMMARY_SELECT = { id: true, name: true, make: true, model: true };

// What lib/checkout.js needs of a reservation's movements.
export const MOVEMENT_SELECT = { type: true, quantity: true };

// What an event requirement and a kit line have in common.
export const LINE_FIELDS_SELECT = {
  id: true,
  categoryId: true,
  assetId: true,
  quantity: true,
  notes: true,
  createdAt: true,
  category: { select: { id: true, name: true } },
  asset: { select: ASSET_SUMMARY_SELECT },
};

// id breaks ties between rows created in the same millisecond.
export const OLDEST_FIRST = [{ createdAt: 'asc' }, { id: 'asc' }];
