import type { HeapEntry } from '../debugger/wasm/heap';
import type { VisualTree } from '../debugger/wasm/visualSection';

export type Side = 'left' | 'right';

export const SIDES: readonly Side[] = ['left', 'right'];

/** The key each link points at, or null for NULL. */
export type Links = Record<Side, string | null>;

/** A tree node read from the heap. */
export type TreeNode = Links & { key: string; value: number };

/** The nodes reached from a root, by key. */
export type TreeShape = { root: string | null; nodes: Map<string, TreeNode> };

/** A tree's links, whatever else its nodes hold. */
type LinkedTree = { root: string | null; nodes: ReadonlyMap<string, Links> };

export type Place = { column: number; depth: number };

const NULL_POINTER = '0x0';

export const isTreeNode = (entry: HeapEntry | undefined, tree: VisualTree): entry is HeapEntry =>
  entry !== undefined && entry.typeName === tree.struct;

/** A pointer's value as a key, or null for NULL or anything that isn't a pointer. */
export const asKey = (value: unknown): string | null =>
  typeof value === 'string' && value !== NULL_POINTER ? value : null;

export const linkOf = (entry: HeapEntry, tree: VisualTree, side: Side) =>
  asKey(entry.value[tree[side]]?.value);

const readNode = (entry: HeapEntry, tree: VisualTree): TreeNode => {
  const value = entry.value[tree.value]?.value;
  return {
    key: entry.addr,
    value: typeof value === 'number' ? value : NaN,
    left: linkOf(entry, tree, 'left'),
    right: linkOf(entry, tree, 'right'),
  };
};

export const readTree = (
  heap: Record<string, HeapEntry>,
  tree: VisualTree,
  root: string | null
): TreeShape => {
  const nodes = new Map<string, TreeNode>();
  const pending = root === null ? [] : [root];
  while (pending.length > 0) {
    const key = pending.pop()!;
    const entry = heap[key];
    if (!nodes.has(key) && isTreeNode(entry, tree)) {
      const node = readNode(entry, tree);
      nodes.set(key, node);
      SIDES.forEach((side) => {
        const child = node[side];
        if (child !== null) pending.push(child);
      });
    }
  }
  return { root: root !== null && nodes.has(root) ? root : null, nodes };
};

/** Every tree node on the heap, by key, whether a root reaches it or not. */
export const readNodes = (heap: Record<string, HeapEntry>, tree: VisualTree): TreeShape['nodes'] =>
  new Map(
    Object.values(heap)
      .filter((entry) => isTreeNode(entry, tree))
      .map((entry) => [entry.addr, readNode(entry, tree)])
  );

export const childOf = (shape: LinkedTree, key: string, side: Side) => {
  const child = shape.nodes.get(key)?.[side] ?? null;
  return child !== null && shape.nodes.has(child) ? child : null;
};

/** Each node's place in the in-order row and its depth from the root. */
export const layOut = (shape: LinkedTree): Map<string, Place> => {
  const places = new Map<string, Place>();
  const path: { key: string; depth: number }[] = [];
  const onPath = new Set<string>();
  let next: { key: string; depth: number } | null =
    shape.root === null ? null : { key: shape.root, depth: 0 };
  while (next !== null || path.length > 0) {
    while (next !== null && !places.has(next.key) && !onPath.has(next.key)) {
      path.push(next);
      onPath.add(next.key);
      const left = childOf(shape, next.key, 'left');
      next = left === null ? null : { key: left, depth: next.depth + 1 };
    }
    const visited = path.pop();
    if (visited === undefined) break;
    onPath.delete(visited.key);
    places.set(visited.key, { column: places.size, depth: visited.depth });
    const right = childOf(shape, visited.key, 'right');
    next = right === null ? null : { key: right, depth: visited.depth + 1 };
  }
  return places;
};

/** The tree the heap's nodes form, or null if they don't all belong to one. */
export const wholeTree = (heap: Record<string, HeapEntry>, tree: VisualTree): TreeShape | null => {
  const nodes = readNodes(heap, tree);
  const children = [...nodes.values()]
    .flatMap((node) => SIDES.map((side) => node[side]))
    .filter((key) => key !== null);
  const linked = new Set(children);
  if (linked.size !== children.length || children.some((key) => !nodes.has(key))) return null;
  const roots = [...nodes.keys()].filter((key) => !linked.has(key));
  if (roots.length !== 1) return null;
  const shape = { root: roots[0], nodes };
  // Nodes in a ring have no root of their own, so the one there is doesn't reach them.
  return layOut(shape).size === nodes.size ? shape : null;
};

export const sameTree = (a: TreeShape, b: TreeShape) =>
  a.root === b.root &&
  a.nodes.size === b.nodes.size &&
  [...a.nodes.values()].every((node) => {
    const other = b.nodes.get(node.key);
    return (
      other !== undefined &&
      Object.is(other.value, node.value) &&
      other.left === node.left &&
      other.right === node.right
    );
  });
