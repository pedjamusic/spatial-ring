// Pure rules for the load-out / load-in checklist (docs/EVENT-PLANNING.md, "Checklist").

export const DIRECTION = { OUT: "out", BACK: "back" };

// Only what went out can come back.
const rowTotal = (item, direction) => (direction === DIRECTION.OUT ? item.quantity : item.out);

const allItems = (storages) => storages.flatMap((storage) => storage.items);

export function checklistStorages(storages, direction) {
  return storages
    .map((storage) => ({ ...storage, items: storage.items.filter((item) => rowTotal(item, direction) > 0) }))
    .filter((storage) => storage.items.length > 0);
}

export function openingDirection(storages) {
  const items = allItems(storages);
  // Once something is back the show is over, even if some gear never left.
  const loadingIn = items.some((item) => item.back > 0) || items.every((item) => item.out >= item.quantity);
  return loadingIn ? DIRECTION.BACK : DIRECTION.OUT;
}

export const neverOutCount = (storages) => allItems(storages).filter((item) => item.out === 0).length;

// What one row shows. entry is the row's unanswered or failed tick, if it has one.
export function rowState(item, direction, entry) {
  const total = rowTotal(item, direction);
  const own = entry?.direction === direction ? entry : undefined;
  const saving = entry?.status === "saving";
  return {
    total,
    ticked: saving && own ? own.quantity : item[direction],
    saving,
    failed: own?.status === "failed",
  };
}

// What a tap on the row asks for: a partly ticked row becomes fully ticked, a full one empty.
export function tickQuantity(item, direction) {
  const total = rowTotal(item, direction);
  return item[direction] >= total ? 0 : total;
}

// The limits of a row's ± counter, and the count it starts from.
export function counterRange(item, direction) {
  // What is already back can't be counted as not out.
  const min = direction === DIRECTION.OUT ? item.back : 0;
  const max = rowTotal(item, direction);
  return { min, max, start: item[direction] || max };
}

export function mergeTick(sheet, assetId, { quantity, out, back }) {
  return {
    ...sheet,
    storages: sheet.storages.map((storage) => ({
      ...storage,
      items: storage.items.map((item) => (item.id === assetId ? { ...item, quantity, out, back } : item)),
    })),
  };
}

// A reloaded sheet may have been read before the ticks in answeredIds were saved: those keep their current counts.
export function mergeReload(current, reloaded, answeredIds) {
  return allItems(current.storages)
    .filter((item) => answeredIds.has(item.id))
    .reduce((sheet, item) => mergeTick(sheet, item.id, item), reloaded);
}

// Drops the failed ticks that got through after all: only their answer was lost.
export function settleTicks(ticks, sheet) {
  const stored = new Map(allItems(sheet.storages).map((item) => [item.id, item]));
  const gotThrough = ([id, { direction, quantity, status }]) =>
    status === "failed" && stored.get(id)?.[direction] === quantity;
  return Object.fromEntries(Object.entries(ticks).filter((entry) => !gotThrough(entry)));
}
