import { beforeAll, describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import { drawLists } from './drawLists';
import {
  defaultAnnotations,
  describeState,
  listsProgram,
  type Recorded,
  recorded,
  showNames,
  showNodes,
  stepAt,
} from './__tests__/listsTestKit';

// drawLists while C inserts and deletes one pointer at a time
// (docs/structs-compiler.md, section 17, "Rows"), recorded for real. Each
// step is before its line runs. A list's straight row is the longest chain
// that ends it; a node pointing into a row starts a row 145 below; a list
// below another is 182 below its last row. When two chains are as long as
// each other, the first has a node a non-list struct points at (as
// list->head does), then a node the earliest variable points at, then the
// lowest address.

const ROW_1 = 'y = 25';
const nodesAt = (program: Recorded, source: string, marker: string, nth = 1) => {
  const state = stepAt(program, source, marker, nth);
  return {
    where: `${program.name} at @${marker} (${describeState(state)})`,
    nodes: showNodes(drawLists(state, program.annotation)),
  };
};

describe('inserting and deleting at each place of 1 -> 2 -> 3, on __tests__/edits.c', () => {
  const source = listsProgram('edits.c');
  let program: Recorded;
  beforeAll(async () => {
    program = await recorded('edits.c', source);
  }, CLANG_TIMEOUT);

  it.each([
    [
      'first-new',
      'front to back: 9 is made and points nowhere yet, so it’s a list of its own, below 1 -> 2 -> 3 (lower addresses), 182 below the first row',
      '1@100,25 2@202,25 3@304,25 9@100,207',
    ],
    [
      'first-linked',
      'n->next = head: 9 -> 1 -> 2 -> 3 is one row, and 9 takes the first column',
      '9@100,25 1@202,25 2@304,25 3@406,25',
    ],
    [
      'first-unlinked',
      'head = head->next: the pointers between nodes haven’t changed, so neither has any place',
      '9@100,25 1@202,25 2@304,25 3@406,25',
    ],
    [
      'first-freed',
      'free(gone): 9 is gone and 1 -> 2 -> 3 starts in the first column again',
      '1@100,25 2@202,25 3@304,25',
    ],
    [
      'second-tie',
      `n->next = head->next: 1 and 9 both point at 2, chains of one each. head, the earliest variable, is on 1, so 1 -> 2 -> 3 stays on its row (${ROW_1}) and 9 starts a row 145 below, one column left of 2`,
      '1@100,25 2@202,25 3@304,25 9@100,170',
    ],
    ['second-linked', 'head->next = n: 1 -> 9 -> 2 -> 3', '1@100,25 9@202,25 2@304,25 3@406,25'],
    [
      'second-unlinked',
      'head->next = gone->next: 1 and 9 both point at 2 again; head is on 1, so 9 goes below',
      '1@100,25 2@202,25 3@304,25 9@100,170',
    ],
    [
      'middle-tie',
      'n->next = head->next->next: 2 and 9 both point at 3, but 1 -> 2 is the longer chain, so 9 starts a row below, one column left of 3',
      '1@100,25 2@202,25 3@304,25 9@202,170',
    ],
    [
      'middle-linked',
      'head->next->next = n: 1 -> 2 -> 9 -> 3',
      '1@100,25 2@202,25 9@304,25 3@406,25',
    ],
    [
      'middle-unlinked',
      'head->next->next = gone->next: 2 and 9 both point at 3; 1 -> 2 is longer, so 9 goes below',
      '1@100,25 2@202,25 3@304,25 9@202,170',
    ],
    ['middle-freed', 'free(gone)', '1@100,25 2@202,25 3@304,25'],
    [
      'last-new',
      'n = node(9, NULL): a list of its own below',
      '1@100,25 2@202,25 3@304,25 9@100,207',
    ],
    ['last-linked', '3->next = n: 1 -> 2 -> 3 -> 9', '1@100,25 2@202,25 3@304,25 9@406,25'],
    [
      'last-unlinked',
      '3->next = NULL: 9 is a list of its own again',
      '1@100,25 2@202,25 3@304,25 9@100,207',
    ],
    [
      'back-second-tie',
      `back to front (3, then 2, then 1, then 9): 1 and 9 both point at 2; head is on 1, so the list stays on its row (${ROW_1}) and 9 goes below`,
      '1@100,25 2@202,25 3@304,25 9@100,170',
    ],
    ['back-second-linked', 'back to front, head->next = n', '1@100,25 9@202,25 2@304,25 3@406,25'],
    [
      'back-second-unlinked',
      'back to front, head->next = gone->next: head is on 1, so 9 goes below',
      '1@100,25 2@202,25 3@304,25 9@100,170',
    ],
    [
      'list-second-tie',
      `with the head in a struct list: insert_second's variables are l (a struct list *) and n, on 9, but l->head points at 1, so 1 -> 2 -> 3 stays on its row (${ROW_1}) and 9 goes below`,
      '1@100,25 2@202,25 3@304,25 9@100,170',
    ],
    [
      'list-second-unlinked',
      'with the head in a struct list: delete_second’s gone is on 9, but l->head is on 1, so 9 goes below',
      '1@100,25 2@202,25 3@304,25 9@100,170',
    ],
  ])('@%s', (marker, what, expected) => {
    const { where, nodes } = nodesAt(program, source, marker);
    expect(
      nodes,
      `${where}: ${what}. Nodes as label@x,y, top row first; x = 100 + 102 × column`
    ).toBe(expected);
  });
  it('counts a hidden variable in a tie, so hiding a name moves nothing', () => {
    const state = stepAt(program, source, 'second-tie');
    const annotation = defaultAnnotations(program.recording.types, { head: null });
    const lists = drawLists(state, annotation);
    expect(
      { nodes: showNodes(lists), names: showNames(lists) },
      `edits.c at @second-tie (${describeState(state)}) with stackAnnotation { head: null }: 1 and 9 both point at 2. head (on 1) is hidden, so it has no name, but it's still the earliest variable pointing into either chain, ahead of n and gone (both on 9: the new 9 is in the old one's freed place), so 1 -> 2 -> 3 stays on its row and 9 goes below, as with head shown`
    ).toEqual({ nodes: '1@100,25 2@202,25 3@304,25 9@100,170', names: ['9: n gone'] });
  });
});

describe('each tie rule alone, on __tests__/ties.c', () => {
  const source = listsProgram('ties.c');
  let program: Recorded;
  beforeAll(async () => {
    program = await recorded('ties.c', source);
  }, CLANG_TIMEOUT);

  it('with no variable on either chain, the lowest address goes first: 9, made first', () => {
    const { where, nodes } = nodesAt(program, source, 'look', 1);
    expect(
      nodes,
      `${where}, the first call: 9 and 1 both point at 2. look() has no pointer variables, and 9 has a lower address than 1, so 9 -> 2 -> 3 is the straight row and 1 starts a row below; 8, alone, is the next list`
    ).toBe('9@100,25 2@202,25 3@304,25 1@100,170 8@100,352');
  });

  it('with no variable on either chain, the lowest address goes first: 1, made before 8', () => {
    const { where, nodes } = nodesAt(program, source, 'look', 2);
    expect(
      nodes,
      `${where}, the second call: 9 points nowhere (the top list, the lowest address), and 1 and 8 both point at 2; 1 has the lower address, so 1 -> 2 -> 3 is straight and 8 below`
    ).toBe('9@100,25 1@100,207 2@202,207 3@304,207 8@100,352');
  });

  it('a node the earliest variable points at goes first, ahead of a lower address', () => {
    const { where, nodes } = nodesAt(program, source, 'relinked', 1);
    expect(
      nodes,
      `${where}, relink(high, 2): 1 and 8 both point at 2; relink's variables are from (on 8) then to (on 2), so 8's chain goes first though 1 has the lower address`
    ).toBe('9@100,25 8@100,207 2@202,207 3@304,207 1@100,352');
  });

  it('only a tie looks at variables: a longer chain stays straight whatever the variables point at', () => {
    const { where, nodes } = nodesAt(program, source, 'relinked', 2);
    expect(
      nodes,
      `${where}, relink(low, 3): 9 and 2 both point at 3; from is on 9, but 1 -> 2 is the longer chain, so 9 starts a row below, one column left of 3`
    ).toBe('1@100,25 2@202,25 3@304,25 9@202,170 8@100,352');
  });

  it('a node a non-list struct points at goes first, ahead of the earliest variable and a lower address', () => {
    const { where, nodes } = nodesAt(program, source, 'list-tie');
    expect(
      nodes,
      `${where}: 1 and 9 both point at 2. n (on 9) is insert_second's only variable on a node, and 9 has the lower address, but l->head (a struct list on the heap) points at 1, so 1 -> 2 -> 3 is straight and 9 goes below`
    ).toBe('1@100,25 2@202,25 3@304,25 9@100,170 8@100,352');
  });
});
