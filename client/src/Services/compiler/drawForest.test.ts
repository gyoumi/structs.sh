import { describe, expect, it } from 'vitest';
import { drawForest } from './drawForest';
import {
  address,
  deepFreeze,
  drawingOf,
  checkDrawing,
  firstDifference,
  forestProblems,
  heapOf,
  NODE,
  showDrawing,
  type HandNode,
  type Heap,
} from './__tests__/forestTestKit';

// drawForest on hand-written heaps (docs/structs-compiler.md, section 10), for
// what's awkward to reach in C: addresses picked so that comparing them as
// text and as numbers disagree, shapes too big to record, and heaps a test
// controls exactly. Which root takes which node, cycles' roots and the order
// of trees are in drawForest.roots.test.ts, and recorded C programs in
// drawForest.programs.test.ts.
// Each heap is [address, value, left, right] with 0 for NULL, and each
// drawing was worked out by hand from the spec.

describe('drawForest on hand-written heaps', () => {
  it('an empty heap draws nothing', () => {
    expect(drawForest({}, [NODE]), 'heap {}: no nodes and no edges').toEqual({
      nodes: [],
      edges: [],
    });
  });

  it('keeps the key and value as the heap has them: null, 0, a char array, a negative double', () => {
    const heap = heapOf([
      [0x100, null, 0, 0],
      [0x200, 0, 0, 0],
      [0x300, '"ab"', 0, 0],
      [0x400, -2.5, 0, 0],
    ]);
    const { nodes } = drawForest(heap, [NODE]);
    expect(
      nodes.map(({ key, value }) => ({ key, value })),
      'four unlinked nodes at 0x100..0x400 holding null, 0, "ab" and -2.5: each key and value unchanged, singles by address'
    ).toEqual([
      { key: '0x100', value: null },
      { key: '0x200', value: 0 },
      { key: '0x300', value: '"ab"' },
      { key: '0x400', value: -2.5 },
    ]);
  });

  it('gives a value that was never written as null, a 0 written as 0, and follows a link never written by its value', () => {
    // Section 12: a field none of whose bytes were written has unset: true.
    const heap = heapOf([
      [0x100, 0, 0x200, 0],
      [0x200, 0, 0, 0],
    ]);
    const unset = (field: Heap[string]['value'][string]) => Object.assign(field, { unset: true });
    unset(heap['0x100'].value.value);
    unset(heap['0x100'].value.left);
    const forest = drawForest(heap, [NODE]);
    expect(
      forest.nodes.map(({ key, value }) => ({ key, value })),
      'node 0x100 whose value (0 in memory) and left (0x200) were never written, over node 0x200 holding a 0 that was written: each key and value'
    ).toEqual([
      { key: '0x200', value: 0 },
      { key: '0x100', value: null },
    ]);
    expect(
      forest.edges,
      'the same heap: 0x100’s left was never written but holds 0x200, so it’s still an edge'
    ).toEqual([{ from: '0x100', side: 'left', to: '0x200' }]);
  });

  it('a link to an address that holds another struct, or nothing, isn’t an edge', () => {
    const heap: Heap = {
      ...heapOf([[0x1000, 1, 0x2000, 0x1234]]),
      '0x2000': {
        addr: '0x2000',
        typeName: 'struct twig',
        value: { value: { typeName: 'int', value: 2 }, left: { typeName: 'x', value: '0x1000' } },
      },
    };
    const check = checkDrawing(
      'node 1 at 0x1000, left → a struct twig at 0x2000 (which links back), right → 0x1234 (not on the heap)',
      'only struct node is drawn, with no edges, and the twig’s link doesn’t stop it being a root',
      heap,
      { nodes: '1@0,0', edges: '' }
    );
    expect(check.actual, check.message).toEqual(check.expected);
  });

  it('a heap entry of another struct with the same field names isn’t drawn', () => {
    const heap: Heap = {
      ...heapOf([[0x1000, 1, 0, 0]]),
      ...heapOf([[0x2000, 2, 0x1000, 0]], { ...NODE, struct: 'struct other' }),
    };
    const check = checkDrawing(
      'struct node 1 at 0x1000; struct other 2 at 0x2000 whose left → 0x1000',
      'only struct node, one of `trees`, is drawn',
      heap,
      { nodes: '1@0,0', edges: '' }
    );
    expect(check.actual, check.message).toEqual(check.expected);
  });
});

