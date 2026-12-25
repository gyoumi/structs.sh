import { beforeAll, describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import {
  describeState,
  drawnAt,
  listsProgram,
  type Recorded,
  recorded,
  showNodes,
} from './__tests__/listsTestKit';

// drawLists while C inserts and deletes one pointer at a time
// (docs/structs-compiler.md, section 17, "Rows"), recorded for real and drawn
// step by step, each from the drawing of the step before, as the page does.
// Each step is before its line runs. A list's straight row is the longest
// chain that ends it; a node pointing into a row starts a row 145 below; a
// list below another is 182 below its last row. When two chains are as long
// as each other, the first is the one that was on the shared node's row at
// the step before (the further left if both were), else the one with the
// lowest address.

const ROW_1 = 'y = 25';
const nodesAt = (program: Recorded, source: string, marker: string, nth = 1) => {
  const { state, lists } = drawnAt(program, source, marker, nth);
  return {
    where: `${program.name} at @${marker}, drawn from every step before it (${describeState(state)})`,
    nodes: showNodes(lists),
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
      `n->next = head->next: 1 and 9 both point at 2, chains of one each. At the step before, 1 was on 2's row and 9 was a list of its own, so 1 -> 2 -> 3 stays on its row (${ROW_1}) and 9 starts a row 145 below, one column left of 2`,
      '1@100,25 2@202,25 3@304,25 9@100,170',
    ],
    ['second-linked', 'head->next = n: 1 -> 9 -> 2 -> 3', '1@100,25 9@202,25 2@304,25 3@406,25'],
    [
      'second-unlinked',
      'head->next = gone->next: 1 and 9 both point at 2 again; at the step before, both were on 2’s row (1 -> 9 -> 2) and 1 was further left, so 9 goes below',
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
      `back to front (3, then 2, then 1, then 9): 1 and 9 both point at 2; 1 was on 2’s row at the step before and 9 wasn’t, so the list stays on its row (${ROW_1}) and 9 goes below`,
      '1@100,25 2@202,25 3@304,25 9@100,170',
    ],
    ['back-second-linked', 'back to front, head->next = n', '1@100,25 9@202,25 2@304,25 3@406,25'],
    [
      'back-second-unlinked',
      'back to front, head->next = gone->next: 1 and 9 both were on 2’s row at the step before, and 1 further left, so 9 goes below',
      '1@100,25 2@202,25 3@304,25 9@100,170',
    ],
    [
      'list-second-tie',
      `with the head in a struct list, in a helper: 1 was on 2’s row at the step before and 9 wasn’t, so 1 -> 2 -> 3 stays on its row (${ROW_1}) and 9 goes below`,
      '1@100,25 2@202,25 3@304,25 9@100,170',
    ],
    [
      'list-second-unlinked',
      'with the head in a struct list, in a helper: 1 and 9 were both on 2’s row at the step before, and 1 further left, so 9 goes below',
      '1@100,25 2@202,25 3@304,25 9@100,170',
    ],
  ])('@%s', (marker, what, expected) => {
    const { where, nodes } = nodesAt(program, source, marker);
    expect(
      nodes,
      `${where}: ${what}. Nodes as label@x,y, top row first; x = 100 + 102 × column`
    ).toBe(expected);
  });
});
