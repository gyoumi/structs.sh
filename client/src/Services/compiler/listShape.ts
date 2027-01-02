import type { HeapEntry } from '../debugger/wasm/heap';
import type { VisualList } from '../debugger/wasm/visualSection';
import { asKey } from './treeShape';

export type ListNode = { key: string; value: number; next: string | null };

/** The nodes `head` leads to, in order. */
export type ListShape = { head: string | null; nodes: ListNode[] };

type Heap = Record<string, HeapEntry>;

export const listNodeAt = (heap: Heap, list: VisualList, key: string): ListNode | null => {
  const entry = heap[key];
  if (entry === undefined || entry.typeName !== list.struct) return null;
  const value = entry.value[list.value]?.value;
  return {
    key,
    value: typeof value === 'number' ? value : NaN,
    next: asKey(entry.value[list.next]?.value),
  };
};

/** What the root's pointer to a node holds, or null for NULL. */
export const headOf = (heap: Heap, list: VisualList, root: string | null): string | null => {
  const fields = root === null ? [] : Object.values(heap[root]?.value ?? {});
  return asKey(fields.find(({ typeName }) => list.pointers.includes(typeName))?.value);
};

/** The nodes that `first` leads to, in order, each once. */
export const nodesFrom = (heap: Heap, list: VisualList, first: string | null): ListNode[] => {
  const nodes = new Map<string, ListNode>();
  let next = first;
  while (next !== null && !nodes.has(next)) {
    const node = listNodeAt(heap, list, next);
    if (node === null) break;
    nodes.set(node.key, node);
    next = node.next;
  }
  return [...nodes.values()];
};

export const readList = (heap: Heap, list: VisualList, root: string | null): ListShape => {
  const head = headOf(heap, list, root);
  return { head, nodes: nodesFrom(heap, list, head) };
};
