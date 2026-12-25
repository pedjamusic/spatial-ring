import { subtreeIds } from './categoryTree.js';

// Prisma filter for the assets a planner can pick for a line. Auto-fill has its own stricter rule
// (planAutoFill in autoFill.js: no substitutes), so a change to what fits belongs in both.
// Category line: any asset in the category's subtree. Asset line: that asset, or a substitute from
// the subtree of its category (a substitute is the planner's choice, never automatic).
// line: { categoryId, assetId, asset: { categoryId } | null }. categories: [{ id, parentId }].
export function fittingAssetsWhere(line, categories) {
  const targetCategoryId = line.categoryId ?? line.asset?.categoryId ?? null;
  const fitting = [];
  if (targetCategoryId !== null) fitting.push({ categoryId: { in: [...subtreeIds(categories, targetCategoryId)] } });
  // The wanted asset always fits its own line, even when it has no category.
  if (line.assetId !== null) fitting.push({ id: line.assetId });
  return { OR: fitting };
}
