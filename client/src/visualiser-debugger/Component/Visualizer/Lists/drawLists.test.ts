import { beforeAll, describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import { DataStructureType, type UserAnnotation } from '@/visualiser-debugger/Types/annotationType';
import { drawLists } from './drawLists';
import {
  defaultAnnotations,
  describeState,
  listsProgram,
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

  it('draws a real 0, an int of 11 characters uncut, and no arrow for a next never set', () => {
    const { where, drawn } = drawnAt(program, source, 'before-free');
    expect(
      drawn,
      `${where}: z (9) was made first and its next was never written, so it's a list of its own on top; x (0, written) -> y (-2147483648, 11 characters so not cut) is the next list, 182 below`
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

  it('draws every kind of list, with chars as C writes them, a value never set as ??, long values cut, and prev left out', () => {
    const { where, drawn } = drawnAt(program, source, 'kinds');
    expect(
      drawn,
      `${where}: six lists by lowest address, 182 apart: 9 (z, u); 0 (x, v); g, made in y's old place, whose value was never written (??); struct letter 'a' -> '\\n' (p, w; a char is written as in C); struct real 3.14159265358979 cut to 10 characters and …; struct dnode 1 -> 2, whose prev (2 -> 1) isn't drawn. Names in the order the variables are declared: z x y g p q e f w v u`
    ).toEqual({
      nodes:
        "9@100,25 0@100,207 ??@100,389 'a'@100,571 '\\n'@202,571 3.14159265…@100,753 1@100,935 2@202,935",
      arrows: "'a'->'\\n' 1->2",
      names: ["'a': p w", '0: x v', '1: e', '2: f', '3.14159265…: q', '9: z u', '??: g'],
    });
  });

  it('hides the names the user turned off', () => {
    const annotation = defaultAnnotations(program.recording.types, { v: null, u: null });
    const { where, drawn } = drawnAt(program, source, 'kinds', annotation);
    expect(
      drawn.names,
      `${where}, with stackAnnotation { v: null, u: null } (picked as Not Visualized): only x on 0 and z on 9`
    ).toEqual(["'a': p w", '0: x', '1: e', '2: f', '3.14159265…: q', '9: z', '??: g']);
  });

  it('draws nothing of a struct that isn’t drawn as a list, and names nothing on it', () => {
    const annotation = defaultAnnotations(program.recording.types);
    delete annotation.typeAnnotation['struct letter'];
    const { where, drawn } = drawnAt(program, source, 'kinds', annotation);
    expect(
      drawn,
      `${where}, with struct letter not annotated: the letters, and p and w on them, go, and the lists below move up 182`
    ).toEqual({
      nodes: '9@100,25 0@100,207 ??@100,389 3.14159265…@100,571 1@100,753 2@202,753',
      arrows: '1->2',
      names: ['0: x v', '1: e', '2: f', '3.14159265…: q', '9: z u', '??: g'],
    });
  });
});
