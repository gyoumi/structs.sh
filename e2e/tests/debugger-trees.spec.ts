import { test, expect } from '../support/test';
import { DebuggerPage, type DrawnTree } from '../support/debugger-page';

// Trees drawn in the visual debugger while stepping (docs/structs-compiler.md,
// section 11): every node, edge and name at chosen lines, a tree beside a
// list, letters, names of pointers hidden in a typedef, the Configure panel's
// roles, and both colour modes.
//
// The programs are in e2e/programs/. Only bst.c has a GDB recording
// (e2e/fixtures/gdb-steps/), and nothing here compares with it: the every-step
// spec does that. Lines named here are where the debugger stops, before the
// line runs, as the comments in each program say.

type Place = { label: string; x: number; y: number };

/** The tree, for messages: its nodes with places, its edges, and its names. */
const drawnAs = (tree: DrawnTree) =>
  `nodes ${tree.nodes.map(({ label, x, y }) => `${label}@${x},${y}`).join(' ') || '(none)'}; ` +
  `edges ${tree.edges.join(' ') || '(none)'}; ` +
  `names ${tree.names.map(({ name, node }) => `${name}→${node}`).join(' ') || '(none)'}`;

const labelsOf = (places: Place[]) => places.map(({ label }) => label).sort();

const placeOf = (tree: DrawnTree, label: string): Place => {
  const found = tree.nodes.filter((node) => node.label === label);
  if (found.length !== 1) throw new Error(`expected one tree node ${label}, found ${found.length}: ${drawnAs(tree)}`);
  return found[0];
};

/**
 * Checks the tree's nodes, edges and names, that every edge has its
 * arrowhead, that each child is drawn below its parent, and that the
 * nodes' left-to-right order is `inOrder` (the tree's in-order walk).
 */
const expectTree = (
  where: string,
  tree: DrawnTree,
  expected: { edges: string[]; names: string[]; inOrder: string[] },
) => {
  const context = `${where}: the tree as drawn is ${drawnAs(tree)}`;
  expect.soft(labelsOf(tree.nodes), `${context}. Its node labels, each drawn once`).toEqual([...expected.inOrder].sort());
  expect.soft(tree.edges, `${context}. Its edges, parent→child`).toEqual([...expected.edges].sort());
  expect.soft(tree.withoutArrowheads, `${context}. Edges drawn with no arrowhead in the page`).toEqual([]);
  expect
    .soft(
      tree.names.map(({ name, node }) => `${name}→${node}`).sort(),
      `${context}. Each name drawn above a node, with the node it's above`,
    )
    .toEqual([...expected.names].sort());
  if (labelsOf(tree.nodes).join() !== [...expected.inOrder].sort().join()) return;
  const leftToRight = [...tree.nodes].sort((a, b) => a.x - b.x).map(({ label }) => label);
  expect.soft(leftToRight, `${context}. Nodes from left to right, in in-order`).toEqual(expected.inOrder);
  for (const edge of expected.edges) {
    const [parent, child] = edge.split('→').map((label) => placeOf(tree, label));
    expect.soft(child.y > parent.y, `${context}. Edge ${edge}: the child (y ${child.y}) is below the parent (y ${parent.y})`).toBe(true);
  }
};

/** Steps back until the editor highlights `line`. */
const stepBackUntilLine = async (debuggerPage: DebuggerPage, line: number, maxClicks = 40) => {
  for (let i = 0; i < maxClicks && (await debuggerPage.currentLine()) !== line; i++) await debuggerPage.stepBack();
  expect(await debuggerPage.currentLine(), `stepping back until line ${line}`).toBe(line);
};

const LIGHT = { nodeFill: '#FFFFFF', nodeStroke: '#23225E', label: '#23225E', edge: '#23225E', arrowhead: '#23225E', name: '#23225E' };
const DARK = { nodeFill: '#1B1B42', nodeStroke: '#ECEEFF', label: '#ECEEFF', edge: '#ECEEFF', arrowhead: '#ECEEFF', name: '#ECEEFF' };

