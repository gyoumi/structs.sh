import { beforeAll, describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import { DataStructureType, type UserAnnotation } from '@/visualiser-debugger/Types/annotationType';
import { drawLists } from './drawLists';
import { drawTrees } from '../Trees/drawTrees';
import {
  defaultAnnotations,
  describeState,
  listsProgram,
  madeState,
  NODE_ANNOTATION,
  type Recorded,
  recorded,
  showArrows,
  showNames,
  showNodes,
  stepAt,
} from './__tests__/listsTestKit';

// drawLists (docs/structs-compiler.md, section 17): rows, places, labels and
// names, on real C compiled and recorded. The annotation is each recorded
// struct's defaultAnnotation, as the store has it. Places: a column is 102
// across from x = 100; the first row is at y = 25; the next list's straight
// row is 98 + 21 + 63 = 182 below a list's last row, and 20 more for each
// name after the second on one node of that row.

const drawnAt = (
  program: Recorded,
  source: string,
  marker: string,
  annotation?: UserAnnotation
) => {
  const state = stepAt(program, source, marker);
  const lists = drawLists(state, annotation ?? program.annotation);
  return {
    where: `${program.name} at @${marker} (${describeState(state)})`,
    drawn: { nodes: showNodes(lists), arrows: showArrows(lists), names: showNames(lists) },
    lists,
  };
};

describe('rows and places, on __tests__/rows.c', () => {
  const source = listsProgram('rows.c');
  let program: Recorded;
  beforeAll(async () => {
    program = await recorded('rows.c', source);
  }, CLANG_TIMEOUT);

  it('draws nothing, but not undefined, when struct node is a list and none is on the heap', () => {
    const { where, lists } = drawnAt(program, source, 'empty');
    expect(lists, `${where}: struct node is drawn as a list, and nothing is allocated yet`).toEqual(
      {
        nodes: [],
        arrows: [],
        names: [],
      }
    );
  });

  it('is undefined when no struct is drawn as a list', () => {
    const state = stepAt(program, source, 'two');
    const treeOnly: UserAnnotation = {
      typeAnnotation: Object.fromEntries(
        Object.entries(program.annotation.typeAnnotation).filter(
          ([, a]) => a.type === DataStructureType.BinaryTree
        )
      ),
      stackAnnotation: {},
    };
    expect(
      drawLists(state, treeOnly),
      'rows.c at @two with only struct tnode annotated, as a tree'
    ).toBeUndefined();
    expect(
      drawLists(state, { typeAnnotation: {}, stackAnnotation: {} }),
      'rows.c at @two with nothing annotated'
    ).toBeUndefined();
  });

  it('puts one node in the first column of the first row', () => {
    const { where, drawn } = drawnAt(program, source, 'one');
    expect(drawn, `${where}: only 3 is made, and a points at it`).toEqual({
      nodes: '3@100,25',
      arrows: '(none)',
      names: ['3: a'],
    });
  });

  it('puts two lists down the page by the lowest address in each, 182 apart', () => {
    const { where, drawn } = drawnAt(program, source, 'two');
    expect(
      drawn,
      `${where}: 1 -> 2 -> 3 has the lowest address (3 was made first) though its first node, 1, was made last; 4 -> 5 was made in between. So 1 -> 2 -> 3 is on top at y = 25, x = 100 + 102 × column, and 4 -> 5 at y = 25 + 98 + 21 + 63 = 207`
    ).toEqual({
      nodes: '1@100,25 2@202,25 3@304,25 4@100,207 5@202,207',
      arrows: '1->2 2->3 4->5',
      names: ['1: a', '4: b'],
    });
  });

  it('draws no tree node, and a tree doesn’t move a list', () => {
    const { where, drawn } = drawnAt(program, source, 'tree');
    expect(
      drawn,
      `${where}: as at @two, with a struct tnode on the heap drawn as a tree by default, and c = NULL`
    ).toEqual({
      nodes: '1@100,25 2@202,25 3@304,25 4@100,207 5@202,207',
      arrows: '1->2 2->3 4->5',
      names: ['1: a', '4: b'],
    });
  });

  it('makes room under a row for a third name, in the order the step’s variables have them', () => {
    const { where, drawn } = drawnAt(program, source, 'three');
    expect(
      drawn,
      `${where}: a, c and d (declared in that order) point at 1, so the first list's row is 20 taller and 4 -> 5 moves to y = 25 + 98 + 20 + 21 + 63 = 227`
    ).toEqual({
      nodes: '1@100,25 2@202,25 3@304,25 4@100,227 5@202,227',
      arrows: '1->2 2->3 4->5',
      names: ['1: a c d', '4: b'],
    });
  });
});

describe('details, on __tests__/details.c', () => {
  const source = listsProgram('details.c');
  let program: Recorded;
  beforeAll(async () => {
    program = await recorded('details.c', source);
  }, CLANG_TIMEOUT);

  it('draws a real 0, an int of 11 characters, and no arrow for a next never set', () => {
    const { where, drawn } = drawnAt(program, source, 'before-free');
    expect(
      drawn,
      `${where}: z (9) was made first and its next was never written, so it's a list of its own on top; x (0, written) -> y (-2147483648) is the next list, 182 below`
    ).toEqual({
      nodes: '9@100,25 0@100,207 -2147483648@202,207',
      arrows: '0->-2147483648',
      names: ['-2147483648: y', '0: x', '9: z'],
    });
  });

  it('ends a list at a pointer to a freed node, and names nothing for a pointer to one', () => {
    const { where, drawn } = drawnAt(program, source, 'freed');
    expect(
      drawn,
      `${where}: y was freed, so x->next and y point at memory that isn't on the heap: no arrow, and no name y`
    ).toEqual({ nodes: '9@100,25 0@100,207', arrows: '(none)', names: ['0: x', '9: z'] });
  });

  it('draws every kind of list, with chars as C writes them, a value never set as ??, long values in full, and prev left out', () => {
    const { where, drawn } = drawnAt(program, source, 'kinds');
    expect(
      drawn,
      `${where}: six lists by lowest address, 182 apart: 9 (z, u); 0 (x, v); g, made in y's old place, whose value was never written (??); struct letter 'a' -> '\\n' (p, w; a char is written as in C); struct real 3.14159265358979 in full (it's shortened only as it's drawn); struct dnode 1 -> 2, whose prev (2 -> 1) isn't drawn. Names in the order the variables are declared: z x y g p q e f w v u`
    ).toEqual({
      nodes:
        "9@100,25 0@100,207 ??@100,389 'a'@100,571 '\\n'@202,571 3.14159265358979@100,753 1@100,935 2@202,935",
      arrows: "'a'->'\\n' 1->2",
      names: ["'a': p w", '0: x v', '1: e', '2: f', '3.14159265358979: q', '9: z u', '??: g'],
    });
  });

  it('hides the names the user turned off', () => {
    const annotation = defaultAnnotations(program.recording.types, { v: null, u: null });
    const { where, drawn } = drawnAt(program, source, 'kinds', annotation);
    expect(
      drawn.names,
      `${where}, with stackAnnotation { v: null, u: null } (picked as Not Visualized): only x on 0 and z on 9`
    ).toEqual(["'a': p w", '0: x', '1: e', '2: f', '3.14159265358979: q', '9: z', '??: g']);
  });

  it('draws nothing of a struct that isn’t drawn as a list, and names nothing on it', () => {
    const annotation = defaultAnnotations(program.recording.types);
    delete annotation.typeAnnotation['struct letter'];
    const { where, drawn } = drawnAt(program, source, 'kinds', annotation);
    expect(
      drawn,
      `${where}, with struct letter not annotated: the letters, and p and w on them, go, and the lists below move up 182`
    ).toEqual({
      nodes: '9@100,25 0@100,207 ??@100,389 3.14159265358979@100,571 1@100,753 2@202,753',
      arrows: '1->2',
      names: ['0: x v', '1: e', '2: f', '3.14159265358979: q', '9: z u', '??: g'],
    });
  });
});

describe('states made by hand', () => {
  // C can't make it: a struct node whose next is cast to a struct letter is
  // recorded as a struct node.
  it('draws an arrow to a node of another kind, and makes them one list', () => {
    const annotation: UserAnnotation = {
      typeAnnotation: {
        ...NODE_ANNOTATION.typeAnnotation,
        'struct letter': {
          typeName: 'struct letter',
          type: DataStructureType.LinkedList,
          value: { name: 'c', typeName: 'char', isChar: true },
          next: { name: 'next', typeName: 'struct letter *' },
        },
      },
      stackAnnotation: {},
    };
    const state = madeState([{ at: '0x100', value: 1, next: '0x200' }]);
    state.heap['0x200'] = {
      addr: '0x200',
      typeName: 'struct letter',
      value: {
        c: { typeName: 'char', value: 97 },
        next: { typeName: 'struct letter *', value: '0x0' },
      },
    };
    const lists = drawLists(state, annotation);
    expect(
      { nodes: showNodes(lists), arrows: showArrows(lists) },
      "made by hand: struct node 1@0x100 whose next holds 0x200, where struct letter 'a' is; both structs are drawn as lists. The node its next points at is drawn, so there's an arrow, and the two are one list on one row"
    ).toEqual({ nodes: "1@100,25 'a'@202,25", arrows: "1->'a'" });
  });

  // C can't choose what reused memory holds, so the next is made by hand.
  it('follows a next that was never set', () => {
    const state = madeState([
      { at: '0x100', value: 1, next: '0x200' },
      { at: '0x200', value: 2, next: '0x0' },
    ]);
    state.heap['0x100'].value.next = { typeName: 'struct node *', value: '0x200', unset: true };
    const lists = drawLists(state, NODE_ANNOTATION);
    expect(
      { nodes: showNodes(lists), arrows: showArrows(lists) },
      'made by hand: 1@0x100 whose next was never written but holds 0x200 (as reused memory can), where 2 is. A next that was never set is followed, as trees and the old lists do, so 1 -> 2 is one row'
    ).toEqual({ nodes: '1@100,25 2@202,25', arrows: '1->2' });
  });
});

describe('a value that’s a struct', () => {
  const pairs = `#include <stdlib.h>
struct pair { int toString; int b; };
struct node { struct pair value; struct node *next; };
struct tree { struct pair value; struct tree *left; struct tree *right; };
int main(void) {
    struct node *n = malloc(sizeof(struct node));
    n->value.toString = 1;
    n->value.b = 2;
    n->next = NULL;
    struct tree *t = malloc(sizeof(struct tree));
    t->value.toString = 3;
    t->value.b = 4;
    t->left = NULL;
    t->right = NULL;
    return 0; // @made
}
`;
  const field = (name: string, typeName: string) => ({ name, typeName, isChar: false });
  let program: Recorded;
  beforeAll(async () => {
    program = await recorded('pairs.c', pairs);
  }, CLANG_TIMEOUT);

  it('is labelled {…} in a list, even with a field called toString', () => {
    const state = stepAt(program, pairs, 'made');
    const annotation: UserAnnotation = {
      typeAnnotation: {
        'struct node': {
          typeName: 'struct node',
          type: DataStructureType.LinkedList,
          value: field('value', 'struct pair'),
          next: { name: 'next', typeName: 'struct node *' },
        },
      },
      stackAnnotation: {},
    };
    expect(
      showNodes(drawLists(state, annotation)),
      `pairs.c at @made (${describeState(state)}), struct node drawn as a list with value its struct pair { int toString; int b; } field: a value that's a struct is written {…}, and a field called toString mustn't break that`
    ).toBe('{…}@100,25');
  });

  it('is labelled {…} in a tree, even with a field called toString', () => {
    const state = stepAt(program, pairs, 'made');
    const annotation: UserAnnotation = {
      typeAnnotation: {
        'struct tree': {
          typeName: 'struct tree',
          type: DataStructureType.BinaryTree,
          value: field('value', 'struct pair'),
          left: field('left', 'struct tree *'),
          right: field('right', 'struct tree *'),
        },
      },
      stackAnnotation: {},
    };
    expect(
      drawTrees(state, annotation)?.nodes.map(({ label }) => label),
      `pairs.c at @made (${describeState(state)}), struct tree drawn as a tree with value its struct pair { int toString; int b; } field: a value that's a struct is written {…} in trees too (section 17), and a field called toString mustn't break that`
    ).toEqual(['{…}']);
  });
});
