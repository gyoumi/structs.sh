import { beforeAll, describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import type { ProgramState } from '@/visualiser-debugger/Types/programState';
import { listNodesOf } from './__tests__/listProperties';
import {
  describeState,
  drawSteps,
  type Lists,
  listsProgram,
  type Recorded,
  recorded,
  showNodes,
  stepsAtMarker,
} from './__tests__/listsTestKit';

// A list keeps its row while its second node is inserted or deleted, whatever
// the variables are (docs/structs-compiler.md, section 17, "When chains are
// as long as each other, nobody moves"), on __tests__/helpers.c, recorded for
// real and drawn step by step, each from the drawing of the step before. Each
// test runs one function as the whole program.

const source = listsProgram('helpers.c');
const run = (call: string) =>
  recorded(
    `helpers.c with ${call}`,
    `${source}\nint main(void) {\n    ${call};\n    return 0;\n}\n`
  );

/** The steps from the first at @start to the first at @done, with their indexes. */
const between = (program: Recorded, start: string, done: string) => {
  const from = program.states.indexOf(stepsAtMarker(program, source, start)[0]);
  const to = program.states.indexOf(stepsAtMarker(program, source, done)[0]);
  return program.states.slice(from, to + 1).map((state, i) => ({ state, index: from + i }));
};

/** Each node's key and place, sorted, to compare steps by. */
const placesIn = (lists: Lists) =>
  [...(lists?.nodes ?? [])]
    .map(({ key, x, y }) => `${key}:${x},${y}`)
    .sort()
    .join(' ');

/** The list nodes on the heap and their nexts, sorted, to compare steps by. */
const pointersIn = (program: Recorded, state: ProgramState) =>
  listNodesOf(state, program.annotation)
    .map(({ key, next }) => `${key}->${next}`)
    .sort()
    .join(' ');

/** The nodes the node labelled `head` reaches by next, itself first. */
const reachedFrom = (program: Recorded, state: ProgramState, lists: Lists, head: string) => {
  const byKey = new Map((lists?.nodes ?? []).map((node) => [node.key, node]));
  const nexts = new Map(listNodesOf(state, program.annotation).map((n) => [n.key, n.next]));
  const reached: string[] = [];
  const walk = (key: string | null | undefined): void => {
    if (!key || !byKey.has(key) || reached.includes(key)) return;
    reached.push(key);
    walk(nexts.get(key));
  };
  walk(lists?.nodes.find(({ label }) => label === head)?.key);
  return reached.map((key) => byKey.get(key)!);
};

/**
 * At each step, in words: the nodes the list's head reaches that aren't on the
 * first row; a head that isn't drawn at the last step; and places that changed
 * though no node or next did since the step before.
 */
const faultsIn = (program: Recorded, fn: string, head: string) => {
  const drawn = drawSteps(program);
  const steps = between(program, fn, `${fn}-done`);
  const last = steps[steps.length - 1];
  const missing = drawn[last.index]?.nodes.some(({ label }) => label === head)
    ? []
    : [
        `@${fn}-done (${describeState(last.state)}): ${head} isn't drawn; drawn ${showNodes(drawn[last.index])}`,
      ];
  const moved = steps
    .slice(1)
    .flatMap(({ state, index }) =>
      pointersIn(program, state) !== pointersIn(program, program.states[index - 1]) ||
      placesIn(drawn[index]) === placesIn(drawn[index - 1])
        ? []
        : [
            `step ${index + 1} (${describeState(state)}): no node or next changed, but places did (address:x,y)\n      before ${placesIn(drawn[index - 1])}\n      now    ${placesIn(drawn[index])}`,
          ]
    );
  const off = steps.flatMap(({ state, index }) => {
    const reached = reachedFrom(program, state, drawn[index], head);
    const wrong = reached.filter(({ y }) => y !== 25);
    if (wrong.length === 0) return [];
    return [
      `step ${index + 1} (${describeState(state)}): ${reached.map(({ label }) => label).join(' -> ')}, but ${wrong.map(({ label, y }) => `${label} is at y = ${y}`).join(', ')}; drawn ${showNodes(drawn[index])}`,
    ];
  });
  return [...missing, ...moved, ...off];
};

describe('the list stays on its row at every step', () => {
  const programs = new Map<string, Recorded>();
  const cases: [call: string, head: string, what: string][] = [
    [
      'declared_first()',
      '1',
      'inserting 9 second, then deleting the second node twice, with n and gone declared before head',
    ],
    ['in_while()', '1', 'deleting 9 and 2 in a while, with gone declared inside it'],
    ['in_if_and_for()', '1', 'inserting 9 second in an if, then 7 and 8 in a for body'],
    [
      'build_else()',
      '1',
      'a build loop whose else inserts 6, 5 and 4 second, each in its own block',
    ],
    [
      'helper_before_next()',
      '1',
      'node(3, before->next) with before = find(list, 1), on 1 -> 2 -> 4',
    ],
    [
      'two_deep()',
      '1',
      'insert_second and delete_second through struct node **head, with link_after and unlink_after below them',
    ],
    ['stack_list()', '1', 'the same three deep, from a struct list on main’s stack'],
    [
      'ordered_on_one_line()',
      '0',
      'for (...) insert_ordered(&head, values[i]); on one line, putting 2 and then 1 second in 0 -> 5',
    ],
    ['global()', '1', 'insert_second and delete_second on a global head'],
    ['recursive()', '1', 'a recursive insert_at(head, 1, 9), then delete_second'],
    [
      'reused()',
      '1',
      'deleting 2, then making 9 in its freed place, so 9 has a lower address than 1, and inserting it second',
    ],
  ];
  beforeAll(async () => {
    const made = await Promise.all(cases.map(([call]) => run(call)));
    made.forEach((program, i) => programs.set(cases[i][0], program));
  }, CLANG_TIMEOUT);

  it.each(cases)('%s', (call, head, what) => {
    const program = programs.get(call)!;
    const fn = call.replace('()', '');
    expect(
      faultsIn(program, fn, head),
      `${program.name}, ${what}: from @${fn} to @${fn}-done, every node ${head} reaches by next should stay on the first row (y = 25). At a tie the chain on the shared node's row at the step before goes first, or the further left if both were, so the new or removed node goes in a row below. ${head} should be drawn at @${fn}-done, and no place should change at a step where no node or next did. Faults`
    ).toEqual([]);
  });
});

describe('two lists sharing a tail: a 1 -> 2 -> 5 -> 6 and b 3 -> 4 -> 5 -> 6, made by build(&a, &b)', () => {
  let program: Recorded;
  beforeAll(async () => {
    program = await run('shared_tail()');
  }, CLANG_TIMEOUT);

  it('moves no node on the return from build, or on calling length(b) and returning', () => {
    const drawn = drawSteps(program);
    const steps = between(program, 'linked', 'shared_tail-done');
    const places = (index: number) => placesIn(drawn[index]);
    const moves = steps
      .slice(1)
      .flatMap(({ state, index }) =>
        places(index) === places(index - 1)
          ? []
          : [
              `step ${index + 1} (${describeState(state)}):\n      before ${places(index - 1)}\n      now    ${places(index)}`,
            ]
      );
    const counts = steps.map(({ index }) => drawn[index]?.nodes.length ?? 0);
    expect(
      counts.filter((count) => count !== 6),
      `${program.name}, from @linked to @shared_tail-done: the number of nodes drawn at each step that doesn't draw all six of 1, 2, 3, 4, 5 and 6`
    ).toEqual([]);
    expect(
      steps.map(({ state }) => state.location.function),
      `${program.name}: the steps from @linked in build to @shared_tail-done should return to shared_tail, which calls build and length, and go into length`
    ).toEqual(expect.arrayContaining(['shared_tail', 'length']));
    expect(
      moves,
      `${program.name}, from @linked (the last line of build) to @shared_tail-done: no next changes, so no node should move (address:x,y). Steps where one did`
    ).toEqual([]);
  });
});
