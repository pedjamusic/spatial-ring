// What the gear on an event still needs according to the accessory rules. Pure: the route loads the rows.
// Contract: docs/EVENT-PLANNING.md ("Accessory rules.").
import { subtreeIds } from './categoryTree.js';
import { byNameThenId } from './pullSheet.js';

// lines: [{ categoryId, assetId, quantity }]. rules: only those of items on the lines, as
// [{ assetId, quantity, oncePerEvent, asset, accessory }], accessory with its categoryId.
// categories: [{ id, parentId }].
export function missingAccessories({ lines, rules, categories }) {
  const listed = new Map(); // asset id -> units on asset lines
  for (const { assetId, quantity } of lines) {
    if (assetId) listed.set(assetId, (listed.get(assetId) ?? 0) + quantity);
  }

  const needs = new Map(); // accessory id -> what its matching rules ask for
  for (const rule of rules) {
    const { id } = rule.accessory;
    if (!needs.has(id)) needs.set(id, { accessory: rule.accessory, perPiece: 0, once: 0, neededFor: [] });
    const need = needs.get(id);
    // Once-per-event rules share one delivery (one cable crate for the floor), so the largest wins.
    if (rule.oncePerEvent) need.once = Math.max(need.once, rule.quantity);
    else need.perPiece += listed.get(rule.assetId) * rule.quantity;
    need.neededFor.push(rule.asset);
  }

  // Narrowest category first: units of a wider one can still cover other accessories.
  const categoryLines = lines
    .filter((line) => line.categoryId)
    .map((line) => ({ left: line.quantity, covers: subtreeIds(categories, line.categoryId) }))
    .sort((a, b) => a.covers.size - b.covers.size);

  const missing = [];
  for (const need of [...needs.values()].sort((a, b) => byNameThenId(a.accessory, b.accessory))) {
    const { categoryId, ...asset } = need.accessory;
    let quantity = need.perPiece + need.once - (listed.get(asset.id) ?? 0);
    // A category line counts too ("10 of any DMX cable"), or the suggestion would never clear. Each unit
    // counts once: 10 cables can't be both the ten 3-pin and the ten 5-pin ones.
    for (const line of categoryLines) {
      if (quantity <= 0) break;
      if (!line.covers.has(categoryId)) continue;
      const used = Math.min(line.left, quantity);
      line.left -= used;
      quantity -= used;
    }
    if (quantity > 0) missing.push({ asset, quantity, neededFor: need.neededFor.sort(byNameThenId) });
  }
  return missing;
}
