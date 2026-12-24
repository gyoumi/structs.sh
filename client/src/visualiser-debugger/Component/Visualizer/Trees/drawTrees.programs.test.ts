import { beforeAll, describe, expect, it } from 'vitest';
import { drawForest } from '@/Services/compiler/drawForest';
import { CLANG_TIMEOUT } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import type { HeapEntry } from '@/Services/debugger/wasm/heap';
import type { ProgramState } from '@/visualiser-debugger/Types/programState';
import { drawTrees } from './drawTrees';
import {
  describeState,
  e2eProgram,
  type Recorded,
  recorded,
  showEdges,
  showNames,
  showNodes,
} from './__tests__/treesTestKit';

// drawTrees at every step of the e2e suite's programs (docs/structs-compiler.md,
// sections 11 and 12), recorded for real. Each step is checked against the
// sections' rules applied to drawForest's forest, and chosen steps by hand.

const BST_NODE = { struct: 'struct node', value: 'value', left: 'left', right: 'right' };

/**
 * An int's label by the rules of sections 11 and 12: ?? for none (drawForest's
 * null, a value never written), else as recorded, 0 included, over 11 cut to
 * 10 and ….
 */
const intLabel = (value: unknown) => {
  const text = value === null || value === undefined ? '??' : String(value);
  return text.length > 11 ? `${text.slice(0, 10)}…` : text;
};

/** What the section says drawTrees gives for a program with one int tree and no list. */
const byTheRules = (state: ProgramState) => {
  const forest = drawForest(state.heap as Record<string, HeapEntry>, [BST_NODE]);
  const drawn = new Set(forest.nodes.map(({ key }) => key));
  const names = new Map<string, string[]>();
  Object.entries(state.variables).forEach(([name, { value }]) => {
    if (typeof value === 'string' && drawn.has(value)) {
      names.set(value, [...(names.get(value) ?? []), name]);
    }
  });
  return {
    nodes: forest.nodes.map(({ key, value, column, depth }) => ({
      key,
      label: intLabel(value),
      x: 100 + 64 * column,
      y: 75 * depth,
    })),
    edges: forest.edges,
    names: [...names].map(([key, each]) => ({ key, names: each })),
  };
};

describe('every step of e2e/programs/bst.c', () => {
  const source = e2eProgram('bst.c');
  let program: Recorded;
  beforeAll(async () => {
    program = await recorded('bst.c', source);
  }, CLANG_TIMEOUT);

  it('is drawForest’s forest with labels, places and names, at every step', () => {
    const differences = program.states.flatMap((state, index) => {
      const trees = drawTrees(state, program.annotation);
      const expected = byTheRules(state);
      // Which node's entry comes first isn't specified; the names within each are.
      const byKey = (names: { key: string; names: string[] }[]) =>
        [...names].sort((a, b) => a.key.localeCompare(b.key));
      const actual = trees && { nodes: trees.nodes, edges: trees.edges, names: byKey(trees.names) };
      if (JSON.stringify(actual) === JSON.stringify({ ...expected, names: byKey(expected.names) }))
        return [];
      return [
        `step ${index + 1} (${describeState(state)}):\n` +
          `      expected nodes ${showNodes(expected)}, edges ${showEdges(expected)}, names [${showNames(expected).join('; ')}]\n` +
          `      actual   nodes ${showNodes(trees)}, edges ${showEdges(trees)}, names [${showNames(trees).join('; ')}]`,
      ];
    });
    expect(
      differences,
      `bst.c (inserts 5, 3, 8 into a BST of struct node { int value; left; right; }), ${program.states.length} steps, struct node drawn as a tree by default and nothing as a list. Steps where drawTrees differs from the rules: nodes as label@x,y with x = 100 + 64 × column and y = 75 × depth, edges by drawForest, and names (only nodes with at least one, each the pointer variables at it in the order the step’s variables has them)`
    ).toEqual([]);
  });

  it.each([
    [27, 1, '(none)', '(none)', []],
    [12, 1, '??@100,0', '(none)', ['??: n']],
    [28, 1, '5@100,0', '(none)', ['5: tree']],
    [18, 1, '5@100,0', '(none)', ['5: root']],
    [29, 1, '3@100,75 5@164,0', '5↙3', ['5: tree']],
    [30, 1, '3@100,75 5@164,0 8@228,75', '5↙3 5↘8', ['5: tree']],
  ])('line %i (visit %i): nodes %s, edges %s', (line, nth, nodes, edges, names) => {
    const state = program.states.filter((s) => s.location.lineNumber === line)[nth - 1];
    if (!state) throw new Error(`bst.c has no step ${nth} on line ${line}`);
    const trees = drawTrees(state, program.annotation);
    expect(
      { nodes: showNodes(trees), edges: showEdges(trees), names: showNames(trees) },
      `bst.c at ${describeState(state)} (visit ${nth}): nodes as label@x,y, edges as from↙to or from↘to, names as label: names`
    ).toEqual({ nodes, edges, names });
  });
});

describe('e2e/programs/tree_and_list.c, a tree beside a list', () => {
  const source = e2eProgram('tree_and_list.c');
  let program: Recorded;
  beforeAll(async () => {
    program = await recorded('tree_and_list.c', source);
  }, CLANG_TIMEOUT);

  it.each([
    [37, 'the tree is built and there’s no list node yet'],
    [41, 'the list 1 -> 2 -> 3 is built too'],
  ])('line %i (%s): the tree sits above the list, and doesn’t move', (line, when) => {
    const state = program.states.find((s) => s.location.lineNumber === line);
    if (!state) throw new Error(`tree_and_list.c has no step on line ${line}`);
    const trees = drawTrees(state, program.annotation);
    expect(
      { nodes: showNodes(trees), edges: showEdges(trees), names: showNames(trees) },
      `tree_and_list.c at ${describeState(state)}, ${when}. struct tnode is a tree and struct lnode a list by default, so the deepest row is at y = -100 and the root above it; only root names a tree node`
    ).toEqual({
      nodes: '10@100,-100 20@164,-175 30@228,-100',
      edges: '20↙10 20↘30',
      names: ['20: root'],
    });
  });
});
