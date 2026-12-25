import { beforeAll, describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import { drawLists } from './drawLists';
import {
  describeMade,
  describeState,
  drawnAt,
  drawSteps,
  listsProgram,
  madeState,
  NODE_ANNOTATION,
  type Recorded,
  recorded,
  showNodes,
  stepsAtMarker,
} from './__tests__/listsTestKit';

// Rows below, lists and circles stay where they were at the step before
// (docs/structs-compiler.md, section 17, "Rows"), on __tests__/order.c,
// recorded for real and drawn step by step, each from the drawing of the step
// before. Each test runs one function as the whole program.
// - Chains as long as each other: the one on the shared node's row goes
//   first, the rest in the order they were down the page.
// - Lists go down the page in the order they were in: a list was on the row
//   most of its nodes were on (the higher if two rows had as many), and lists
//   from the same row go from the left. New ones go last, by lowest address.
// - A circle's row starts with whichever of its nodes was first at the step
//   before, by row and then from the left.

const source = listsProgram('order.c');
const run = (call: string) =>
  recorded(`order.c with ${call}`, `${source}\nint main(void) {\n    ${call};\n    return 0;\n}\n`);

const programs = new Map<string, Recorded>();
const calls = [
  'three_tied()',
  'two_left_out()',
  'dequeue()',
  'cut_last()',
  'reverse()',
  'circle_insert()',
  'circle_delete_first()',
  'one_moves()',
  'as_many()',
  'merge()',
  'grown()',
];
beforeAll(async () => {
  const made = await Promise.all(calls.map(run));
  made.forEach((program, i) => programs.set(calls[i], program));
}, CLANG_TIMEOUT);

const nodesAt = (call: string, marker: string) => {
  const program = programs.get(call)!;
  const { state, lists } = drawnAt(program, source, marker);
  return {
    where: `${program.name} at @${marker}, drawn from every step before it (${describeState(state)})`,
    nodes: showNodes(lists),
  };
};

/** At each step from @from to @to, the nodes labelled in `want` that aren't where `want` says. */
const notWhere = (call: string, from: string, to: string, want: Record<string, string>) => {
  const program = programs.get(call)!;
  const drawn = drawSteps(program);
  const start = program.states.indexOf(stepsAtMarker(program, source, from)[0]);
  const end = program.states.indexOf(stepsAtMarker(program, source, to)[0]);
  const steps = program.states.slice(start, end + 1);
  expect(steps.length, `${program.name}: steps from @${from} to @${to}`).toBeGreaterThan(3);
  return steps.flatMap((state, i) => {
    const lists = drawn[start + i];
    const wrong = Object.entries(want).filter(([label, place]) => {
      const node = lists?.nodes.find((each) => each.label === label);
      return !node || !`${node.x},${node.y}`.match(new RegExp(`^${place}$`));
    });
    return wrong.length === 0
      ? []
      : [
          `step ${start + i + 1} (${describeState(state)}): ${wrong.map(([label]) => label).join(', ')} not where expected; drawn ${showNodes(lists)}`,
        ];
  });
};

describe('chains as long as each other', () => {
  it('keep their order down the page: 1, 7 and 8 all point at 2', () => {
    const three = nodesAt('three_tied()', 'three');
    expect(
      three.nodes,
      `${three.where}: 7 and then 8 were inserted second and taken out again, not freed. At the step before, 1 and 8 were on 2's row (1 -> 8 -> 2 -> 3) and 7 in a row below; 1 is furthest left, so 1 -> 2 -> 3 stays straight, then 8 (higher up the page) and 7 in rows below, though 7 has the lower address`
    ).toBe('1@100,25 2@202,25 3@304,25 8@100,170 7@100,315');
    const still = nodesAt('three_tied()', 'still');
    expect(still.nodes, `${still.where}: no pointer changed since @three, so nothing moves`).toBe(
      three.nodes
    );
  });

  it('give way to a longer chain: 8 -> 9 left out of 1 -> 8 -> 9 -> 2 -> 3 and not freed', () => {
    const nine = nodesAt('two_left_out()', 'nine');
    expect(
      nine.nodes,
      `${nine.where}: 1 and 8 both point at 9; both were on 9's row and 1 further left, so 8 goes below`
    ).toBe('1@100,25 9@202,25 2@304,25 3@406,25 8@100,170');
    const both = nodesAt('two_left_out()', 'both');
    expect(
      both.nodes,
      `${both.where}: 1 and 9 both point at 2, but 8 -> 9 is two long and 1 one, so 8 -> 9 -> 2 -> 3 takes the row (only a longer chain can) and 1 goes below, one column left of 2`
    ).toBe('8@100,25 9@202,25 2@304,25 3@406,25 1@202,170');
  });
});

describe('the order of lists', () => {
  it('keeps a list on top when a node is made in a freed place with a lower address', () => {
    const made = nodesAt('dequeue()', 'made');
    expect(
      made.nodes,
      `${made.where}: 1 was taken off the front and freed, and 9 made in its place, the lowest address. 2 -> 3 was drawn and 9 is new, so 2 -> 3 stays on top and 9 goes below`
    ).toBe('2@100,25 3@202,25 9@100,207');
    const appended = nodesAt('dequeue()', 'appended');
    expect(appended.nodes, `${appended.where}: 3 -> 9 puts 9 at the end of the row`).toBe(
      '2@100,25 3@202,25 9@304,25'
    );
  });

  it('keeps a list on top when its last node, with the lowest address, is cut off', () => {
    const { nodes, where } = nodesAt('cut_last()', 'cut');
    expect(
      nodes,
      `${where}: 1 -> 2 -> 3 made back to front, so 3 has the lowest address; 2 -> NULL cuts 3 off. 1 -> 2 has the first node drawn at the step before (1, at the left of the top row), so it stays on top`
    ).toBe('1@100,25 2@202,25 3@100,207');
  });

  it('keeps 1 on top while 1 -> 2 -> 3 -> 4 is reversed', () => {
    expect(
      notWhere('reverse()', 'reverse', 'reversed', { '1': '\\d+,25' }),
      'order.c with reverse(), from @reverse to @reversed: the list 1 is in stays the top one (y = 25) at every step, as 1 was first at the step before'
    ).toEqual([]);
  });

  it('moves only the node that moves to another list', () => {
    const three = nodesAt('one_moves()', 'three-lists');
    expect(three.nodes, `${three.where}: three lists, in the order they were made`).toBe(
      '1@100,25 2@202,25 3@304,25 21@100,207 22@202,207 11@100,389 12@202,389'
    );
    const moved = nodesAt('one_moves()', 'one-moved');
    expect(
      moved.nodes,
      `${moved.where}: 1 -> 11 moves 1 to the front of 11 -> 12. 2 -> 3 was on the top row, 21 -> 22 on the second, and 1 -> 11 -> 12 mostly on the third (11 and 12; only 1 on the top), so the lists keep their order and only 1 changes rows`
    ).toBe('2@100,25 3@202,25 21@100,207 22@202,207 1@100,389 11@202,389 12@304,389');
  });

  it('counts the higher row when a list had as many nodes on two', () => {
    const { nodes, where } = nodesAt('as_many()', 'joined-up');
    expect(
      nodes,
      `${where}: 2 -> 11 joins 1 -> 2 (the top row) and 11 -> 12 (the third). The new list had two nodes on each, so it was on the higher, the top row, and goes above 21 -> 22`
    ).toBe('1@100,25 2@202,25 11@304,25 12@406,25 21@100,207 22@202,207');
  });

  it.each([
    [
      'merge-0',
      'the two lists as made',
      '1@100,25 3@202,25 5@304,25 2@100,207 4@202,207 6@304,207',
    ],
    [
      'merge-1',
      '1 -> 2: 3 -> 5 was on the top row; 1 -> 2 -> 4 -> 6 had three nodes on the second and one on the top, so it was on the second',
      '3@100,25 5@202,25 1@100,207 2@202,207 4@304,207 6@406,207',
    ],
    [
      'merge-2',
      '2 -> 3: 1 -> 2 -> 3 -> 5 had two nodes on each row, so it was on the higher, above 4 -> 6',
      '1@100,25 2@202,25 3@304,25 5@406,25 4@100,207 6@202,207',
    ],
    [
      'merge-3',
      '3 -> 4: 1 -> 2 -> 3 -> 4 -> 6 had three nodes on the top row; 5 was on the top row too, further right, so it goes after',
      '1@100,25 2@202,25 3@304,25 4@406,25 6@508,25 5@100,207',
    ],
    [
      'merge-4',
      '4 -> 5: 1 -> 2 -> 3 -> 4 -> 5 and 6 were both on the top row, 6 further right',
      '1@100,25 2@202,25 3@304,25 4@406,25 5@508,25 6@100,207',
    ],
    ['merge-5', '5 -> 6: one list', '1@100,25 2@202,25 3@304,25 4@406,25 5@508,25 6@610,25'],
  ])('merges 1 -> 3 -> 5 and 2 -> 4 -> 6, at @%s', (marker, what, expected) => {
    const { nodes, where } = nodesAt('merge()', marker);
    expect(nodes, `${where}: ${what}`).toBe(expected);
  });

  it('puts new lists last, by the lowest address in each', () => {
    const before = [{ at: '0x50', value: 5, next: '0x0' }];
    const now = [
      ...before,
      { at: '0x30', value: 3, next: '0x0' },
      { at: '0x10', value: 1, next: '0x0' },
    ];
    const previous = drawLists(madeState(before), NODE_ANNOTATION);
    expect(
      showNodes(drawLists(madeState(now), NODE_ANNOTATION, previous)),
      `made by hand: step before [${describeMade(before)}], this step [${describeMade(now)}]: 5 was drawn, so it stays on top, though its address is highest; 1 and 3 are new, so they go after it, 1 first, with the lower address`
    ).toBe('5@100,25 1@100,207 3@100,389');
  });
});

describe('circles', () => {
  it('never turn while a node is inserted second and deleted again', () => {
    expect(
      notWhere('circle_insert()', 'closed', 'circle-done', {
        '1': '100,25',
        '2': '\\d+,25',
        '3': '\\d+,25',
      }),
      'order.c with circle_insert(), from @closed to @circle-done: 1 -> 2 -> 3 -> 1 made back to front, then 9 inserted second and deleted. 1 was first at every step before, so the circle starts with 1 at (100, 25) at every step, with 2 and 3 on its row'
    ).toEqual([]);
  });

  it('start with the node that was first after the one before them is cut out', () => {
    const skipped = nodesAt('circle_delete_first()', 'skipped');
    expect(
      skipped.nodes,
      `${skipped.where}: 3 -> 2 makes the circle 2 -> 3 -> 2, with 1 still pointing at 2. 2 was further left than 3 at the step before, so the circle starts with 2, and 1, leading into it, comes first`
    ).toBe('1@100,25 2@202,25 3@304,25');
    const gone = nodesAt('circle_delete_first()', 'first-gone');
    expect(gone.nodes, `${gone.where}: 1 is freed, and the circle 2 -> 3 -> 2 starts the row`).toBe(
      '2@100,25 3@202,25'
    );
  });

  it('keep their first node when they grow from one', () => {
    const program = programs.get('grown()')!;
    const { state, lists } = drawnAt(program, source, 'grown');
    expect(
      showNodes(lists),
      `${program.name} at @grown, drawn from every step before it (${describeState(state)}): 1 -> 1, then 1 -> 2 -> NULL with 2 made after 1 in a freed place with a lower address, then 2 -> 1. 1 was first at the step before, so the circle 1 -> 2 -> 1 starts with 1`
    ).toBe('1@100,25 2@202,25');
    expect(
      showNodes(drawLists(state, program.annotation)),
      `${program.name} at @grown, drawn on its own (${describeState(state)}): with no step before, section 13 decides: 1 -> 2 goes down in address and 2 -> 1 up, as many each way, so the lowest address, 2, is first`
    ).toBe('2@100,25 1@202,25');
  });
});
