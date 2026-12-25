import { beforeAll, describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT, record } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import { toProgramState } from '@/Services/debugger/formatRecording';
import type { ProgramState } from '../../../Types/programState';
import { VisualizerType } from '../../../Types/visualizerType';
import { drawLists, type DrawnLists } from '../Lists/drawLists';
import { drawTrees, type DrawnTrees } from '../Trees/drawTrees';
import { defaultAnnotations, e2eProgram, recorded } from '../Trees/__tests__/treesTestKit';
import { parserFactory } from './parserFactory';
import STATES from '../__tests__/recordedStates.json';

// ProgramParser returns { trees, lists } using drawTrees and drawLists
// (docs/structs-compiler.md, sections 11 & 18). ../__tests__/recordedStates.json
// holds the steps for jsdom tests that can't record; the last test checks it
// still matches a fresh recording.

type Graph = {
  trees?: DrawnTrees;
  lists?: DrawnLists;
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

const listOf = (lists: DrawnLists | undefined) => {
  if (!lists) return undefined;
  const label = (key: string) => lists.nodes.find((node) => node.key === key)?.label;
  return {
    nodes: lists.nodes.map(({ label: text, x, y }) => `${text}@${x},${y}`),
    arrows: lists.arrows.map(({ from, to }) => `${label(from)}->${label(to)}`),
    names: lists.names.map(({ key, names }) => `${label(key) ?? key}: ${names.join(' ')}`),
  };
};

const EXPECTED_LIST = {
  nodes: ['1@100,25', '2@202,25', '3@304,25'],
  arrows: ['1->2', '2->3'],
  names: ['1: list'],
};

describe('a program with a tree and a list', () => {
  it(
    'tree_and_list.c line 41: draws the list with drawLists and the tree with drawTrees',
    async () => {
      const { graph, state, annotation } = await parse('tree_and_list.c', 41);
      expect(
        graph.lists,
        'e2e/programs/tree_and_list.c line 41: the parse’s `lists` is drawLists for the same step and annotation'
      ).toEqual(drawLists(state, annotation));
      expect(
        listOf(graph.lists),
        'e2e/programs/tree_and_list.c line 41, the list 1 -> 2 -> 3: nodes as label@x,y, arrows, and pointer names'
      ).toEqual(EXPECTED_LIST);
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
        [graph.lists?.nodes.length, graph.trees?.nodes.map(({ label }) => label).join(' ')],
        'e2e/programs/tree_and_list.c line 37, the tree built and no list node: empty `lists.nodes`, and the labels in `trees`'
      ).toEqual([0, '10 20 30']);
    },
    CLANG_TIMEOUT
  );
});

describe('a program with only a list', () => {
  it(
    'linked_list.c line 20: draws the list with drawLists, and no trees',
    async () => {
      const { graph, state, annotation } = await parse('linked_list.c', 20);
      expect(
        graph.lists,
        'e2e/programs/linked_list.c line 20: `lists` matches drawLists for the same step and annotation'
      ).toEqual(drawLists(state, annotation));
      expect(
        listOf(graph.lists),
        'e2e/programs/linked_list.c line 20, the list 1 -> 2 -> 3: nodes, arrows, and pointer names'
      ).toEqual(EXPECTED_LIST);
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
        listOf(graph.lists)?.names,
        '`List l` (typedef struct node *List) pointing at a list node on the last line: a variable counts as a pointer by its value being an address, so l is named on node 4'
      ).toEqual(['4: l']);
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
