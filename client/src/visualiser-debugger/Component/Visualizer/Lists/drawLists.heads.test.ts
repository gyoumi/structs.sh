import { beforeAll, describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import { DataStructureType, type UserAnnotation } from '@/visualiser-debugger/Types/annotationType';
import type { HeapStruct } from '@/visualiser-debugger/Types/programState';
import { drawLists } from './drawLists';
import {
  describeState,
  listsProgram,
  madeState,
  NODE_ANNOTATION,
  type Recorded,
  recorded,
  showArrows,
  showNodes,
  stepAt,
} from './__tests__/listsTestKit';

// Which of two equally long chains goes first, and what a next joins
// (docs/structs-compiler.md, section 17, "Rows"): a chain goes first if a
// struct on the heap that isn't a list node points at any of its nodes; then
// if the earliest variable pointing into either chain points into it; then if
// it has the node with the lowest address. On __tests__/heads.c, recorded for
// real, one function at a time so the addresses go up in the order the nodes
// are made, and on states made by hand where C can't make the case.

const source = listsProgram('heads.c');
const run = (call: string) =>
  recorded(`heads.c with ${call}`, `${source}\nint main(void) {\n    ${call};\n    return 0;\n}\n`);

const nodesAt = (program: Recorded, marker: string) => {
  const state = stepAt(program, source, marker);
  return {
    where: `${program.name} at @${marker} (${describeState(state)})`,
    nodes: showNodes(drawLists(state, program.annotation)),
  };
};

describe('ties on __tests__/heads.c', () => {
  const programs = new Map<string, Recorded>();
  beforeAll(async () => {
    const calls = [
      'lowest_in_chain()',
      'head_at_start()',
      'real_head()',
      'prev_only()',
      'in_array()',
      'stack_head()',
    ];
    (await Promise.all(calls.map(run))).forEach((program, i) => programs.set(calls[i], program));
  }, CLANG_TIMEOUT);

  it('looks for the lowest address anywhere in each chain', () => {
    const { where, nodes } = nodesAt(programs.get('lowest_in_chain()')!, 'look');
    expect(
      nodes,
      `${where}: 11 -> 12 -> 13 and 21 -> 22 -> 23 both lead into 5 -> 6, and no variable points into either. Made in the order 5, 6, 12, 21, 23, 11, 13, 22, so the lowest address of all is 12, in the middle of the 11 chain, though 21 is lower than 11 (the first nodes) and 23 lower than 13 (the nodes that point at 5). So 11 -> 12 -> 13 is the straight row and 21 -> 22 -> 23 the row below`
    ).toBe('11@100,25 12@202,25 13@304,25 5@406,25 6@508,25 21@100,170 22@202,170 23@304,170');
  });

  it('counts a heap struct pointing at any node of a chain, such as its first', () => {
    const { where, nodes } = nodesAt(programs.get('head_at_start()')!, 'look');
    expect(
      nodes,
      `${where}: 11 -> 12 and 21 -> 22 both lead into 5 -> 6. 21 and 22 have the lower addresses, but a struct list on the heap points at 11, the first node of its chain, not the one that points at 5, so 11 -> 12 is the straight row`
    ).toBe('11@100,25 12@202,25 5@304,25 6@406,25 21@100,170 22@202,170');
  });

  it('doesn’t count a list node’s next as a struct pointing at a chain', () => {
    const { where, nodes } = nodesAt(programs.get('real_head()')!, 'look');
    expect(
      nodes,
      `${where}: 11 -> 12 and 21 -> 22 both lead into 5 -> 6. 11 and 12 have the lower addresses; 12 and 22 are each pointed at by a list node's next, which doesn't count, but a struct list on the heap points at 21, so 21 -> 22 is the straight row`
    ).toBe('21@100,25 22@202,25 5@304,25 6@406,25 11@100,170 12@202,170');
  });

  it('doesn’t count a list node’s prev as a struct pointing at a chain', () => {
    const { where, nodes } = nodesAt(programs.get('prev_only()')!, 'look');
    expect(
      nodes,
      `${where}: struct dnode { int value; next; prev; } drawn by next. 1 and 2 both point at 5 -> 6; 5's prev points at 1, but 5 is a list node, so that doesn't count. No variable points into either, and 2 has the lower address, so 2 is on the straight row and 1 below`
    ).toBe('2@100,25 5@202,25 6@304,25 1@100,170');
  });

  it('counts a heap struct that holds the pointer in an array', () => {
    const { where, nodes } = nodesAt(programs.get('in_array()')!, 'look');
    expect(
      nodes,
      `${where}: 1 and 2 both point at 5 -> 6, and 2 has the lower address, but a struct table on the heap holds 1 in buckets[2] (struct node *buckets[4]), so 1 is on the straight row`
    ).toBe('1@100,25 5@202,25 6@304,25 2@100,170');
  });

  it('doesn’t count a struct on the stack', () => {
    const { where, nodes } = nodesAt(programs.get('stack_head()')!, 'held');
    expect(
      nodes,
      `${where}: 1 and 2 both point at 5 -> 6, and 1 has the lower address. hold's only variable is s, a struct list on the stack whose head is 2: only a struct on the heap counts, and s isn't a pointer, so 1 is on the straight row`
    ).toBe('1@100,25 5@202,25 6@304,25 2@100,170');
  });
});

describe('states made by hand', () => {
  // The recorder also records a nested struct as a heap entry of its own, so
  // C can't make a struct whose only pointer is inside a nested struct.
  it('counts a heap struct that holds the pointer in a nested struct', () => {
    const holder: HeapStruct = {
      addr: '0x900',
      typeName: 'struct holder',
      value: {
        n: { typeName: 'int', value: 0 },
        in: { typeName: 'struct inner', value: { size: 0, first: '0x400' } },
      },
    };
    const state = madeState(
      [
        { at: '0x100', value: 5, next: '0x200' },
        { at: '0x200', value: 6, next: '0x0' },
        { at: '0x300', value: 2, next: '0x100' },
        { at: '0x400', value: 1, next: '0x100' },
      ],
      [],
      [holder]
    );
    expect(
      showNodes(drawLists(state, NODE_ANNOTATION)),
      'made by hand: 1@0x400 and 2@0x300 both point at 5@0x100 -> 6@0x200, no variables; a struct holder on the heap holds { int n; struct inner { int size; struct node *first; } in; } with in.first = 1, as the recorder writes it. 2 has the lower address, but the holder points at 1, so 1 is on the straight row'
    ).toBe('1@100,25 5@202,25 6@304,25 2@100,170');
  });

  // C can't make it: a struct node whose next is cast to a struct letter is
  // recorded as a struct node.
  it('draws an arrow to a node of another kind, and makes them one list', () => {
    const annotation: UserAnnotation = {
      typeAnnotation: {
        ...NODE_ANNOTATION.typeAnnotation,
        'struct letter': {
          typeName: 'struct letter',
          type: DataStructureType.LinkedList,
          value: { name: 'c', typeName: 'char' },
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
