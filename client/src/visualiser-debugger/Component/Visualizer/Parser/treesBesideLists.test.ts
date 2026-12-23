import { beforeAll, describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT, record } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import { toProgramState } from '@/Services/debugger/formatRecording';
import type { ProgramState } from '../../../Types/programState';
import { VisualizerType } from '../../../Types/visualizerType';
import { drawTrees } from '../Trees/drawTrees';
import { defaultAnnotations, e2eProgram, recorded } from '../Trees/__tests__/treesTestKit';
import { parserFactory } from './parserFactory';
import STATES from '../__tests__/recordedStates.json';

// A parse gives the trees as `trees`, beside the list's graph, and the list is
// drawn exactly where it was before trees were drawn (docs/structs-compiler.md,
// section 11). The expected list places below are what the parser drew for
// these steps before step 4c. ../__tests__/recordedStates.json holds the steps,
// for the jsdom tests that can't record; the last test here checks it still
// matches a fresh recording.

type Graph = NonNullable<ReturnType<ReturnType<typeof parserFactory>['parseState']>> & {
  pointers?: { label: string; attachedUid: string }[];
  trees?: ReturnType<typeof drawTrees>;
};

const states = STATES as unknown as Record<string, ProgramState>;

const parse = async (program: string, line: number) => {
  const { recording } = await recorded(program, e2eProgram(program));
  const state = states[`${program}:${line}`];
  const annotation = defaultAnnotations(recording.types);
  const graph = parserFactory(VisualizerType.LINKED_LIST).parseState(state, annotation) as
    | Graph
    | undefined;
  if (!graph) throw new Error(`${program} line ${line}: parseState returned undefined`);
  return { graph, state, annotation };
};

const listOf = (graph: Graph) => ({
  nodes: graph.nodes.map(({ label, x, y }) => `${label}@${x},${y}`),
  edges: graph.edges.map(({ fromNodeUid, toNodeUid }) => {
    const label = (uid: string) => graph.nodes.find((node) => node.uid === uid)?.label;
    return `${label(fromNodeUid)}->${label(toNodeUid)}`;
  }),
  pointers: (graph.pointers ?? []).map(({ label, attachedUid }) => {
    const node = graph.nodes.find(({ uid }) => uid === attachedUid);
    return `${label} at ${node?.label ?? attachedUid}`;
  }),
});

const LIST_BEFORE_TREES = {
  nodes: ['1@200,50', '2@400,50', '3@600,50'],
  edges: ['1->2', '2->3'],
  pointers: ['list at 1'],
};

describe('a program with a tree and a list', () => {
  it(
    'tree_and_list.c line 41: the list where it was, and the trees beside it',
    async () => {
      const { graph, state, annotation } = await parse('tree_and_list.c', 41);
      expect(
        listOf(graph),
        'e2e/programs/tree_and_list.c line 41, the tree 20 (10, 30) and the list 1 -> 2 -> 3, each struct’s default role: the list’s nodes as label@x,y, its edges and pointer labels, as before trees were drawn'
      ).toEqual(LIST_BEFORE_TREES);
      expect(
        graph.trees,
        'e2e/programs/tree_and_list.c line 41: the parse’s `trees` is drawTrees for the same step and annotation'
      ).toEqual(drawTrees(state, annotation));
      expect(
        graph.trees?.nodes.map(({ label }) => label),
        'e2e/programs/tree_and_list.c line 41: the tree nodes in `trees`'
      ).toEqual(['10', '20', '30']);
    },
    CLANG_TIMEOUT
  );

  it(
    'tree_and_list.c line 37: no list node yet, and the trees are there',
    async () => {
      const { graph } = await parse('tree_and_list.c', 37);
      expect(
        [graph.nodes.length, graph.trees?.nodes.map(({ label }) => label).join(' ')],
        'e2e/programs/tree_and_list.c line 37, the tree built and no list node: list nodes drawn, and the labels in `trees`'
      ).toEqual([0, '10 20 30']);
    },
    CLANG_TIMEOUT
  );
});

describe('a program with only a list', () => {
  it(
    'linked_list.c line 20: the same graph as before, and no trees',
    async () => {
      const { graph } = await parse('linked_list.c', 20);
      expect(
        listOf(graph),
        'e2e/programs/linked_list.c line 20, the list 1 -> 2 -> 3: the list’s nodes as label@x,y, its edges and pointer labels, as before trees were drawn'
      ).toEqual(LIST_BEFORE_TREES);
      expect(
        graph.trees,
        'e2e/programs/linked_list.c line 20: `trees`, with no struct drawn as a tree'
      ).toBeUndefined();
    },
    CLANG_TIMEOUT
  );

  it(
    'a typedef’d pointer to a list node gets its name drawn, `List l`',
    async () => {
      const source = `#include <stdlib.h>
struct node { int value; struct node *next; };
typedef struct node *List;
int main(void) {
    List l = malloc(sizeof(struct node));
    l->value = 4;
    l->next = NULL;
    return 0;
}
`;
      const recording = await record('typedef_list.c', source);
      const state = toProgramState(
        { name: 'typedef_list.c', code: source },
        recording.steps.at(-1)!
      );
      const graph = parserFactory(VisualizerType.LINKED_LIST).parseState(
        state,
        defaultAnnotations(recording.types)
      ) as Graph;
      expect(
        listOf(graph).pointers,
        '`List l` (typedef struct node *List) pointing at a list node on the last line: a variable counts as a pointer by its value being an address, so l is named as `struct node *l` would be'
      ).toEqual(['l at 4']);
    },
    CLANG_TIMEOUT
  );
});

describe('../__tests__/recordedStates.json', () => {
  let fresh: Record<string, ProgramState>;
  beforeAll(async () => {
    fresh = {};
    await Promise.all(
      Object.keys(states).map(async (key) => {
        const [program, line] = key.split(':');
        const { states: all } = await recorded(program, e2eProgram(program));
        fresh[key] = all.find((state) => state.location.lineNumber === Number(line))!;
      })
    );
  }, CLANG_TIMEOUT);

  it('matches a fresh recording of each step', () => {
    expect(
      fresh,
      'recordedStates.json: each program:line’s ProgramState, recorded again from e2e/programs. If a recorder change moved them, record them again'
    ).toEqual(states);
  });
});
