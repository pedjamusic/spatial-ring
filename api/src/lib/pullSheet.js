// The grouping and ordering rules of the pull sheet (docs/EVENT-PLANNING.md). Pure: the route reads.
import { topLevelCategory } from './categoryTree.js';
import { movedTotals } from './checkout.js';
import { stillShort } from './coverage.js';

// numeric puts B2 before B10. accent sensitivity ignores case but keeps shelves C1 and Č1 apart.
const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: 'accent' });
export const byNameThenId = (a, b) => natural.compare(a.name, b.name) || a.id.localeCompare(b.id);

// The group of assets without a storage goes last. There is only one, so the first term settles it.
function compareStorages(a, b) {
  return (a.id === null) - (b.id === null)
    || a.visitOrder - b.visitOrder
    || byNameThenId(a, b);
}

// A blank shelf goes after every named one.
function compareItems(a, b) {
  return (a.shelf === null) - (b.shelf === null)
    || natural.compare(a.shelf ?? '', b.shelf ?? '')
    || byNameThenId(a, b);
}

// One entry per reserved asset, however many lines reserve it. A substitute is a different asset
// filling an asset line; on a category line any item of the kind is what was asked for.
function mergeByAsset(lines) {
  const merged = new Map();
  for (const line of lines) {
    for (const reservation of line.reservations) {
      const { asset, quantity } = reservation;
      if (!merged.has(asset.id)) merged.set(asset.id, { asset, quantity: 0, out: 0, back: 0, substituteFor: new Map() });
      const entry = merged.get(asset.id);
      entry.quantity += quantity;
      const moved = movedTotals([reservation]);
      entry.out += moved.out;
      entry.back += moved.back;

      if (line.asset === null || line.asset.id === asset.id) continue;
      const requested = entry.substituteFor.get(line.asset.id) ?? { asset: line.asset, quantity: 0 };
      requested.quantity += quantity;
      entry.substituteFor.set(line.asset.id, requested);
    }
  }
  return [...merged.values()];
}

// lines: [{ id, quantity, notes, category, asset, reservations: [{ quantity, asset, movements }] }], oldest first,
// where a reserved asset carries shelf, categoryId and restingLocation ({ id, name, visitOrder } | null).
// categories: [{ id, name, parentId }]. overbooked: Map keyed by asset id.
export function planPullSheet({ lines, categories, overbooked }) {
  const storages = new Map();
  for (const { asset, quantity, out, back, substituteFor } of mergeByAsset(lines)) {
    const { shelf, categoryId, restingLocation, ...summary } = asset;
    const storage = restingLocation ?? { id: null, name: null };
    if (!storages.has(storage.id)) storages.set(storage.id, { ...storage, items: [] });
    storages.get(storage.id).items.push({
      ...summary,
      quantity,
      out,
      back,
      shelf: shelf?.trim() || null,
      department: topLevelCategory(categories, categoryId)?.name ?? null,
      overbooked: overbooked.has(asset.id),
      substituteFor: [...substituteFor.values()],
    });
  }

  const shortages = lines
    .map((line) => ({
      id: line.id,
      category: line.category,
      asset: line.asset,
      quantity: stillShort(line),
      notes: line.notes,
    }))
    .filter((shortage) => shortage.quantity > 0);

  return {
    storages: [...storages.values()]
      .sort(compareStorages)
      .map(({ id, name, items }) => ({ id, name, items: items.sort(compareItems) })),
    shortages,
  };
}
