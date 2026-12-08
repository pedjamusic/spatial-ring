import { describe, expect, it } from 'vitest';
import { subtreeIds } from '../src/lib/categoryTree.js';

const tree = [
  { id: 'root', parentId: null },
  { id: 'child-a', parentId: 'root' },
  { id: 'child-b', parentId: 'root' },
  { id: 'grandchild', parentId: 'child-a' },
  { id: 'sibling', parentId: null },
  { id: 'sibling-child', parentId: 'sibling' },
];

describe('subtreeIds', () => {
  it('returns just the root for a leaf', () => {
    expect([...subtreeIds(tree, 'grandchild')]).toEqual(['grandchild']);
  });

  it('includes nested descendants and the root', () => {
    expect(subtreeIds(tree, 'root')).toEqual(new Set(['root', 'child-a', 'child-b', 'grandchild']));
  });

  it('excludes the root\'s siblings and ancestors', () => {
    const ids = subtreeIds(tree, 'child-a');
    expect(ids).toEqual(new Set(['child-a', 'grandchild']));
  });

  it('terminates on a loop', () => {
    const loop = [
      { id: 'x', parentId: 'y' },
      { id: 'y', parentId: 'x' },
    ];
    expect(subtreeIds(loop, 'x')).toEqual(new Set(['x', 'y']));
  });
});