describe('drawForest orders trees by address as numbers, not text', () => {
  it('two trees: 0x9000 comes before 0x10000', () => {
    const heap = heapOf([
      [0x10000, 1, 0x10010, 0],
      [0x10010, 2, 0, 0],
      [0x9000, 3, 0, 0x9010],
      [0x9010, 4, 0, 0],
    ]);
    const check = checkDrawing(
      'tree 1(left 2) at 0x10000, tree 3(right 4) at 0x9000',
      'the tree at 0x9000 first, then an empty column, then the one at 0x10000',
      heap,
      { nodes: '3@0,0 4@1,1 2@3,1 1@4,0', edges: '3↘4 1↙2' }
    );
    expect(check.actual, check.message).toEqual(check.expected);
  });

  it('single nodes: 0x9000, 0xa000, then 0x10000, an empty column between each', () => {
    const heap = heapOf([
      [0x10000, 1, 0, 0],
      [0x9000, 2, 0, 0],
      [0xa000, 3, 0, 0],
    ]);
    const check = checkDrawing(
      'unlinked nodes 1 at 0x10000, 2 at 0x9000, 3 at 0xa000',
      'by address',
      heap,
      {
        nodes: '2@0,0 3@2,0 1@4,0',
        edges: '',
      }
    );
    expect(check.actual, check.message).toEqual(check.expected);
  });

  it('a tree of two nodes comes before a single node at a lower address', () => {
    const heap = heapOf([
      [0x10000, 1, 0x10010, 0],
      [0x10010, 2, 0, 0],
      [0x9000, 3, 0, 0],
    ]);
    const check = checkDrawing(
      'tree 1(left 2) at 0x10000, unlinked 3 at 0x9000',
      'trees that took two or more nodes first',
      heap,
      { nodes: '2@0,1 1@1,0 3@3,0', edges: '1↙2' }
    );
    expect(check.actual, check.message).toEqual(check.expected);
  });

  it('two roots that reach as many nodes: the lower address, 0x9000, takes the shared node', () => {
    const heap = heapOf([
      [0x10000, 2, 0x20000, 0],
      [0x9000, 1, 0, 0x20000],
      [0x20000, 3, 0, 0],
    ]);
    const check = checkDrawing(
      '2 at 0x10000 left → 3, and 1 at 0x9000 right → 3 (3 at 0x20000)',
      'both reach two nodes, so 0x9000 is taken first and 3 is placed under it; 2 is left a single node',
      heap,
      { nodes: '1@0,0 3@1,1 2@3,0', edges: '1↘3 2↙3' }
    );
    expect(check.actual, check.message).toEqual(check.expected);
  });

  it('a cycle with no root: the lower address, 0x9000, becomes its root', () => {
    const heap = heapOf([
      [0x10000, 1, 0x9000, 0],
      [0x9000, 2, 0, 0x10000],
    ]);
    const check = checkDrawing(
      '1 at 0x10000 left → 2, 2 at 0x9000 right → 1',
      'nothing outside the cycle leads into it, so its lowest address, 2 at 0x9000, is its root, and the link back up is still an edge',
      heap,
      { nodes: '2@0,0 1@1,1', edges: '2↘1 1↙2' }
    );
    expect(check.actual, check.message).toEqual(check.expected);
  });
});

