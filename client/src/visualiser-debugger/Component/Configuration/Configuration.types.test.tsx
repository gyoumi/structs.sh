// @vitest-environment jsdom
import '@/test/setup';
import { describe, expect, it } from 'vitest';
import { useGlobalStore } from '@/visualiser-debugger/Store/globalStateStore';
import {
  type BinaryTreeAnnotation,
  DataStructureType,
} from '@/visualiser-debugger/Types/annotationType';
import type { DrawnLists } from '../Visualizer/Lists/drawLists';
import type { DrawnTrees } from '../Visualizer/Trees/drawTrees';
import {
  fieldCaptions,
  loadProgram,
  offeredFields,
  pickField,
  pickRole,
  renderPanel,
  roleOf,
  rowText,
  shownField,
  storedRole,
  setUpPanelEnvironment,
} from './__tests__/panel';
import { LIST_NODE, STATE, TREE_NODE } from './__tests__/rolesProgram';

// The Configure panel's Types section (docs/structs-compiler.md, section 11,
// "Which structs are drawn, and as what"), on ./__tests__/roles_program.c:
// struct node (a tree: int height, int key, Tree left, Tree right), its
// typedef Node, struct list (value, next), struct pair (char tag, int value,
// links a and b) and struct point (no links). The store's typeAnnotation is
// the only record of each role, and the panel shows what's there.

setUpPanelEnvironment();

const ROLES_PROGRAM = 'roles_program.c, its types given to the store with addTypeDeclaration';

/** What the latest step draws with the store's annotation now: list labels and tree nodes. */
const drawnNow = () => {
  const { parser, userAnnotation } = useGlobalStore.getState().visualizer;
  const graph = parser.parseState(STATE, userAnnotation) as
    | { lists?: DrawnLists; trees?: DrawnTrees }
    | undefined;
  return {
    listNodes: graph?.lists?.nodes.map((node) => `${node.key}:${node.label}`) ?? [],
    treeNodes: graph?.trees?.nodes.map((node) => `${node.key}:${node.label}`) ?? [],
  };
};

