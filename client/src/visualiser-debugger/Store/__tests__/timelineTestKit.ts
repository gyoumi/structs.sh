import { drawLists, type DrawnLists } from '../../Component/Visualizer/Lists/drawLists';
import {
  madeState,
  NODE_ANNOTATION,
} from '../../Component/Visualizer/Lists/__tests__/listsTestKit';
import { DataStructureType, type UserAnnotation } from '../../Types/annotationType';
import type { HeapStruct, ProgramState } from '../../Types/programState';

// Timelines for frontendStateStore's tests (docs/structs-compiler.md, section 18)
// whose lists are drawn in other places once the steps before them are known.

/** One `struct tnode` with no children, drawn as a tree under TREE_AND_LIST. */
const TREE_NODE: HeapStruct = {
  addr: '0x900',
  typeName: 'struct tnode',
  value: {
    key: { typeName: 'int', value: 7 },
    left: { typeName: 'struct tnode *', value: '0x0' },
    right: { typeName: 'struct tnode *', value: '0x0' },
  },
};

/** `struct node` as a list (NODE_ANNOTATION) and `struct tnode` as a tree. */
export const TREE_AND_LIST: UserAnnotation = {
  typeAnnotation: {
    ...NODE_ANNOTATION.typeAnnotation,
    'struct tnode': {
      typeName: 'struct tnode',
      type: DataStructureType.BinaryTree,
      value: { name: 'key', typeName: 'int', isChar: false },
      left: { name: 'left', typeName: 'struct tnode *', isChar: false },
      right: { name: 'right', typeName: 'struct tnode *', isChar: false },
    },
  },
  stackAnnotation: {},
};

/**
 * Even steps: head -> 2 -> 3. Odd step i: the same, and a node labelled i, `fresh`, alone at 0x100,
 * the lowest address. Drawn on its own, an odd step puts i's list on top; drawn from the step before,
 * 2 -> 3 was drawn there, so it stays on top and i goes below. Even steps look the same either way.
 * Every step also has one tree node, which only TREE_AND_LIST draws.
 */
export const placesTimeline = (count: number): ProgramState[] =>
  Array.from({ length: count }, (_, i) => {
    const list = [
      { at: '0x200', value: 2, next: '0x300' },
      { at: '0x300', value: 3, next: '0x0' },
    ];
    return i % 2 === 0
      ? madeState(list, [['head', '0x200']], [TREE_NODE])
      : madeState(
          [...list, { at: '0x100', value: i, next: '0x0' }],
          [
            ['head', '0x200'],
            ['fresh', '0x100'],
          ],
          [TREE_NODE]
        );
  });

/** Every step drawn in order, each from the drawing of the step before; the first from none. */
export const replayLists = (states: readonly ProgramState[], annotation: UserAnnotation) => {
  const out: (DrawnLists | undefined)[] = [];
  states.forEach((state, i) => {
    out.push(drawLists(state, annotation, i === 0 ? undefined : out[i - 1]));
  });
  return out;
};