describe('drawForest roots and places', () => {
  it('the root that reaches the most takes a shared node, though another root has a lower address', () => {
    const heap = heapOf([
      [0x1000, 2, 0, 0x4000],
      [0x2000, 1, 0x3000, 0x4000],
      [0x3000, 3, 0, 0],
      [0x4000, 4, 0x5000, 0],
      [0x5000, 5, 0, 0],
    ]);
    const check = checkDrawing(
      '2 at 0x1000 right → 4; 1 at 0x2000 left → 3, right → 4; 4 left → 5',
      '1 reaches 4 nodes and 2 reaches 3, so 1 takes 4 and 5, and 2 is a single node after the tree',
      heap,
      { nodes: '3@0,1 1@1,0 5@2,2 4@3,1 2@5,0', edges: '1↙3 1↘4 4↙5 2↘4' }
    );
    expect(check.actual, check.message).toEqual(check.expected);
  });

  it('a link to itself doesn’t stop a node being a root', () => {
    const heap = heapOf([
      [0x1000, 1, 0x1000, 0x3000],
      [0x2000, 2, 0x3000, 0],
      [0x3000, 3, 0, 0],
    ]);
    const check = checkDrawing(
      '1 at 0x1000 left → itself, right → 3; 2 at 0x2000 left → 3',
      'no other node links to 1, so 1 and 2 are both roots reaching two nodes, and 1, at the lower address, takes 3',
      heap,
      { nodes: '1@0,0 3@1,1 2@3,0', edges: '1↙1 1↘3 2↙3' }
    );
    expect(check.actual, check.message).toEqual(check.expected);
  });

  it('a node reached two ways is placed where a left-first walk first meets it', () => {
    const heap = heapOf([
      [0x1000, 1, 0x2000, 0x3000],
      [0x2000, 2, 0, 0x3000],
      [0x3000, 3, 0, 0],
    ]);
    const check = checkDrawing(
      '1 left → 2, right → 3; 2 right → 3',
      '3 is met first through 2, so it hangs right of 2 at depth 2, and 1’s right link is still an edge',
      heap,
      { nodes: '2@0,1 3@1,2 1@2,0', edges: '2↘3 1↙2 1↘3' }
    );
    expect(check.actual, check.message).toEqual(check.expected);
  });
});

describe('drawForest on a long branch', () => {
  const COUNT = 20_000;
  const TIME_LIMIT_MS = 2_000;
  const branch = (side: 'left' | 'right') =>
    heapOf(
      Array.from({ length: COUNT }, (_, i) => {
        const next = i + 1 < COUNT ? 0x10000 + 16 * (i + 1) : 0;
        return [0x10000 + 16 * i, i, side === 'left' ? next : 0, side === 'right' ? next : 0];
      })
    );

  it.each(['left', 'right'] as const)(
    'a %s-only branch of 20,000 nodes is drawn without overflowing the stack, in under 2 s',
    (side) => {
      const heap = branch(side);
      const started = performance.now();
      const forest = drawForest(heap, [NODE]);
      const took = performance.now() - started;
      const input = `nodes 0..19999 at 0x10000 + 16i, each ${side} → the next`;
      const at = (value: number) => address(0x10000 + 16 * value);
      const nodeAt = (column: number) => {
        const value = side === 'left' ? COUNT - 1 - column : column;
        return { key: at(value), value, column, depth: value };
      };
      const edgeAt = (i: number) => {
        const parent = side === 'left' ? COUNT - 2 - i : i;
        return { from: at(parent), side, to: at(parent + 1) };
      };
      expect(forest.nodes.length, `${input}: every node drawn`).toBe(COUNT);
      expect(
        firstDifference(forest.nodes, nodeAt),
        `${input}: node i at depth i, and column ${side === 'left' ? '19999 - i' : 'i'}`
      ).toBeNull();
      expect(forest.edges.length, `${input}: an edge for every link`).toBe(COUNT - 1);
      expect(
        firstDifference(forest.edges, edgeAt),
        `${input}: edges by the parent’s column`
      ).toBeNull();
      expect(took, `${input}: drawing took ${Math.round(took)} ms`).toBeLessThan(TIME_LIMIT_MS);
    }
  );
});

