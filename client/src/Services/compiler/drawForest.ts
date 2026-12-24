import type { HeapEntry } from '../debugger/wasm/heap';
import type { Value } from '../debugger/wasm/values';
import type { VisualTree } from '../debugger/wasm/visualSection';
import { layOut, type Links, linkOf, type Side, SIDES } from './treeShape';

export type Forest = {
  /** By column. A value that isn't set yet is null. */
  nodes: { key: string; value: Value; column: number; depth: number }[];
  /** By the parent's column, left before right. */
  edges: { from: string; side: Side; to: string }[];
};

/** Every tree node on the heap by key, lowest address first. A link is null unless it's to a node. */
type HeapNodes = Map<string, Links & { value: Value }>;

type Tree = { root: string; keys: string[] };

const readNodes = (heap: Record<string, HeapEntry>, trees: VisualTree[]): HeapNodes => {
  const treeOf = new Map(trees.map((tree) => [tree.struct, tree]));
  const readNode = (entry: HeapEntry, tree: VisualTree) => {
    const nodeAt = (side: Side) => {
      const key = linkOf(entry, tree, side);
      return key !== null && heap[key]?.typeName === entry.typeName ? key : null;
    };
    const field = entry.value[tree.value];
    const value = field === undefined || field.unset ? null : field.value;
    return { value, left: nodeAt('left'), right: nodeAt('right') };
  };
  return new Map(
    Object.values(heap)
      .sort((a, b) => Number(a.addr) - Number(b.addr))
      .flatMap((entry) => {
        const tree = treeOf.get(entry.typeName);
        return tree === undefined ? [] : [[entry.addr, readNode(entry, tree)] as const];
      })
  );
};

/** Takes `start` and every node it reaches that isn't in `taken` yet. */
const takeFrom = (nodes: HeapNodes, start: string, taken: Set<string>): string[] => {
  const found: string[] = [];
  const pending = [start];
  while (pending.length > 0) {
    const key = pending.pop()!;
    if (!taken.has(key)) {
      taken.add(key);
      found.push(key);
      SIDES.forEach((side) => {
        const child = nodes.get(key)![side];
        if (child !== null) pending.push(child);
      });
    }
  }
  return found;
};

const notReachedByEarlier = (nodes: HeapNodes, keys: string[]) => {
  const taken = new Set<string>();
  return keys.filter((key) => takeFrom(nodes, key, taken).length > 0);
};

/**
 * The nodes no other node leads to, and the lowest address of each cycle nothing outside leads
 * into. Going up the addresses leaves one start for each, plus starts that only a higher address
 * leads to, which going back down removes.
 */
const findRoots = (nodes: HeapNodes) =>
  notReachedByEarlier(nodes, notReachedByEarlier(nodes, [...nodes.keys()]).reverse());

const splitIntoTrees = (nodes: HeapNodes): Tree[] => {
  const rank = new Map([...nodes.keys()].map((key, index) => [key, index]));
  const rankOf = (key: string) => rank.get(key)!;
  const taken = new Set<string>();
  return findRoots(nodes)
    .map((root) => ({ root, reaches: takeFrom(nodes, root, new Set()).length }))
    .sort((a, b) => b.reaches - a.reaches || rankOf(a.root) - rankOf(b.root))
    .map(({ root }) => {
      const keys = takeFrom(nodes, root, taken);
      const lowest = keys.reduce((low, key) => Math.min(low, rankOf(key)), Infinity);
      return { root, keys, lowest, single: keys.length === 1 };
    })
    .sort((a, b) => Number(a.single) - Number(b.single) || a.lowest - b.lowest);
};

/** Every tree on the heap at one step, side by side, with each node drawn once. */
export const drawForest = (heap: Record<string, HeapEntry>, trees: VisualTree[]): Forest => {
  const nodes = readNodes(heap, trees);
  const drawn: Forest['nodes'] = [];
  let nextColumn = 0;
  splitIntoTrees(nodes).forEach(({ root, keys }) => {
    const own = new Map(keys.map((key) => [key, nodes.get(key)!]));
    layOut({ root, nodes: own }).forEach(({ column, depth }, key) => {
      drawn.push({ key, value: own.get(key)!.value, column: nextColumn + column, depth });
    });
    nextColumn += keys.length + 1;
  });
  const edges = drawn.flatMap(({ key }) =>
    SIDES.flatMap((side) => {
      const to = nodes.get(key)![side];
      return to === null ? [] : [{ from: key, side, to }];
    })
  );
  return { nodes: drawn, edges };
};