describe('roles', () => {
  it('each struct reads the role it’s drawn as by default', async () => {
    loadProgram();
    await renderPanel();
    const read = ['struct node', 'Node', 'struct list', 'struct pair', 'struct point'].map(
      (type) => `${type}: ${roleOf(type)}`
    );
    expect(
      read,
      `${ROLES_PROGRAM}: the role button of each type in the panel. struct node is a tree (tree.found), the typedef Node and struct point aren’t drawn, struct list and struct pair (no found) are lists`
    ).toEqual([
      'struct node: Binary Tree Node',
      'Node: Not Visualized',
      'struct list: Linked List Node',
      'struct pair: Linked List Node',
      'struct point: Not Visualized',
    ]);
  });

  it('shows what the store has, not a role of its own', async () => {
    loadProgram();
    const pairAsTree: BinaryTreeAnnotation = {
      typeName: 'struct pair',
      type: DataStructureType.BinaryTree,
      value: { name: 'value', typeName: 'int', isChar: false },
      left: { name: 'b', typeName: 'struct pair *', isChar: false },
      right: { name: 'a', typeName: 'struct pair *', isChar: false },
    };
    useGlobalStore.getState().updateTypeAnnotation(pairAsTree);
    await renderPanel();
    expect(
      [
        roleOf('struct pair'),
        ...['Node Data', 'Left Child', 'Right Child'].map((f) => shownField('struct pair', f)),
      ],
      `${ROLES_PROGRAM}, then the store’s struct pair set to a tree of value, left b, right a before the panel opens: the role and the three selects`
    ).toEqual(['Binary Tree Node', 'value', 'b', 'a']);
  });

  it('switches a struct from list to tree and back, with each role’s first choice', async () => {
    loadProgram();
    const user = await renderPanel();
    await pickRole(user, 'struct pair', 'Binary Tree Node');
    expect(
      [roleOf('struct pair'), storedRole('struct pair'), fieldCaptions('struct pair').join(', ')],
      `${ROLES_PROGRAM}, struct pair switched to Binary Tree Node: its role, the store’s annotation (the first value and first two links), and the selects shown`
    ).toEqual([
      'Binary Tree Node',
      'tree: value tag, left a, right b',
      'Node Data, Left Child, Right Child',
    ]);
    await pickRole(user, 'struct pair', 'Linked List Node');
    expect(
      [roleOf('struct pair'), storedRole('struct pair'), fieldCaptions('struct pair').join(', ')],
      `${ROLES_PROGRAM}, struct pair switched to Binary Tree Node and back to Linked List Node`
    ).toEqual(['Linked List Node', 'list: value tag, next a', 'Node Data, Next Node']);
  });

  it('a role the struct can’t have says so and draws nothing for it', async () => {
    loadProgram();
    const user = await renderPanel();
    await pickRole(user, 'struct list', 'Binary Tree Node');
    expect(
      [roleOf('struct list'), storedRole('struct list')],
      `${ROLES_PROGRAM}, struct list (one link) switched to Binary Tree Node: the role reads it, and the store has no annotation for it`
    ).toEqual(['Binary Tree Node', 'not drawn']);
    expect(
      rowText('struct list'),
      `${ROLES_PROGRAM}, struct list switched to Binary Tree Node: its row explains, in the list’s words`
    ).toContain('No possible binary tree annotation can be made');
    expect(
      drawnNow().listNodes,
      `${ROLES_PROGRAM}, struct list switched to Binary Tree Node: parsing the @state step draws no list node (the list node is ${LIST_NODE})`
    ).toEqual([]);

    await pickRole(user, 'struct point', 'Linked List Node');
    expect(
      [roleOf('struct point'), storedRole('struct point')],
      `${ROLES_PROGRAM}, struct point (no links) switched to Linked List Node: the role reads it, and the store has no annotation for it`
    ).toEqual(['Linked List Node', 'not drawn']);
    expect(
      rowText('struct point'),
      `${ROLES_PROGRAM}, struct point switched to Linked List Node: its row explains`
    ).toContain('No possible linked list annotation can be made');
  });

  it('a tree whose links are typed Tree can be drawn as a list instead', async () => {
    loadProgram();
    const user = await renderPanel();
    await pickRole(user, 'struct node', 'Linked List Node');
    expect(
      [storedRole('struct node'), drawnNow().treeNodes.join(', ') || '(none)'],
      `${ROLES_PROGRAM}, struct node (Tree left, right, where Tree is struct node *) switched to Linked List Node: a list through its first link, and no tree node drawn`
    ).toEqual(['list: value height, next left', '(none)']);
    expect(
      drawnNow().listNodes,
      `${ROLES_PROGRAM}, struct node switched to Linked List Node: the @state step’s list nodes, which now include struct node ${TREE_NODE} (height 1)`
    ).toContain(`${TREE_NODE}:1`);
    expect(
      await offeredFields(user, 'struct node', 'Next Node'),
      `${ROLES_PROGRAM}, struct node switched to Linked List Node: the fields Next Node offers`
    ).toEqual(['left', 'right']);
  });
});