describe('drawForest on 20,000 nodes in a cycle or apart', () => {
  const COUNT = 20_000;
  // Work done for every node once per root or per tree takes far longer.
  const TIME_LIMIT_MS = 2_000;
  const at = (i: number) => address(0x10000 + 16 * i);

  const timed = (nodes: HandNode[]) => {
    const heap = heapOf(nodes);
    const started = performance.now();
    const forest = drawForest(heap, [NODE]);
    return { forest, took: performance.now() - started };
  };

  it('a cycle of 20,000 nodes is rooted at its lowest address, in under 2 s', () => {
    const input = 'nodes 0..19999 at 0x10000 + 16i, each right → the next, and 19999 right → 0';
    const { forest, took } = timed(
      Array.from({ length: COUNT }, (_, i) => [
        0x10000 + 16 * i,
        i,
        0,
        0x10000 + 16 * ((i + 1) % COUNT),
      ])
    );
    expect(forest.nodes.length, `${input}: every node drawn`).toBe(COUNT);
    expect(
      firstDifference(forest.nodes, (i) => ({ key: at(i), value: i, column: i, depth: i })),
      `${input}: nothing outside leads into the cycle, so 0, its lowest address, is the root, and node i is at column i, depth i`
    ).toBeNull();
    expect(forest.edges.length, `${input}: an edge for every link`).toBe(COUNT);
    expect(
      firstDifference(forest.edges, (i) => ({
        from: at(i),
        side: 'right',
        to: at((i + 1) % COUNT),
      })),
      `${input}: edges by the parent’s column, the link back up to 0 last`
    ).toBeNull();
    expect(took, `${input}: drawing took ${Math.round(took)} ms`).toBeLessThan(TIME_LIMIT_MS);
  });

  it('20,000 single nodes are drawn by address, in under 2 s', () => {
    const input =
      'unlinked nodes 0..19999 at 0x10000 + 16i, put on the heap in the order 7919i mod 20000';
    const { forest, took } = timed(
      Array.from({ length: COUNT }, (_, j) => {
        const i = (7919 * j) % COUNT;
        return [0x10000 + 16 * i, i, 0, 0];
      })
    );
    expect(forest.nodes.length, `${input}: every node drawn`).toBe(COUNT);
    expect(
      firstDifference(forest.nodes, (i) => ({ key: at(i), value: i, column: 2 * i, depth: 0 })),
      `${input}: by address, node i at column 2i, an empty column between each`
    ).toBeNull();
    expect(forest.edges, `${input}: no edges`).toEqual([]);
    expect(took, `${input}: drawing took ${Math.round(took)} ms`).toBeLessThan(TIME_LIMIT_MS);
  });
});

describe('drawForest leaves its input alone', () => {
  it('draws a frozen heap and frozen trees, and the heap is the same afterwards', () => {
    const heap = heapOf([
      [0x1000, 1, 0x1010, 0x1020],
      [0x1010, 2, 0x1000, 0],
      [0x1020, 3, 0x1010, 0x1020],
      [0x1030, 4, 0x1010, 0],
    ]);
    const before = structuredClone(heap);
    const trees = deepFreeze([{ ...NODE }]);
    deepFreeze(heap);
    const input =
      'frozen heap: 1 left → 2, right → 3; 2 left → 1; 3 left → 2, right → itself; 4 left → 2';
    let forest: ReturnType<typeof drawForest> | undefined;
    expect(() => {
      forest = drawForest(heap, trees);
    }, `${input}: drawing doesn’t write to the heap or the trees`).not.toThrow();
    expect(heap, `${input}: the heap is unchanged`).toEqual(before);
    expect(forestProblems(before, trees, forest!), `${input}: a full drawing`).toEqual([]);
    const actual = drawingOf(forest!);
    const expected = {
      nodes: '1@0,2 3@1,3 2@2,1 4@3,0',
      edges: '1↙2 1↘3 3↙2 3↘3 2↙1 4↙2',
    };
    expect(
      actual,
      `${input}: nothing links to 4, so it's the only root and reaches every node\n  Expected ${showDrawing(expected)}\n  Actual   ${showDrawing(actual)}`
    ).toEqual(expected);
  });
});
