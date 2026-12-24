import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import type { HeapEntry, Recording, Step } from '../../debugger/wasm/recording';
import type { Value } from '../../debugger/wasm/values';
import type { VisualTree } from '../../debugger/wasm/visualSection';
import { drawForest, type Forest } from '../drawForest';

// Helpers for drawForest's tests (docs/structs-compiler.md, section 10).
//
// A drawing is written by value, not by address:
//   nodes '40@0,1 50@1,0 70@2,1'  each node as value@column,depth, in the order drawn
//   edges '50↙40 50↘70'            each edge as from↙to (left) or from↘to (right), in order
// A string value keeps its quotes ('"ab"'). When two nodes have the same value,
// each is written value#address.

export type Heap = Record<string, HeapEntry>;
export type Drawing = { nodes: string; edges: string };

export const NODE: VisualTree = {
  struct: 'struct node',
  value: 'value',
  left: 'left',
  right: 'right',
};

export const address = (n: number) => `0x${n.toString(16)}`;

const plain = (value: Value) =>
  typeof value === 'string' ? value : value === null ? 'null' : JSON.stringify(value);

/** Each drawn node's name in the notation, by key. */
const namesOf = (forest: Forest) => {
  const counts = new Map<string, number>();
  forest.nodes.forEach(({ value }) =>
    counts.set(plain(value), (counts.get(plain(value)) ?? 0) + 1)
  );
  return new Map(
    forest.nodes.map(({ key, value }) => [
      key,
      (counts.get(plain(value)) ?? 0) > 1 ? `${plain(value)}#${key}` : plain(value),
    ])
  );
};

export const drawingOf = (forest: Forest): Drawing => {
  const names = namesOf(forest);
  const name = (key: string) => names.get(key) ?? `(undrawn ${key})`;
  return {
    nodes: forest.nodes
      .map(({ key, column, depth }) => `${name(key)}@${column},${depth}`)
      .join(' '),
    edges: forest.edges
      .map(({ from, side, to }) => `${name(from)}${side === 'left' ? '↙' : '↘'}${name(to)}`)
      .join(' '),
  };
};

export const showDrawing = ({ nodes, edges }: Drawing) => `nodes '${nodes}'\n    edges '${edges}'`;

const fieldText = (entry: HeapEntry) =>
  Object.entries(entry.value)
    .map(([field, { value }]) => `${field}=${plain(value)}`)
    .join(' ');

/** The heap, one entry a line, for messages. */
export const showHeap = (heap: Heap) =>
  Object.values(heap)
    .map((entry) => `    ${entry.addr} ${entry.typeName} {${fieldText(entry)}}`)
    .join('\n') || '    (empty)';

/** A hand-written node: [address, value, left, right], with 0 for NULL. */
export type HandNode = [number, Value, number, number];

/** A heap of hand-written nodes of `tree`'s struct, keyed like a recording's heap. */
export const heapOf = (nodes: HandNode[], tree: VisualTree = NODE): Heap =>
  Object.fromEntries(
    nodes.map(([at, value, left, right]) => [
      address(at),
      {
        addr: address(at),
        typeName: tree.struct,
        value: {
          [tree.value]: { typeName: 'int', value },
          [tree.left]: { typeName: `${tree.struct} *`, value: address(left) },
          [tree.right]: { typeName: `${tree.struct} *`, value: address(right) },
        },
      },
    ])
  );

/**
 * What every drawing must be, whatever the shape (section 10): every heap entry
 * of a tree struct drawn once with its value as recorded, columns rising, and
 * exactly the links to a node of the same struct as edges, by the parent's
 * column, left before right. Returns what's wrong, or nothing.
 */
