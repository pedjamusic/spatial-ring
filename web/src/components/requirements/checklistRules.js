// Pure rules for the load-out / load-in checklist (docs/EVENT-PLANNING.md, "Checklist").

export const DIRECTION = { OUT: "out", BACK: "back" };

// Only what went out can come back.
const rowTotal = (item, direction) => (direction === DIRECTION.OUT ? item.quantity : item.out);

export const allItems = (storages) => storages.flatMap((storage) => storage.items);

export const isWaiting = (tick) => Boolean(tick) && !tick.refused;

export function checklistStorages(storages, direction, ticks) {
  // A refused tick keeps its item listed at a total of 0, so it stays in sight. A waiting one doesn't: the row would
  // go away when the answer arrives, and the next tap would land on the wrong item.
  const listed = (item) =>
    rowTotal(item, direction) > 0 || Object.values(ticks[item.id] ?? {}).some((tick) => tick.refused);
  return storages
    .map((storage) => ({ ...storage, items: storage.items.filter(listed) }))
    .filter((storage) => storage.items.length > 0);
}

export function openingDirection(storages) {
  const items = allItems(storages);
  // Once something is back the show is over, even if some gear never left.
  const loadingIn = items.some((item) => item.back > 0) || items.every((item) => item.out >= item.quantity);
  return loadingIn ? DIRECTION.BACK : DIRECTION.OUT;
}

export const neverOutCount = (storages) => allItems(storages).filter((item) => item.out === 0).length;

// What one row shows. The item already has its waiting ticks applied (localItem in tickRules.js).
export function rowState(item, direction, itemTicks) {
  const tick = itemTicks?.[direction];
  const total = rowTotal(item, direction);
  return {
    total,
    ticked: item[direction],
    // 0 of 0 isn't done.
    full: total > 0 && item[direction] >= total,
    waiting: isWaiting(tick),
    refused: Boolean(tick?.refused),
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
