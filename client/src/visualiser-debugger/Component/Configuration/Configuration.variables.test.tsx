// @vitest-environment jsdom
import '@/test/setup';
import { describe, expect, it } from 'vitest';
import { useGlobalStore } from '@/visualiser-debugger/Store/globalStateStore';
import type { DrawnLists } from '../Visualizer/Lists/drawLists';
import type { DrawnTrees } from '../Visualizer/Trees/drawTrees';
import {
  loadProgram,
  pickRole,
  renderPanel,
  roleOf,
  setUpPanelEnvironment,
  showStep,
} from './__tests__/panel';
import { LIST_NODE, STATE, TREE_NODE, TYPES } from './__tests__/rolesProgram';

// The Configure panel's Stack Variable section (docs/structs-compiler.md,
// section 11): a pointer variable's role reads "Binary Tree Node" when it
// points to a tree's struct, by its type or by where it points, and a
// variable counts as a pointer by its value being an address. On
// ./__tests__/roles_program.c at the line marked @state: `Tree t` and
// `Node *root` point at the tree node, `struct node *spare` is NULL,
// `struct list *l` points at the list node, `none` and `p` are NULL, and
// `int *px` points at `int x`.

setUpPanelEnvironment();

const AT_STATE =
  'roles_program.c at its @state line, its types given to the store with addTypeDeclaration';

const roles = (labels: string[]) => labels.map((label) => `${label}: ${roleOf(label)}`);

/** The names the latest step draws on tree nodes, and the list's pointer labels. */
const namesNow = () => {
  const { parser, userAnnotation } = useGlobalStore.getState().visualizer;
  const graph = parser.parseState(STATE, userAnnotation) as
    | { trees?: DrawnTrees; lists?: DrawnLists }
    | undefined;
  return {
    tree: (graph?.trees?.names ?? []).map(
      ({ key, names }) => `${key}: ${names.join(' ') || '(no names)'}`
    ),
    list: (graph?.lists?.names ?? []).map(
      ({ key, names }) => `${key}: ${names.join(' ') || '(no names)'}`
    ),
  };
};

describe('stack variable roles', () => {
  it('a pointer reads Binary Tree Node by its type or by where it points', async () => {
    loadProgram();
    await renderPanel();
    expect(
      roles(['Tree t', 'Node * root', 'struct node * spare']),
      `${AT_STATE}: t (typedef struct node *Tree) and root (Node *) point at the tree node; spare is a NULL struct node *, so its type says`
    ).toEqual([
      'Tree t: Binary Tree Node',
      'Node * root: Binary Tree Node',
      'struct node * spare: Binary Tree Node',
    ]);
  });

  it('a list’s pointers read Linked List Node, and other variables as today', async () => {
    loadProgram();
    await renderPanel();
    expect(
      roles([
        'struct list * l',
        'struct list * none',
        'struct pair * p',
        'int * px',
        'int x',
        'struct point here',
      ]),
      `${AT_STATE}: l points at the list node; none (struct list *) and p (struct pair *, drawn as a list) are NULL; px points at an int, so neither its type nor where it points says, and the program has lists; x and here aren’t pointers`
    ).toEqual([
      'struct list * l: Linked List Node',
      'struct list * none: Linked List Node',
      'struct pair * p: Linked List Node',
      'int * px: Linked List Node',
      'int x: Not Visualized',
      'struct point here: Not Visualized',
    ]);
  });

  it('when neither says, a pointer reads Binary Tree Node if the program has trees and no lists', async () => {
    loadProgram();
    const user = await renderPanel();
    await pickRole(user, 'struct list', 'Not Visualized');
    await pickRole(user, 'struct pair', 'Not Visualized');
    expect(
      roleOf('int * px'),
      `${AT_STATE}, struct list and struct pair switched to Not Visualized, so struct node is the only struct drawn: px points at an int`
    ).toBe('Binary Tree Node');
  });
});

describe('stack variable roles at an earlier step', () => {
  // The next step once `free(t);` runs and the memory isn't used again: t and root still hold its address.
  const FREED = {
    ...STATE,
    heap: Object.fromEntries(Object.entries(STATE.heap).filter(([addr]) => addr !== TREE_NODE)),
  };
  const STEPS = `${AT_STATE} is step 0; step 1, the latest, is the same with the tree node freed, so nothing is on the heap where \`Tree t\` points. "Tree" doesn't name a struct, so only the heap says what t points at`;

  it('go by the heap of the step shown, not of the latest', async () => {
    loadProgram(TYPES, STATE, FREED);
    await renderPanel();
    expect(roleOf('Tree t'), `${STEPS}. Showing step 1`).toBe('Linked List Node');
    showStep(0);
    expect(roleOf('Tree t'), `${STEPS}. Back at step 0`).toBe('Binary Tree Node');
    showStep(1);
    expect(roleOf('Tree t'), `${STEPS}. Forward to step 1 again`).toBe('Linked List Node');
  });
});

describe('names drawn on tree nodes', () => {
  it('every labelled pointer at the node, in the order of the step’s variables, including a typedef’d pointer', async () => {
    loadProgram();
    await renderPanel();
    expect(
      namesNow(),
      `${AT_STATE}: parsing the step with the store’s annotation. Tree t and Node *root are named on the tree node ${TREE_NODE} (t first, as in the step’s variables); l is named on the list node ${LIST_NODE}`
    ).toEqual({ tree: [`${TREE_NODE}: t root`], list: [`${LIST_NODE}: l`] });
  });

  it('a variable picked as Not Visualized has no name', async () => {
    loadProgram();
    const user = await renderPanel();
    await pickRole(user, 'Tree t', 'Not Visualized');
    expect(
      [roleOf('Tree t'), namesNow().tree.join(', ')],
      `${AT_STATE}, t switched to Not Visualized: its role reads it, and only root is named on the tree node`
    ).toEqual(['Not Visualized', `${TREE_NODE}: root`]);
  });
});
