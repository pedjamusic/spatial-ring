// The picking rules of auto-fill (docs/EVENT-PLANNING.md). Pure: the route locks, reads and writes.
// lines: [{ id, categoryId, assetId, quantity, reservations }], oldest first.
// categories: [{ id, parentId }].
import { subtreeIds } from './categoryTree.js';
import { sumQuantities } from './coverage.js';

// An asset with no resting location goes after every asset that has one.
const NO_VISIT_ORDER = Number.MAX_SAFE_INTEGER;
const visitOrder = (asset) => asset.restingLocation?.visitOrder ?? NO_VISIT_ORDER;

const stillShort = (line) => line.quantity - sumQuantities(line.reservations);

// What the short lines could be filled from, so the route knows which assets to lock.
export function autoFillTargets(lines, categories) {
  const short = lines.filter((line) => stillShort(line) > 0);
  const categoryIds = short
    .filter((line) => line.categoryId !== null)
    .flatMap((line) => [...subtreeIds(categories, line.categoryId)]);
  const assetIds = short.filter((line) => line.assetId !== null).map((line) => line.assetId);
  return { categoryIds, assetIds };
}

// assets: [{ id, name, categoryId, restingLocation: { visitOrder } | null }]. free: Map<assetId, units>.
// Returns { picks: [{ requirementId, assetId, quantity }], linesShort }; quantities are additions.
export function planAutoFill({ lines, assets, categories, free }) {
  const left = new Map(free);
  const subtrees = new Map(lines
    .filter((line) => line.categoryId !== null)
    .map((line) => [line.id, subtreeIds(categories, line.categoryId)]));

  // Narrowest first, or a broad line could take the only gear a narrower one can use. An asset
  // line is the narrowest (0). The sort is stable, so equal lines stay oldest first.
  const width = (line) => subtrees.get(line.id)?.size ?? 0;
  const ordered = [...lines].sort((a, b) => width(a) - width(b));

  const picks = [];
  let linesShort = 0;
  for (const line of ordered) {
    let short = stillShort(line);
    if (short <= 0) continue;

    const held = new Set(line.reservations.map((r) => r.assetId));
    // Not fittingAssetsWhere: that allows substitutes on an asset line, and auto-fill must not.
    const candidates = assets
      .filter((asset) => (line.assetId !== null
        ? asset.id === line.assetId
        : subtrees.get(line.id).has(asset.categoryId)))
      .sort((a, b) => held.has(b.id) - held.has(a.id)
        || left.get(b.id) - left.get(a.id)
        || visitOrder(a) - visitOrder(b)
        || a.name.localeCompare(b.name)
        || a.id.localeCompare(b.id));

    for (const { id } of candidates) {
      const take = Math.min(short, left.get(id));
      if (take <= 0) continue;
      picks.push({ requirementId: line.id, assetId: id, quantity: take });
      left.set(id, left.get(id) - take);
      short -= take;
    }
    if (short > 0) linesShort += 1;
  }
  return { picks, linesShort };
}
