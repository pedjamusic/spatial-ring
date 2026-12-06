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
