import type { Op } from './bstStepParity';

// Seeded random trees and operations for the BSTStepAnimationProducer parity
// tests. Each case asks for one kind of operation on one shape of tree (a
// "class"), so every class is sure to occur; the tree and the value are random.

type Shape = { value: number; left: Shape | null; right: Shape | null };

const LCG_MODULUS = 2147483647;
const LCG_MULTIPLIER = 48271;

/** Park-Miller LCG, as in sortingParity's seededCases. */
const createRng = (seed: number) => {
  let state = (seed % (LCG_MODULUS - 1)) + 1;
  return (maxExclusive: number) => {
    state = (state * LCG_MULTIPLIER) % LCG_MODULUS;
    return state % maxExclusive;
  };
};

const insertShape = (root: Shape | null, value: number): Shape => {
  if (root === null) return { value, left: null, right: null };
  if (value < root.value) return { ...root, left: insertShape(root.left, value) };
  if (value > root.value) return { ...root, right: insertShape(root.right, value) };
  return root;
};

export const shapeOf = (data: number[]) =>
  data.reduce<Shape | null>((root, value) => insertShape(root, value), null);

const find = (root: Shape | null, value: number): Shape | null => {
  if (root === null || root.value === value) return root;
  return find(value < root.value ? root.left : root.right, value);
};

/** What `op` does to the tree `data` builds, in the words the coverage check uses. */
export const classOf = (data: number[], { command, args: [value] }: Op): string => {
  const root = shapeOf(data);
  const node = value === undefined ? null : find(root, value);
  switch (command) {
    case 'insert':
      if (root === null) return 'insert into an empty tree';
      return node ? 'insert a value already there' : 'insert a new value';
    case 'delete': {
      if (node === null) return 'delete a missing value';
      if (!node.left && !node.right) return 'delete a leaf';
      if (!node.left || !node.right) return 'delete a node with one child';
      if (!node.right.left) return 'delete with two children, tree_join moves 1 link';
      let curr = node.right;
      while (curr.left) curr = curr.left;
      return curr.right
        ? 'delete with two children, tree_join moves 3 links, the smallest has a right child'
        : 'delete with two children, tree_join moves 3 links, the smallest has no right child';
    }
    case 'rotateLeft':
    case 'rotateRight': {
      const [up, inner] = command === 'rotateLeft' ? ['right', 'left'] : ['left', 'right'];
      if (node === null) return `${command} a missing value`;
      const child = node[up as 'left' | 'right'];
      if (child === null) return `${command} with no ${up} child`;
      return child[inner as 'left' | 'right']
        ? `${command} with an inner child`
        : `${command} without an inner child`;
    }
    default:
      return `${command} of a non-empty tree`;
  }
};

export const CLASSES: Record<string, string[]> = {
  insert: ['insert a new value', 'insert a value already there', 'insert into an empty tree'],
  delete: [
    'delete a leaf',
    'delete a node with one child',
    'delete with two children, tree_join moves 1 link',
    'delete with two children, tree_join moves 3 links, the smallest has no right child',
    'delete with two children, tree_join moves 3 links, the smallest has a right child',
    'delete a missing value',
  ],
  rotateLeft: [
    'rotateLeft with an inner child',
    'rotateLeft without an inner child',
    'rotateLeft with no right child',
    'rotateLeft a missing value',
  ],
  rotateRight: [
    'rotateRight with an inner child',
    'rotateRight without an inner child',
    'rotateRight with no left child',
    'rotateRight a missing value',
  ],
  inorderTraversal: ['inorderTraversal of a non-empty tree'],
  preorderTraversal: ['preorderTraversal of a non-empty tree'],
  postorderTraversal: ['postorderTraversal of a non-empty tree'],
};

export const KINDS = Object.keys(CLASSES);

/** `count` distinct values from 1 to 99, in random order. */
const randomData = (next: (n: number) => number, count: number) => {
  const pool = Array.from({ length: 99 }, (_, i) => i + 1);
  return Array.from({ length: count }, () => pool.splice(next(pool.length), 1)[0]);
};

const randomOp = (next: (n: number) => number, data: number[]): Op => {
  const command = KINDS[next(KINDS.length)];
  if (command.endsWith('Traversal')) return { command, args: [] };
  const existing = next(4) !== 0 && data.length > 0;
  return { command, args: [existing ? data[next(data.length)] : 1 + next(99)] };
};

export type RandomCase = { seed: number; data: number[]; op: Op; wanted: string };

/**
 * `perKind` cases of each of the 7 operations, cycling through each one's
 * classes. A case draws random trees of 3 to 12 nodes until one has a node of
 * its class, and runs its operation on a random such node.
 */
export const randomCases = (seedStart: number, perKind: number): RandomCase[] =>
  Array.from({ length: perKind * KINDS.length }, (_, index) => {
    const seed = seedStart + index;
    const command = KINDS[index % KINDS.length];
    const classes = CLASSES[command];
    const wanted = classes[Math.floor(index / KINDS.length) % classes.length];
    const next = createRng(seed);
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const data = wanted.includes('empty tree') ? [] : randomData(next, 3 + next(10));
      const values = wanted.includes('missing') ? [1 + next(99)] : data;
      const args = command.endsWith('Traversal') ? [] : [values[next(values.length)]];
      const insertArgs =
        wanted === 'insert a new value' || wanted === 'insert into an empty tree'
          ? [1 + next(99)]
          : args;
      const op = { command, args: command === 'insert' ? insertArgs : args };
      if (classOf(data, op) === wanted) return { seed, data, op, wanted };
    }
    throw new Error(`seed ${seed}: no random tree of 3 to 12 nodes gave the case "${wanted}"`);
  });

export type RandomSequence = { seed: number; data: number[]; ops: Op[] };

/** Random trees of 3 to 12 nodes, each with `length` random operations, of any kind. */
export const randomSequences = (seedStart: number, count: number, length: number) =>
  Array.from({ length: count }, (_, index): RandomSequence => {
    const seed = seedStart + index;
    const next = createRng(seed);
    const data = randomData(next, 3 + next(10));
    let values = [...data];
    const ops = Array.from({ length }, () => {
      const op = randomOp(next, values);
      const [value] = op.args;
      if (op.command === 'insert' && !values.includes(value)) values = [...values, value];
      if (op.command === 'delete') values = values.filter((v) => v !== value);
      return op;
    });
    return { seed, data, ops };
  });

/** `count` values from 1 to 30 for insertAll, with repeats. */
export const randomInserts = (seed: number, count: number) => {
  const next = createRng(seed);
  return Array.from({ length: count }, () => 1 + next(30));
};
