import type { HeapEntry } from '../debugger/wasm/heap';
import type { VisualTree } from '../debugger/wasm/visualSection';
import { isTreeNode, linkOf, type Side, SIDES } from './treeShape';

export type Link = { from: string; side: Side; to: string | null };

export type HeapChange = {
  created: string[];
  freed: string[];
  links: Link[];
  values: { key: string; value: number }[];
};

type Heap = Record<string, HeapEntry>;

/** What changed in the tree's nodes between two heaps. */
export const heapChange = (before: Heap, after: Heap, tree: VisualTree): HeapChange => {
  const change: HeapChange = { created: [], freed: [], links: [], values: [] };
  Object.values(before).forEach((entry) => {
    if (!isTreeNode(entry, tree)) return;
    const then = after[entry.addr];
    if (!isTreeNode(then, tree)) {
      change.freed.push(entry.addr);
      return;
    }
    if (then === entry) return;
    SIDES.forEach((side) => {
      const old = linkOf(entry, tree, side);
      const link = { from: entry.addr, side, to: linkOf(then, tree, side) };
      if (link.to !== old) change.links.push(link);
    });
    const value = then.value[tree.value]?.value;
    if (typeof value === 'number' && value !== entry.value[tree.value]?.value) {
      change.values.push({ key: entry.addr, value });
    }
  });
  Object.values(after).forEach((entry) => {
    if (isTreeNode(entry, tree) && !isTreeNode(before[entry.addr], tree)) {
      change.created.push(entry.addr);
    }
  });
  return change;
};

export const changesNothing = ({ created, freed, links, values }: HeapChange) =>
  created.length + freed.length + links.length + values.length === 0;
