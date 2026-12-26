import { createRng, type Shape } from './bstStepCases';

// AVL trees for the tests, as shapes: every small one, seeded random ones, and
// the most lopsided ones. The operations to run on each are all the inserts
// and deletes that differ, or random ones of each kind.

export const preorderOf = (root: Shape | null): number[] =>
  root ? [root.value, ...preorderOf(root.left), ...preorderOf(root.right)] : [];

export const inorderOf = (root: Shape | null): number[] =>
  root ? [...inorderOf(root.left), root.value, ...inorderOf(root.right)] : [];

export const postorderOf = (root: Shape | null): number[] =>
  root ? [...postorderOf(root.left), ...postorderOf(root.right), root.value] : [];

/** The values a level at a time, left to right. Inserting them in this order builds `root` with no rotation. */
export const levelsOf = (root: Shape | null): number[] => {
  const levels: number[][] = [];
  const walk = (at: Shape | null, depth: number) => {
    if (at === null) return;
    levels[depth] = [...(levels[depth] ?? []), at.value];
    walk(at.left, depth + 1);
    walk(at.right, depth + 1);
  };
  walk(root, 0);
  return levels.flat();
};

export const heightOf = (root: Shape | null): number =>
  root ? 1 + Math.max(heightOf(root.left), heightOf(root.right)) : 0;

/** A tree with no values yet. */
type Bare = { left: Bare | null; right: Bare | null };

/** The shape with values 10, 20, 30, ... in order, so there is room for a new value anywhere. */
const numbered = (root: Bare | null): Shape | null => {
  let count = 0;
  const number = (at: Bare | null): Shape | null => {
    if (at === null) return null;
    const left = number(at.left);
    count += 1;
    const value = 10 * count;
    return { value, left, right: number(at.right) };
  };
  return number(root);
};

const barePairs = (lefts: (Bare | null)[], rights: (Bare | null)[]): Bare[] =>
  lefts.flatMap((left) => rights.map((right) => ({ left, right })));

const bareHeight = (root: Bare | null): number =>
  root ? 1 + Math.max(bareHeight(root.left), bareHeight(root.right)) : 0;

const bareShapes = (nodes: number): (Bare | null)[] =>
  nodes === 0
    ? [null]
    : Array.from({ length: nodes }, (_, left) =>
        barePairs(bareShapes(left), bareShapes(nodes - 1 - left))
      )
        .flat()
        .filter(({ left, right }) => Math.abs(bareHeight(left) - bareHeight(right)) <= 1);

/** Every AVL tree of exactly `nodes` nodes. */
export const everyAvlTree = (nodes: number) => bareShapes(nodes).map(numbered);

const randomBare = (next: (n: number) => number, height: number): Bare | null => {
  if (height <= 0) return null;
  // Both sides as tall, or one of them a level shorter.
  const [left, right] = [
    [1, 1],
    [1, 2],
    [2, 1],
  ][next(3)];
  return { left: randomBare(next, height - left), right: randomBare(next, height - right) };
};

export type AvlOp = { command: 'insert' | 'delete'; value: number };

export type AvlCase = { label: string; tree: Shape | null; op: AvlOp };

const KINDS = [
  'insert a new value',
  'insert a duplicate',
  'delete a value',
  'delete a missing value',
];

const caseOf = (from: string, tree: Shape | null, command: AvlOp['command'], value: number) => ({
  label: `${from}: ${command}(${value}) on [${preorderOf(tree)}]`,
  tree,
  op: { command, value },
});

/** Every insert and delete of a value in the tree, and one in each gap between its values. */
export const everyOperationOn = (tree: Shape | null): AvlCase[] => {
  const values = inorderOf(tree);
  const gaps = Array.from({ length: values.length + 1 }, (_, i) => 10 * i + 5);
  return (['insert', 'delete'] as const).flatMap((command) =>
    [...values, ...gaps].map((value) => caseOf(`${values.length} nodes`, tree, command, value))
  );
};

/** `count` random AVL trees of 1 to 25 nodes, going through the four kinds of insert and delete. */
export const randomAvlCases = (seedStart: number, count: number): AvlCase[] =>
  Array.from({ length: count }, (_, index) => {
    const seed = seedStart + index;
    const next = createRng(seed);
    // Seeds one apart give first numbers close together.
    next(1);
    next(1);
    const height = 1 + (Math.floor(index / KINDS.length) % 5);
    let tree = numbered(randomBare(next, height));
    while (inorderOf(tree).length > 25) tree = numbered(randomBare(next, height));
    const values = inorderOf(tree);
    const kind = KINDS[index % KINDS.length];
    const inTree = kind === 'insert a duplicate' || kind === 'delete a value';
    const value = inTree ? values[next(values.length)] : 10 * next(values.length + 1) + 5;
    return caseOf(
      `seed ${seed}, ${kind}`,
      tree,
      kind.startsWith('insert') ? 'insert' : 'delete',
      value
    );
  });

const lopsided = (height: number, taller: 'left' | 'right'): Bare | null => {
  if (height <= 0) return null;
  const tall = lopsided(height - 1, taller);
  const short = lopsided(height - 2, taller);
  return taller === 'left' ? { left: tall, right: short } : { left: short, right: tall };
};

/** The fewest nodes an AVL tree this tall can have, so that one delete can rotate at every level. */
export const lopsidedAvlTree = (height: number, taller: 'left' | 'right') =>
  numbered(lopsided(height, taller));