describe('"Not Visualized" stops a struct being drawn', () => {
  it('for a tree: the store drops it and the step draws no tree node; picking the tree again brings it back', async () => {
    loadProgram();
    const user = await renderPanel();
    expect(
      drawnNow().treeNodes,
      `precondition, ${ROLES_PROGRAM}: the @state step draws struct node ${TREE_NODE} (height 1) as a tree node`
    ).toEqual([`${TREE_NODE}:1`]);
    await pickRole(user, 'struct node', 'Not Visualized');
    expect(
      [
        roleOf('struct node'),
        storedRole('struct node'),
        drawnNow().treeNodes.join(', ') || '(none)',
      ],
      `${ROLES_PROGRAM}, struct node switched to Not Visualized: its role, the store’s annotation, and the tree nodes parsing the @state step draws`
    ).toEqual(['Not Visualized', 'not drawn', '(none)']);
    await pickRole(user, 'struct node', 'Binary Tree Node');
    expect(
      [storedRole('struct node'), drawnNow().treeNodes.join(', ')],
      `${ROLES_PROGRAM}, struct node switched to Not Visualized and back to Binary Tree Node: found’s fields again, and the node drawn`
    ).toEqual(['tree: value height, left left, right right', `${TREE_NODE}:1`]);
  });

  it('for a list: the store drops it and the step draws no list node', async () => {
    loadProgram();
    const user = await renderPanel();
    expect(
      drawnNow().listNodes,
      `precondition, ${ROLES_PROGRAM}: the @state step draws struct list ${LIST_NODE} (value 4) as a list node`
    ).toEqual([`${LIST_NODE}:4`]);
    await pickRole(user, 'struct list', 'Not Visualized');
    expect(
      [
        roleOf('struct list'),
        storedRole('struct list'),
        drawnNow().listNodes.join(', ') || '(none)',
      ],
      `${ROLES_PROGRAM}, struct list switched to Not Visualized: today it was still drawn, as only the panel’s own copy changed`
    ).toEqual(['Not Visualized', 'not drawn', '(none)']);
  });
});

describe('a tree’s three selects', () => {
  it('show found’s fields and offer the values and the links', async () => {
    loadProgram();
    const user = await renderPanel();
    expect(
      fieldCaptions('struct node'),
      `${ROLES_PROGRAM}: the selects in struct node’s row`
    ).toEqual(['Node Data', 'Left Child', 'Right Child']);
    const shown = ['Node Data', 'Left Child', 'Right Child'].map((f) =>
      shownField('struct node', f)
    );
    expect(
      shown,
      `${ROLES_PROGRAM}: the field each of struct node’s selects shows, tree.found`
    ).toEqual(['height', 'left', 'right']);
    expect(
      await offeredFields(user, 'struct node', 'Node Data'),
      `${ROLES_PROGRAM}: struct node’s Node Data offers tree.values`
    ).toEqual(['height', 'key']);
    expect(
      await offeredFields(user, 'struct node', 'Left Child'),
      `${ROLES_PROGRAM}: struct node’s Left Child offers tree.links`
    ).toEqual(['left', 'right']);
    expect(
      await offeredFields(user, 'struct node', 'Right Child'),
      `${ROLES_PROGRAM}: struct node’s Right Child offers tree.links`
    ).toEqual(['left', 'right']);
  });

  it('picking Node Data changes the value drawn', async () => {
    loadProgram();
    const user = await renderPanel();
    await pickField(user, 'struct node', 'Node Data', 'key');
    expect(
      [
        shownField('struct node', 'Node Data'),
        storedRole('struct node'),
        drawnNow().treeNodes.join(', '),
      ],
      `${ROLES_PROGRAM}, struct node’s Node Data set to key: the select, the store, and the node’s label (key is 7)`
    ).toEqual(['key', 'tree: value key, left left, right right', `${TREE_NODE}:7`]);
  });

  it.each([
    ['Left Child', 'right'],
    ['Right Child', 'left'],
  ])('picking for %s the field the other child has swaps the two', async (field, name) => {
    loadProgram();
    const user = await renderPanel();
    await pickField(user, 'struct node', field, name);
    expect(
      [
        shownField('struct node', 'Left Child'),
        shownField('struct node', 'Right Child'),
        storedRole('struct node'),
      ],
      `${ROLES_PROGRAM}, struct node’s ${field} set to ${name}, which the other child had: Left Child’s select, Right Child’s, and the store`
    ).toEqual(['right', 'left', 'tree: value height, left right, right left']);
  });
});
