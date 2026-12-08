// parentOf: async id -> parentId | null. Walks up from the new parent; the
// visited set stops corrupt data (an existing loop) from spinning forever.
export async function createsCycle(categoryId, newParentId, parentOf) {
  const visited = new Set();
  let current = newParentId;
  while (current !== null && current !== undefined) {
    if (current === categoryId) return true;
    if (visited.has(current)) return false;
    visited.add(current);
    current = await parentOf(current);
  }
  return false;
}

// categories: [{ id, parentId }]. Walked in JS because Prisma can't express a recursive CTE and the
// table is a few dozen rows. The visited set stops corrupt data (a loop) from spinning forever.
export function subtreeIds(categories, rootId) {
  const childrenOf = new Map();
  for (const { id, parentId } of categories) {
    if (!childrenOf.has(parentId)) childrenOf.set(parentId, []);
    childrenOf.get(parentId).push(id);
  }
  const visited = new Set();
  const pending = [rootId];
  while (pending.length > 0) {
    const current = pending.pop();
    if (visited.has(current)) continue;
    visited.add(current);
    pending.push(...(childrenOf.get(current) ?? []));
  }
  return visited;
}