test.describe('trees in the debugger', () => {
  test('bst.c: every node, edge and name at chosen lines', async ({ debuggerPage }) => {
    await debuggerPage.openProgram('bst.c');
    await debuggerPage.startSession();

    await debuggerPage.stepUntilLine(12);
    expectTree('bst.c line 12, in insert(NULL, 5): n is a new node whose value is not set', await debuggerPage.settledTree(), {
      inOrder: ['??'],
      edges: [],
      names: ['n→??'],
    });

    await debuggerPage.stepUntilLine(28);
    expectTree('bst.c line 28, back in main after inserting 5', await debuggerPage.settledTree(), {
      inOrder: ['5'],
      edges: [],
      names: ['tree→5'],
    });

    await debuggerPage.stepUntilLine(18);
    expectTree('bst.c line 18, in insert(tree, 3): root is main\'s 5', await debuggerPage.settledTree(), {
      inOrder: ['5'],
      edges: [],
      names: ['root→5'],
    });

    await debuggerPage.stepUntilLine(29);
    expectTree('bst.c line 29, after inserting 5 and 3', await debuggerPage.settledTree(), {
      inOrder: ['3', '5'],
      edges: ['5→3'],
      names: ['tree→5'],
    });

    await debuggerPage.stepUntilLine(30);
    const tree = await debuggerPage.settledTree();
    expectTree('bst.c line 30, after inserting 5, 3 and 8', tree, {
      inOrder: ['3', '5', '8'],
      edges: ['5→3', '5→8'],
      names: ['tree→5'],
    });
    const [three, five, eight] = ['3', '5', '8'].map((label) => placeOf(tree, label));
    const column = five.x - three.x;
    expect
      .soft(Math.abs(eight.x - five.x - column), `bst.c line 30: ${drawnAs(tree)}. One column (3 to 5, 5 to 8) is the same width`)
      .toBeLessThanOrEqual(2);
    expect
      .soft(Math.abs(three.y - five.y - (column * 75) / 64), `bst.c line 30: ${drawnAs(tree)}. One depth down is 75 for 64 across`)
      .toBeLessThanOrEqual(2);
    expect.soft(three.y, `bst.c line 30: ${drawnAs(tree)}. 3 and 8 are one depth, at one height`).toBe(eight.y);
    expect(debuggerPage.consoleErrors(), 'bst.c to line 30: console errors').toEqual([]);
  });

  test('tree_and_list.c: the tree above the list, and arrowheads kept stepping back', async ({ debuggerPage }) => {
    await debuggerPage.openProgram('tree_and_list.c');
    await debuggerPage.startSession();
    await debuggerPage.stepUntilLine(41);

    const tree = await debuggerPage.settledTree();
    expectTree('tree_and_list.c line 41', tree, { inOrder: ['10', '20', '30'], edges: ['20→10', '20→30'], names: ['root→20'] });
    const list = await debuggerPage.settledListNodes();
    expect(labelsOf(list), `tree_and_list.c line 41: the list's nodes as drawn, beside ${drawnAs(tree)}`).toEqual(['1', '2', '3']);
    const lowestTree = Math.max(...tree.nodes.map(({ y }) => y));
    const highestList = Math.min(...list.map(({ y }) => y));
    expect(
      lowestTree < highestList,
      `tree_and_list.c line 41: the tree's lowest node (y ${lowestTree}) is above the list's highest (y ${highestList})`,
    ).toBe(true);
    const leftmostTree = [...tree.nodes].sort((a, b) => a.x - b.x)[0];
    const firstList = list.find(({ label }) => label === '1');
    expect(
      Math.abs((leftmostTree?.x ?? NaN) - (firstList?.x ?? NaN)),
      `tree_and_list.c line 41: the tree's first column sits over the list's first node, so the tree's leftmost node ` +
        `(${JSON.stringify(leftmostTree)}) and the list's first node (${JSON.stringify(firstList)}) have the same x on the page, within 2px`,
    ).toBeLessThanOrEqual(2);
    expect(
      await debuggerPage.settledPointerLabels(),
      'tree_and_list.c line 41: every name and its node: root above 20, list below 1',
    ).toEqual([
      { name: 'list', node: '1' },
      { name: 'root', node: '20' },
    ]);

    await stepBackUntilLine(debuggerPage, 37);
    const before = await debuggerPage.settledTree();
    expectTree('tree_and_list.c stepped back from line 41 to line 37, where there is no list yet', before, {
      inOrder: ['10', '20', '30'],
      edges: ['20→10', '20→30'],
      names: ['root→20'],
    });
    expect(labelsOf(await debuggerPage.settledListNodes()), 'tree_and_list.c back at line 37: list nodes').toEqual([]);
    expect(debuggerPage.consoleErrors(), 'tree_and_list.c to line 41 and back to 37: console errors').toEqual([]);
  });

  test('letters.c: char values drawn as C writes them', async ({ debuggerPage }) => {
    await debuggerPage.openProgram('letters.c');
    await debuggerPage.startSession();
    await debuggerPage.stepUntilLine(25);

    expectTree("letters.c line 25: 'm' over 'c' and 'x', and 'x' over '\\n'", await debuggerPage.settledTree(), {
      inOrder: ["'c'", "'m'", "'x'", "'\\n'"],
      edges: ["'m'→'c'", "'m'→'x'", "'x'→'\\n'"],
      names: ["root→'m'"],
    });
    const labels = await debuggerPage.settledVisibleLabels();
    expect(
      DebuggerPage.nodeValues(labels).sort(),
      `letters.c line 25: labels counted as node values, of every label drawn: ${JSON.stringify(labels)}`,
    ).toEqual(["'\\n'", "'c'", "'m'", "'x'"]);
    expect(await debuggerPage.shownOnHover("'\\n'"), "letters.c line 25: what hovering '\\n' shows, as its text is small").toBe("'\\n'");
    expect(await debuggerPage.shownOnHover("'c'"), "letters.c line 25: what hovering 'c' shows, as its text is easy to read").toBeNull();
    expect(debuggerPage.consoleErrors(), 'letters.c to line 25: console errors').toEqual([]);
  });

  test('dlist.c: a doubly linked list stays a list', async ({ debuggerPage }) => {
    await debuggerPage.openProgram('dlist.c');
    await debuggerPage.startSession();
    await debuggerPage.stepUntilLine(29);

    const tree = await debuggerPage.settledTree();
    expect(tree.nodes, `dlist.c line 29: tree nodes drawn: ${drawnAs(tree)}`).toEqual([]);
    expect(labelsOf(await debuggerPage.settledListNodes()), 'dlist.c line 29: list nodes').toEqual(['1', '2', '3']);
    expect(await debuggerPage.configure.roleOf('struct dnode'), 'dlist.c line 29: struct dnode\'s role').toBe('Linked List Node');
    expect(debuggerPage.consoleErrors(), 'dlist.c to line 29: console errors').toEqual([]);
  });

  test('rotate.c: edges as a rotation moves them, through a shared node', async ({ debuggerPage }) => {
    await debuggerPage.openProgram('rotate.c');
    await debuggerPage.startSession();

    await debuggerPage.stepUntilLine(32);
    expectTree('rotate.c line 32, before the rotation', await debuggerPage.settledTree(), {
      inOrder: ['10', '20', '25', '30'],
      edges: ['30→20', '20→10', '20→25'],
      names: ['root→30'],
    });

    await debuggerPage.stepUntilLine(23);
    const shared = await debuggerPage.settledTree();
    const context = `rotate.c line 23, where 30's left and 20's right are both 25: ${drawnAs(shared)}`;
    expect.soft(labelsOf(shared.nodes), `${context}. Node labels, 25 drawn once`).toEqual(['10', '20', '25', '30']);
    expect.soft(shared.edges, `${context}. Edges`).toEqual(['20→10', '20→25', '30→25']);
    expect.soft(shared.withoutArrowheads, `${context}. Edges with no arrowhead`).toEqual([]);
    expect
      .soft(shared.names.map(({ name, node }) => `${name}→${node}`).sort(), `${context}. Names of rotate_right's variables`)
      .toEqual(['l→20', 'n→30']);

    await debuggerPage.stepUntilLine(24);
    expectTree('rotate.c line 24, after l->right = n', await debuggerPage.settledTree(), {
      inOrder: ['10', '20', '25', '30'],
      edges: ['20→10', '20→30', '30→25'],
      names: ['l→20', 'n→30'],
    });

    await debuggerPage.stepUntilLine(33);
    expectTree('rotate.c line 33, back in main after the rotation', await debuggerPage.settledTree(), {
      inOrder: ['10', '20', '25', '30'],
      edges: ['20→10', '20→30', '30→25'],
      names: ['root→20'],
    });
    expect(debuggerPage.consoleErrors(), 'rotate.c to line 33: console errors').toEqual([]);
  });

  test('tree_names.c: long names, and several names stacked on one node', async ({ debuggerPage }) => {
    await debuggerPage.openProgram('tree_names.c');
    await debuggerPage.startSession();
    await debuggerPage.stepUntilLine(29);

    const tree = await debuggerPage.settledTree();
    expectTree('tree_names.c line 29', tree, {
      inOrder: ['30', '50', '70'],
      edges: ['50→30', '50→70'],
      names: ['current_node→30', 'p→30', 'parent_of_new→30', 'rightmost_pointer→70', 'root→50'],
    });
    const context = `tree_names.c line 29: names as drawn ${JSON.stringify(tree.namePlaces)}, with ${drawnAs(tree)}`;
    const onThirty = tree.namePlaces.filter(({ name }) => ['current_node', 'parent_of_new', 'p'].includes(name));
    const heights = onThirty.map(({ y }) => y).sort((a, b) => a - b);
    expect(new Set(heights).size, `${context}. 30's three names are each on a line of their own`).toBe(3);
    expect
      .soft(Math.abs(heights[1] - heights[0] - (heights[2] - heights[1])), `${context}. 30's names are evenly spaced`)
      .toBeLessThanOrEqual(2);
    const centres = new Set(onThirty.map(({ x }) => Math.round(x / 4)));
    expect.soft(centres.size, `${context}. 30's names are centred on one line`).toBe(1);
    expect(debuggerPage.consoleErrors(), 'tree_names.c to line 29: console errors').toEqual([]);
  });

  test('typedef_names.c: pointers hidden in a typedef, `Tree t` and `List l`, get their names drawn', async ({ debuggerPage }) => {
    await debuggerPage.openProgram('typedef_names.c');
    await debuggerPage.startSession();
    await debuggerPage.stepUntilLine(35);

    expectTree('typedef_names.c line 35, where `Tree t` (typedef struct tnode *Tree) points at the root', await debuggerPage.settledTree(), {
      inOrder: ['10', '20'],
      edges: ['20→10'],
      names: ['t→20'],
    });
    expect(
      await debuggerPage.settledPointerLabels(),
      'typedef_names.c line 35: every name and its node, t above the tree\'s root 20 and `List l` (typedef struct lnode *List) below the list\'s node 1',
    ).toEqual([
      { name: 'l', node: '1' },
      { name: 't', node: '20' },
    ]);
    expect.soft(await debuggerPage.configure.roleOf('Tree t'), 'typedef_names.c line 35: `Tree t`\'s role').toBe('Binary Tree Node');
    expect.soft(await debuggerPage.configure.roleOf('List l'), 'typedef_names.c line 35: `List l`\'s role').toBe('Linked List Node');
    expect(debuggerPage.consoleErrors(), 'typedef_names.c to line 35: console errors').toEqual([]);
  });

  test('the Configure panel: roles, fields and Not Visualized for a tree and a list', async ({ debuggerPage }) => {
    await debuggerPage.openProgram('tree_and_list.c');
    await debuggerPage.startSession();
    await debuggerPage.stepUntilLine(41);
    const { configure } = debuggerPage;

    expect.soft(await configure.roleOf('struct tnode'), 'tree_and_list.c line 41: struct tnode\'s role').toBe('Binary Tree Node');
    expect.soft(await configure.roleOf('struct lnode'), 'tree_and_list.c line 41: struct lnode\'s role').toBe('Linked List Node');
    expect
      .soft(
        await Promise.all((['Node Data', 'Left Child', 'Right Child'] as const).map((caption) => configure.fieldShown('struct tnode', caption))),
        'tree_and_list.c line 41: struct tnode\'s Node Data, Left Child and Right Child',
      )
      .toEqual(['key', 'left', 'right']);
    expect.soft(await configure.roleOf('struct tnode * root'), 'tree_and_list.c line 41: root\'s role').toBe('Binary Tree Node');
    expect.soft(await configure.roleOf('struct lnode * list'), 'tree_and_list.c line 41: list\'s role').toBe('Linked List Node');

    await configure.pickField('struct tnode', 'Left Child', 'right');
    expect
      .soft(await configure.fieldShown('struct tnode', 'Right Child'), 'tree_and_list.c: after picking right for Left Child, Right Child')
      .toBe('left');
    expectTree('tree_and_list.c line 41 with struct tnode\'s children swapped', await debuggerPage.settledTree(), {
      inOrder: ['30', '20', '10'],
      edges: ['20→10', '20→30'],
      names: ['root→20'],
    });

    await configure.setRole('struct tnode', 'Not Visualized');
    const hidden = await debuggerPage.settledTree();
    expect.soft(hidden.nodes, `tree_and_list.c: struct tnode Not Visualized, the tree is ${drawnAs(hidden)}`).toEqual([]);
    expect.soft(labelsOf(await debuggerPage.settledListNodes()), 'tree_and_list.c: struct tnode Not Visualized, list nodes').toEqual(['1', '2', '3']);

    await configure.setRole('struct tnode', 'Binary Tree Node');
    expect
      .soft(labelsOf((await debuggerPage.settledTree()).nodes), 'tree_and_list.c: struct tnode back to Binary Tree Node, tree nodes')
      .toEqual(['10', '20', '30']);

    await configure.setRole('struct lnode', 'Not Visualized');
    expect.soft(labelsOf(await debuggerPage.settledListNodes()), 'tree_and_list.c: struct lnode Not Visualized, list nodes').toEqual([]);
    expect
      .soft(labelsOf((await debuggerPage.settledTree()).nodes), 'tree_and_list.c: struct lnode Not Visualized, tree nodes')
      .toEqual(['10', '20', '30']);

    await configure.setRole('struct tnode * root', 'Not Visualized');
    expect
      .soft((await debuggerPage.settledTree()).names, 'tree_and_list.c: root Not Visualized, names on the tree')
      .toEqual([]);

    await configure.setRole('struct lnode', 'Binary Tree Node');
    expect
      .soft(await configure.rowText('struct lnode'), 'tree_and_list.c: struct lnode, with one link, made a Binary Tree Node')
      .toContain('No possible binary tree annotation can be made');
    expect(labelsOf(await debuggerPage.settledListNodes()), 'tree_and_list.c: struct lnode as a tree it can\'t be, list nodes').toEqual([]);
    expect(debuggerPage.consoleErrors(), 'tree_and_list.c with roles changed: console errors').toEqual([]);
  });

  test('both colour modes, and the font', async ({ debuggerPage }) => {
    await debuggerPage.openProgram('tree_and_list.c');
    await debuggerPage.startSession();
    await debuggerPage.stepUntilLine(41);

    await debuggerPage.setDarkMode(true);
    await debuggerPage.settledTree();
    expect(await debuggerPage.treeColours(), 'tree_and_list.c line 41 in dark mode: the tree\'s colours').toEqual(DARK);

    await debuggerPage.setDarkMode(false);
    await expect
      .poll(() => debuggerPage.treeColours(), {
        message: 'tree_and_list.c line 41, switched to light mode: the tree\'s colours within 250ms, so with no fade',
        timeout: 250,
        intervals: [25],
      })
      .toEqual(LIGHT);

    await debuggerPage.setDarkMode(true);
    await expect
      .poll(() => debuggerPage.treeColours(), {
        message: 'tree_and_list.c line 41, switched back to dark mode: the tree\'s colours within 250ms',
        timeout: 250,
        intervals: [25],
      })
      .toEqual(DARK);

    expect(await debuggerPage.treeFonts(), 'tree_and_list.c line 41: the tree\'s fonts, each loaded').toEqual([
      { family: 'Fredoka Variable', loaded: true },
    ]);
    expect(debuggerPage.consoleErrors(), 'tree_and_list.c with the mode switched: console errors').toEqual([]);
  });
});
