// Query shapes more than one event endpoint has to agree on.
export const ASSET_SUMMARY_SELECT = { id: true, name: true, make: true, model: true };

// id breaks ties between rows created in the same millisecond.
export const OLDEST_FIRST = [{ createdAt: 'asc' }, { id: 'asc' }];
