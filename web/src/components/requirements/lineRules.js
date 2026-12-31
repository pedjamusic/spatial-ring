// Pure rules for one requirement line, kept out of the components so they can be tested without a DOM.
// Status order follows docs/EVENT-PLANNING.md ("Line status").

export const MIN_QUANTITY = 1;

// The typed text as a number, or null when it isn't a whole number of at least min.
export function parseQuantity(text, min = MIN_QUANTITY) {
  const quantity = Number(text);
  return Number.isInteger(quantity) && quantity >= min ? quantity : null;
}

export function stillShort(line) {
  return Math.max(0, line.quantity - line.covered);
}

export function lineCount(count) {
  return `${count} ${count === 1 ? "line" : "lines"}`;
}

// What one auto-fill run did: units newly reserved, and lines still short afterwards.
export function autoFillMessage({ reserved, linesShort }) {
  const short = linesShort ? `${lineCount(linesShort)} still short.` : "No line is short.";
  if (reserved) {
    const items = `${reserved} ${reserved === 1 ? "item" : "items"}`;
    return { variant: linesShort ? "warning" : "success", message: `Reserved ${items}. ${short}` };
  }
  if (linesShort) return { variant: "warning", message: `Nothing free to reserve. ${short}` };
  return { variant: "info", message: `Nothing to reserve. ${short}` };
}

export function lineStatus(line, hasGearWindow) {
  if (line.covered === 0) return { label: "Nothing reserved", variant: "red" };
  if (!hasGearWindow) return { label: "No dates", variant: "red" };
  if (line.overbooked) return { label: "Overbooked", variant: "red" };
  if (line.covered < line.quantity) return { label: "Partly covered", variant: "yellow" };
  return { label: "Covered", variant: "green" };
}

// Why a removed reservation can't be put back as it was, or null when it can. Undo reserves the item
// again. The API refuses that without event dates or when more is asked than is free (an overbooked
// line). For ticked gear it would succeed, but the item would come back unticked.
export function undoBlocker(line, reservation, hasGearWindow) {
  if (!hasGearWindow) return "the event has no dates";
  if (line.overbooked) return "the gear is overbooked";
  if (reservation.ticked) return "its checklist ticks would be lost";
  return null;
}

// The words before the earlier event's name, the same in the Reserve menu and on a line.
export function notReturnedLead(quantity) {
  return `${quantity} not ticked back from`;
}

// The reservation endpoint SETS the count for an asset, so what the line already holds must be included.
export function quantityToSet(line, candidate) {
  return candidate.reserved + Math.min(stillShort(line), candidate.free);
}

export function assetLabel(asset) {
  const detail = [asset.make, asset.model].filter(Boolean).join(" ");
  return detail ? `${asset.name} (${detail})` : asset.name;
}

export function lineTargetName(line) {
  return line.asset ? assetLabel(line.asset) : (line.category?.name ?? "Unknown");
}