export const forestProblems = (heap: Heap, trees: VisualTree[], forest: Forest): string[] => {
  const problems: string[] = [];
  const treeOf = new Map(trees.map((tree) => [tree.struct, tree]));
  const wanted = Object.keys(heap)
    .filter((key) => treeOf.has(heap[key].typeName))
    .sort();
  const drawn = forest.nodes.map(({ key }) => key).sort();
  if (!isDeepStrictEqual(drawn, wanted)) {
    problems.push(
      `drew the nodes at [${drawn.join(', ')}], but the tree nodes on the heap are at [${wanted.join(', ')}]`
    );
  }
  forest.nodes.forEach(({ key, value }) => {
    const entry = heap[key];
    const tree = entry && treeOf.get(entry.typeName);
    const field = tree && entry.value[tree.value];
    // Section 12: a value never written is drawn as null.
    const expected = field && 'unset' in field && field.unset === true ? null : field?.value;
    if (tree && !isDeepStrictEqual(value, expected)) {
      problems.push(
        `node ${key} has value ${JSON.stringify(value)}, but its ${tree.value} field is ${JSON.stringify(field?.value)}${expected === null ? ', never written, so null' : ''}`
      );
    }
  });
  forest.nodes.forEach(({ key, column, depth }, i) => {
    if (!Number.isInteger(column) || !Number.isInteger(depth) || column < 0 || depth < 0) {
      problems.push(`node ${key} is at column ${column}, depth ${depth}`);
    }
    if (i > 0 && column <= forest.nodes[i - 1].column) {
      problems.push(
        `nodes aren't by column: ${forest.nodes[i - 1].key} at column ${forest.nodes[i - 1].column} comes before ${key} at column ${column}`
      );
    }
  });
  const columnOf = new Map(forest.nodes.map(({ key, column }) => [key, column]));
  const links = wanted.flatMap((key) => {
    const entry = heap[key];
    const tree = treeOf.get(entry.typeName)!;
    return (['left', 'right'] as const)
      .map((side) => ({ from: key, side, to: entry.value[tree[side]]?.value }))
      .filter(
        (edge): edge is Forest['edges'][number] =>
          typeof edge.to === 'string' && heap[edge.to]?.typeName === entry.typeName
      );
  });
  links.sort(
    (a, b) =>
      (columnOf.get(a.from) ?? -1) - (columnOf.get(b.from) ?? -1) ||
      Number(a.side === 'right') - Number(b.side === 'right')
  );
  const show = (edges: Forest['edges']) =>
    edges.map(({ from, side, to }) => `${from}-${side}->${to}`).join(' ') || '(none)';
  if (!isDeepStrictEqual(forest.edges, links)) {
    problems.push(`edges are ${show(forest.edges)}, but should be ${show(links)}`);
  }
  return problems;
};

/**
 * Draws `heap` for a test to compare with `expected`: `actual` is the drawing
 * and forestProblems' list, `expected` the drawing with no problems, and
 * `message` says what was drawn. `input` says what the heap is, `behaviour`
 * what's checked.
 */
export const checkDrawing = (
  input: string,
  behaviour: string,
  heap: Heap,
  expected: Drawing,
  trees: VisualTree[] = [NODE]
) => {
  const forest = drawForest(heap, trees);
  const drawing = drawingOf(forest);
  return {
    actual: { ...drawing, problems: forestProblems(heap, trees, forest) },
    expected: { ...expected, problems: [] as string[] },
    message: [
      `${input}: ${behaviour}`,
      `  The heap:\n${showHeap(heap)}`,
      `  Expected ${showDrawing(expected)}`,
      `  Actual   ${showDrawing(drawing)}`,
      '  (problems lists what any drawing must have: see forestProblems)',
    ].join('\n'),
  };
};

/** The first place `actual` differs from `expected`, or null. */
export const firstDifference = <T>(actual: T[], expected: (i: number) => T) => {
  const i = actual.findIndex((item, j) => !isDeepStrictEqual(item, expected(j)));
  return i < 0
    ? null
    : `item ${i} is ${JSON.stringify(actual[i])}, expected ${JSON.stringify(expected(i))}`;
};

/** Freezes an object and everything in it, so any change to it throws. */
export const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
};

/** A C file in ../fixtures. */
export const fixtureSource = (name: string) =>
  readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');

/** The line a `// @marker` comment ends. */
export const markerLine = (source: string, marker: string) => {
  const index = source.split('\n').findIndex((text) => text.endsWith(`// @${marker}`));
  if (index < 0) throw new Error(`no line ends with // @${marker}`);
  return index + 1;
};

export const stepName = (step: Step) => `${step.function}:${step.line}`;

/** The `nth` step (from 1) on `line`, failing with the steps taken if there's none. */
export const stepOn = (recording: Recording, line: number, nth = 1): Step => {
  const steps = recording.steps.filter((step) => step.line === line);
  if (!steps[nth - 1]) {
    throw new Error(
      `no step ${nth} on line ${line}; the steps: ${recording.steps.map(stepName).join(' ')}`
    );
  }
  return steps[nth - 1];
};

/**
 * Pairs each wasm stop with the GDB stop on the same line, keeping both in
 * order and pairing as many as possible (a longest common subsequence), the
 * same rule e2e/support/gdb-recording.ts's pairStops uses. Returns
 * [wasm index, GDB index] pairs.
 */
export const pairStops = (wasm: number[], gdb: number[]): [number, number][] => {
  const longest = Array.from({ length: wasm.length + 1 }, () =>
    new Array<number>(gdb.length + 1).fill(0)
  );
  for (let w = wasm.length - 1; w >= 0; w -= 1) {
    for (let g = gdb.length - 1; g >= 0; g -= 1) {
      longest[w][g] =
        wasm[w] === gdb[g]
          ? longest[w + 1][g + 1] + 1
          : Math.max(longest[w + 1][g], longest[w][g + 1]);
    }
  }
  const pairs: [number, number][] = [];
  let w = 0;
  let g = 0;
  while (w < wasm.length && g < gdb.length) {
    if (wasm[w] === gdb[g]) {
      pairs.push([w, g]);
      w += 1;
      g += 1;
    } else if (longest[w + 1][g] >= longest[w][g + 1]) {
      w += 1;
    } else {
      g += 1;
    }
  }
  return pairs;
};
