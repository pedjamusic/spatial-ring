// Pure rules for ticks made on the phone and not yet saved by the server (checklistQueue.js).
// record = { name, sheet, savedAt, ticks: { [assetId]: { out?: tick, back?: tick } } }
// A waiting tick is { quantity, seen, sent }, a refused one { quantity, refused: true }.
import { DIRECTION, allItems, isWaiting, mergeTick } from "./checklistRules";

const findItem = (sheet, assetId) => allItems(sheet.storages).find((item) => item.id === assetId);

const allTicks = (ticks) => Object.values(ticks).flatMap((itemTicks) => Object.values(itemTicks));

export const waitingCount = (ticks) => allTicks(ticks).filter(isWaiting).length;

export const refusedCount = (ticks) => allTicks(ticks).filter((tick) => tick.refused).length;

export const tickCount = (count) => `${count} ${count === 1 ? "tick" : "ticks"}`;

// No tick removes it, and an item without ticks leaves no empty object behind.
function putTick(ticks, assetId, direction, tick) {
  const own = { ...ticks[assetId], [direction]: tick };
  if (!tick) delete own[direction];
  const next = { ...ticks, [assetId]: own };
  if (Object.keys(own).length === 0) delete next[assetId];
  return next;
}

const withTick = (record, assetId, direction, tick) => ({
  ...record,
  ticks: putTick(record.ticks, assetId, direction, tick),
});

// The item as this phone sees it, waiting ticks included.
export function localItem(item, itemTicks = {}) {
  const local = { ...item };
  for (const [direction, tick] of Object.entries(itemTicks)) {
    if (isWaiting(tick)) local[direction] = tick.quantity;
  }
  return local;
}

// A count the server has, with no unanswered request that may have changed it, leaves nothing to send.
function putWaiting(record, assetId, direction, tick) {
  const nothingToSend = tick.quantity === tick.seen && tick.sent.length === 0;
  return withTick(record, assetId, direction, nothingToSend ? undefined : tick);
}

export function recordTick(record, assetId, direction, quantity) {
  const current = record.ticks[assetId]?.[direction];
  // `seen` stays while a tick waits: the user never saw a newer count.
  const { seen, sent } = isWaiting(current)
    ? current
    : { seen: findItem(record.sheet, assetId)[direction], sent: [] };
  return putWaiting(record, assetId, direction, { quantity, seen, sent });
}

export function nextTick(ticks, skipped) {
  for (const [assetId, { out, back }] of Object.entries(ticks)) {
    if (skipped.has(assetId) || !(isWaiting(out) || isWaiting(back))) continue;
    // The server requires back <= out: a rising "out" goes first, otherwise "back" does.
    const outFirst = isWaiting(out) && (!isWaiting(back) || out.quantity > out.seen);
    const direction = outFirst ? DIRECTION.OUT : DIRECTION.BACK;
    const { quantity, seen } = ticks[assetId][direction];
    return { assetId, direction, quantity, seen };
  }
}

// Noted before the request goes out: without an answer it may still have been saved.
export function markSent(record, assetId, direction, quantity) {
  const tick = record.ticks[assetId][direction];
  if (tick.sent.includes(quantity)) return record;
  return withTick(record, assetId, direction, { ...tick, sent: [...tick.sent, quantity] });
}

// For a request the server is known not to have processed.
export function unmarkSent(record, assetId, direction, quantity) {
  const tick = record.ticks[assetId]?.[direction];
  if (!isWaiting(tick)) return record;
  const sent = tick.sent.filter((count) => count !== quantity);
  return putWaiting(record, assetId, direction, { ...tick, sent });
}

export function settleSent(record, assetId, direction, sentQuantity, totals) {
  const saved = { ...record, sheet: mergeTick(record.sheet, assetId, totals) };
  const tick = record.ticks[assetId]?.[direction];
  if (!isWaiting(tick)) return saved;
  // Tapped again while the request was under way: the new count is still to be sent.
  const next =
    tick.quantity === sentQuantity ? undefined : { quantity: tick.quantity, seen: sentQuantity, sent: [] };
  return withTick(saved, assetId, direction, next);
}

export function applySheet(record, { name, sheet, savedAt }) {
  const stored = new Map(allItems(sheet.storages).map((item) => [item.id, item]));
  let ticks = record?.ticks ?? {};
  for (const [assetId, itemTicks] of Object.entries(ticks)) {
    const item = stored.get(assetId);
    for (const [direction, tick] of Object.entries(itemTicks)) {
      if (item?.[direction] === tick.quantity || (tick.refused && !item)) {
        ticks = putTick(ticks, assetId, direction);
      }
    }
  }
  return { name, sheet, savedAt, ticks };
}

// For a tick the server turned down, once `record` holds a fresh sheet.
export function settleRefusal(record, assetId, direction) {
  const tick = record.ticks[assetId]?.[direction];
  if (!isWaiting(tick)) return { record, notSaved: false };
  const item = findItem(record.sheet, assetId);
  if (!item) return { record: withTick(record, assetId, direction), notSaved: true };
  const stored = item[direction];
  // Our own earlier request got through and only its answer was lost: send again on top of it.
  if (tick.sent.includes(stored)) {
    const next = { quantity: tick.quantity, seen: stored, sent: [] };
    return { record: withTick(record, assetId, direction, next), notSaved: false };
  }
  // The crew undid their own change: nothing to save, and the other phone's count stays.
  if (tick.quantity === tick.seen) return { record: withTick(record, assetId, direction), notSaved: false };
  const refused = { quantity: tick.quantity, refused: true };
  return { record: withTick(record, assetId, direction, refused), notSaved: true };
}
