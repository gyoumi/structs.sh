import type { AvlOp } from '@/test/avlCases';
import { levelsOf } from '@/test/avlCases';
import type { Shape } from '@/test/bstStepCases';
import type { Session } from '../../debugger/wasm/session';

// avl.c's tree as it is in memory, for the AVL tests.

type HeapNode = {
  key: string;
  value: number;
  height: number;
  left: HeapNode | null;
  right: HeapNode | null;
};

export type AvlInMemory = {
  tree: Shape | null;
  /** Each node's address by value. */
  keys: Record<string, string>;
  /** What stops it from being a valid AVL tree with the right heights, one line each. */
  problems: string[];
};

/** Reads the tree from the heap of preorder_traversal's first step, which its root reaches. */
export const readAvl = (session: Session): AvlInMemory => {
  const root = session.root();
  const live = session.snapshot().allocations.length;
  if (root === null) {
    return {
      tree: null,
      keys: {},
      problems: live === 0 ? [] : [`the tree is empty, but ${live} allocations were never freed`],
    };
  }
  const run = session.call('preorder_traversal');
  const { heap } = run.steps[0];
  const problems: string[] = [];
  const keys: Record<string, string> = {};
  let count = 0;

  const nodeAt = (key: string, depth: number): HeapNode | null => {
    if (key === '0x0') return null;
    const fields = heap[key]?.value;
    if (!fields || depth > 40) {
      throw new Error(`Reading avl.c's tree: ${key} at depth ${depth} isn't a node on the heap`);
    }
    count += 1;
    const value = fields.value.value as number;
    if (`${value}` in keys) problems.push(`two nodes hold ${value}`);
    keys[value] = key;
    return {
      key,
      value,
      height: fields.height.value as number,
      left: nodeAt(fields.left.value as string, depth + 1),
      right: nodeAt(fields.right.value as string, depth + 1),
    };
  };

  /** The real height of the subtree at `at`, whose values must be between `low` and `high`. */
  const check = (at: HeapNode | null, low: number, high: number): number => {
    if (at === null) return 0;
    const { value, height } = at;
    if (value <= low || value >= high) {
      problems.push(`${value} is out of order: its place is for values between ${low} and ${high}`);
    }
    const [left, right] = [check(at.left, low, value), check(at.right, value, high)];
    if (Math.abs(left - right) > 1) {
      problems.push(`${value} isn't balanced: left height ${left}, right height ${right}`);
    }
    const real = 1 + Math.max(left, right);
    if (height !== real) problems.push(`${value} stores height ${height}, its height is ${real}`);
    return real;
  };

  const shape = (at: HeapNode | null): Shape | null =>
    at && { value: at.value, left: shape(at.left), right: shape(at.right) };

  const top = nodeAt(root, 0);
  check(top, -Infinity, Infinity);
  if (live !== count) problems.push(`${count} nodes in the tree, but ${live} allocations are live`);
  return { tree: shape(top), keys, problems };
};

/** Makes `tree` the session's tree, starting from its `empty` snapshot, with inserts that never rotate. */
export const buildAvl = (
  session: Session,
  empty: ReturnType<Session['snapshot']>,
  tree: Shape | null
) => {
  session.restore(empty);
  levelsOf(tree).forEach((value) => {
    const end = session.apply('insert', value);
    if (!('returned' in end)) {
      throw new Error(`avl.c: insert(${value}) didn't return: ${JSON.stringify(end)}`);
    }
  });
};

export const describeOp = ({ command, value }: AvlOp) => `${command}(${value})`;
