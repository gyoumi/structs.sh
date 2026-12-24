import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { compileAndInstrument } from '../debugger/wasm/instrumenter';
import { recordRun, type Recording, type Step } from '../debugger/wasm/recording';
import { CLANG_TIMEOUT, program, record } from '../debugger/wasm/__tests__/recordingTestKit';
import type { VisualTree } from '../debugger/wasm/visualSection';
import { drawForest } from './drawForest';
import {
  checkDrawing,
  fixtureSource,
  forestProblems,
  markerLine,
  NODE,
  pairStops,
  showHeap,
  stepName,
  stepOn,
  type Drawing,
  type Heap,
} from './__tests__/forestTestKit';

// drawForest on the heap of every step of real C programs, recorded here.
// e2e/programs/bst.c is compared with the GDB recording of it, and
// ./fixtures/forest_shapes.c has a scenario for each shape a running program
// gives its nodes. Each drawing at a chosen line was worked out by hand from
// docs/structs-compiler.md, section 10, and the heap the recording has there.

const at = (nodes: string, edges = ''): Drawing => ({ nodes, edges });

const everyStepProblems = (recording: Recording, trees: VisualTree[]) =>
  recording.steps.flatMap((step, i) =>
    forestProblems(step.heap, trees, drawForest(step.heap, trees)).map(
      (problem) => `step ${i + 1} ${stepName(step)}: ${problem}`
    )
  );

type GdbStop = { line: number; nodes: string[]; gdbFault?: string };

describe('drawForest on e2e/programs/bst.c (inserts 5, 3 and 8)', () => {
  const source = program('bst.c');
  const lines = source.split('\n');
  const gdb: GdbStop[] = JSON.parse(
    readFileSync(new URL('../../../../e2e/fixtures/gdb-steps/bst.json', import.meta.url), 'utf8')
  ).stops;
  let recording: Recording;
  beforeAll(async () => {
    recording = await record('bst.c', source);
  }, CLANG_TIMEOUT);

  it('draws every node once, with each of its links, at every step', () => {
    expect(everyStepProblems(recording, [NODE]), 'bst.c, every step').toEqual([]);
  });

  // The stops are paired as e2e/support/gdb-recording.ts pairs them: by line,
  // in order, as many as possible. GDB's `??` is a node whose value isn't set,
  // which drawForest gives as null (section 12). Stops with a gdbFault are
  // GDB's mistakes, so they're skipped.
  it('draws the values GDB drew at every stop the two debuggers share', () => {
    const wasmLines = recording.steps.map((step) => step.line);
    const pairs = pairStops(
      wasmLines,
      gdb.map((stop) => stop.line)
    );
    const pairedGdb = new Set(pairs.map(([, g]) => g));
    const unpaired = gdb
      .map((stop, g) => ({ ...stop, g }))
      .filter(({ line, g }) => !pairedGdb.has(g) && lines[line - 1] !== '}');
    expect(
      unpaired.map(({ line, g }) => `GDB stop ${g + 1} on line ${line}`),
      `bst.c: every GDB stop not on a function's closing brace has a wasm step on its line.\n  wasm lines: ${wasmLines.join(' ')}`
    ).toEqual([]);

    const sortNodes = (nodes: string[]) =>
      [...nodes].sort((a, b) => Number(a === '??') - Number(b === '??') || Number(a) - Number(b));
    const compared = pairs.filter(([, g]) => !gdb[g].gdbFault);
    const differences = compared.flatMap(([w, g]) => {
      const step = recording.steps[w];
      const drawn = sortNodes(
        drawForest(step.heap, [NODE]).nodes.map(({ value }) =>
          value === null ? '??' : String(value)
        )
      );
      return drawn.join(' ') === gdb[g].nodes.join(' ')
        ? []
        : [
            `step ${w + 1} ${stepName(step)} drew [${drawn.join(', ')}], GDB stop ${g + 1} drew [${gdb[g].nodes.join(', ')}]`,
          ];
    });
    expect(compared.length, 'bst.c: GDB stops compared').toBeGreaterThanOrEqual(30);
    expect(differences, 'bst.c: node values at each paired stop').toEqual([]);
  });

  it.each([
    [12, 1, 'node 5 just malloc’d, its value never written: null', at('null@0,0')],
    [13, 1, 'node 5 set', at('5@0,0')],
    [
      12,
      2,
      'node 3 just malloc’d and not linked: two single nodes, by address',
      at('5@0,0 null@2,0'),
    ],
    [22, 1, '5’s left is now 3', at('3@0,1 5@1,0', '5↙3')],
    [11, 3, 'before node 8 is malloc’d', at('3@0,1 5@1,0', '5↙3')],
    [
      12,
      3,
      'node 8 malloc’d: to the right, and the tree doesn’t move',
      at('3@0,1 5@1,0 null@3,0', '5↙3'),
    ],
    [13, 3, 'node 8 set but not linked yet', at('3@0,1 5@1,0 8@3,0', '5↙3')],
    [30, 1, 'all three inserted', at('3@0,1 5@1,0 8@2,1', '5↙3 5↘8')],
  ] as const)('line %i (time %i): %s', (line, nth, behaviour, expected) => {
    const step = stepOn(recording, line, nth);
    const check = checkDrawing(
      `bst.c ${stepName(step)} \`${lines[line - 1].trim()}\` (time ${nth} on that line)`,
      behaviour,
      step.heap,
      expected
    );
    expect(check.actual, check.message).toEqual(check.expected);
  });
});

const TWIG: VisualTree = { struct: 'struct twig', value: 'name', left: 'l', right: 'r' };
const BIG: VisualTree = { struct: 'struct big', value: 'weight', left: 'left', right: 'right' };

const SCENARIOS = {
  rotation: 1,
  delete_two_children: 2,
  reuse: 3,
  freed_links: 4,
  same_child: 5,
  self_link: 6,
  cycles: 7,
  two_cycles: 8,
  two_trees: 9,
  mixed: 10,
} as const;
type Scenario = keyof typeof SCENARIOS;

const SHAPES_TREES = [NODE, TWIG, BIG];

describe('drawForest on fixtures/forest_shapes.c', () => {
  const source = fixtureSource('forest_shapes.c');
  const lines = source.split('\n');
  const recordings = new Map<Scenario, Recording>();
  beforeAll(async () => {
    const compiled = await compileAndInstrument('forest_shapes.c', source);
    if (!compiled.ok) throw new Error(compiled.errors);
    await Promise.all(
      Object.entries(SCENARIOS).map(async ([name, choice]) => {
        const recording = await recordRun(compiled.wasm, {
          input: { text: `${choice}\n`, eof: true },
        });
        if (!('exitCode' in recording.end) || recording.end.exitCode !== 0) {
          throw new Error(`forest_shapes.c ${name} ended with ${JSON.stringify(recording.end)}`);
        }
        recordings.set(name as Scenario, recording);
      })
    );
  }, CLANG_TIMEOUT);

  const stepAt = (scenario: Scenario, marker: string): Step =>
    stepOn(recordings.get(scenario)!, markerLine(source, marker));

  const inputAt = (scenario: Scenario, marker: string) => {
    const line = markerLine(source, marker);
    return `forest_shapes.c ${scenario}() line ${line} \`${lines[line - 1].trim()}\``;
  };

  /** The key of the one `struct` entry holding `value`, for checking what a test relies on. */
  const keyOf = (heap: Heap, value: number, struct = 'struct node') => {
    const keys = Object.keys(heap).filter(
      (key) => heap[key].typeName === struct && heap[key].value.value?.value === value
    );
    if (keys.length !== 1) {
      throw new Error(`expected one ${struct} holding ${value}, found:\n${showHeap(heap)}`);
    }
    return keys[0];
  };

  /** Checks what a scenario relies on about addresses, so a failure isn't blamed on drawForest. */
  const expectAscending = (heap: Heap, values: number[], why: string) => {
    const addresses = values.map((value) => Number(keyOf(heap, value)));
    expect(
      addresses.every((a, i) => i === 0 || addresses[i - 1] < a),
      `precondition, not drawForest: nodes ${values.join(', ')} have rising addresses, ${why}\n${showHeap(heap)}`
    ).toBe(true);
  };

  it.each(Object.keys(SCENARIOS) as Scenario[])(
    '%s: draws every node once, with each of its links, at every step',
    (scenario) => {
      expect(
        everyStepProblems(recordings.get(scenario)!, SHAPES_TREES),
        `forest_shapes.c ${scenario}(), every step`
      ).toEqual([]);
    }
  );

  const CASES: [Scenario, string, string, Drawing][] = [
    [
      'rotation',
      'two-parents',
      '50(30(20, 40), 70) half rotated: 40 has parents 50 and 30, and 50 is placed first, at the lower address, so 40 goes under it and 30 keeps only 20',
      at('40@0,1 50@1,0 70@2,1 20@4,1 30@5,0', '50↙40 50↘70 30↙20 30↘40'),
    ],
    [
      'rotation',
      'rotated',
      'rotated right: 30 is the root',
      at('20@0,1 30@1,0 40@2,2 50@3,1 70@4,2', '30↙20 30↘50 50↙40 50↘70'),
    ],
    [
      'delete_two_children',
      'freed-leaf',
      'deleting 50 copied 60 into the root, and 60’s old node is freed: 70’s left still points to it, and that’s no edge',
      at('30@0,1 60@1,0 70@2,1 80@3,2', '60↙30 60↘70 70↘80'),
    ],
    [
      'delete_two_children',
      'deleted',
      'after deleting 50, which had two children',
      at('30@0,1 60@1,0 70@2,1 80@3,2', '60↙30 60↘70 70↘80'),
    ],
    [
      'reuse',
      'before-malloc',
      '30 freed, 50’s left is now 40',
      at('40@0,1 50@1,0 70@2,1', '50↙40 50↘70'),
    ],
    [
      'reuse',
      'reused',
      'a new node in 30’s old memory still links right to 40: it doesn’t pull 40 out of the tree, and sits to the right as a single node',
      at('40@0,1 50@1,0 70@2,1 60@4,0', '50↙40 50↘70 60↘40'),
    ],
    [
      'reuse',
      'cleared',
      'the new node’s old link is cleared',
      at('40@0,1 50@1,0 70@2,1 60@4,0', '50↙40 50↘70'),
    ],
    ['freed_links', 'one-freed', '1’s left child freed', at('1@0,0 3@1,1', '1↘3')],
    ['freed_links', 'both-freed', 'both of 1’s children freed', at('1@0,0')],
    [
      'same_child',
      'same-child',
      '10’s left and right are both 20: two edges, 20 placed on the left',
      at('20@0,1 10@1,0', '10↙20 10↘20'),
    ],
    ['self_link', 'self', '10’s left is itself', at('10@0,0', '10↙10')],
    [
      'self_link',
      'self-and-child',
      '10’s left is itself, its right 20',
      at('10@0,0 20@1,1', '10↙10 10↘20'),
    ],
    [
      'cycles',
      'cycle',
      '1 left → 2, 2 right → 1: nothing outside leads into the cycle, so its lowest address, 1, is its root',
      at('2@0,1 1@1,0', '2↘1 1↙2'),
    ],
    [
      'cycles',
      'tail-below',
      'and 2 left → 3, a tail below the cycle',
      at('3@0,2 2@1,1 1@2,0', '2↙3 2↘1 1↙2'),
    ],
    [
      'cycles',
      'tail-above',
      'and 9 right → 1, a root above the cycle',
      at('9@0,0 3@1,3 2@2,2 1@3,1', '9↘1 2↙3 2↘1 1↙2'),
    ],
    [
      'two_cycles',
      'two-cycles',
      'cycles 3 ⇄ 4 and 1 ⇄ 2: two trees, 3’s at the lower address first',
      at('4@0,1 3@1,0 2@3,1 1@4,0', '4↘3 3↙4 2↘1 1↙2'),
    ],
    [
      'two_cycles',
      'cycle-above-cycle',
      'and 1 right → 3: that leads into the cycle 3 ⇄ 4, so it has no root of its own, and 1, the lower address of 1 ⇄ 2, is the only root, though 3 has the lowest address',
      at('2@0,1 1@1,0 4@2,2 3@3,1', '2↘1 1↙2 1↘3 4↘3 3↙4'),
    ],
    [
      'two_trees',
      'two-trees',
      'trees 20(10, 30) and 60(50, 70), then 99 alone, though 99 has the lowest address',
      at('10@0,1 20@1,0 30@2,1 50@4,1 60@5,0 70@6,1 99@8,0', '20↙10 20↘30 60↙50 60↘70'),
    ],
    [
      'mixed',
      'mixed',
      'struct node 5 → 6, struct twig "ab" → "cd", a struct big whose long double reads as null, a list and a node on the stack: the list and the stack node aren’t drawn',
      at('5@0,0 6@1,1 "cd"@3,1 "ab"@4,0 null@6,0', '5↘6 "ab"↙"cd"'),
    ],
  ];

  it.each(CASES)('%s() at @%s: %s', (scenario, marker, behaviour, expected) => {
    const check = checkDrawing(
      inputAt(scenario, marker),
      behaviour,
      stepAt(scenario, marker).heap,
      expected,
      SHAPES_TREES
    );
    expect(check.actual, check.message).toEqual(check.expected);
  });

  it('what the scenarios rely on holds in the recording', () => {
    expectAscending(stepAt('rotation', 'two-parents').heap, [50, 30], 'for the tie between them');
    expectAscending(stepAt('cycles', 'cycle').heap, [1, 2], 'for the cycle’s root');
    expectAscending(stepAt('two_cycles', 'two-cycles').heap, [3, 4, 1, 2], 'malloc’d in order');
    expectAscending(stepAt('two_trees', 'two-trees').heap, [99, 20, 10, 60], 'malloc’d in order');

    const old = keyOf(stepAt('reuse', 'before-free').heap, 30);
    const reused = stepAt('reuse', 'reused').heap;
    const fresh = keyOf(reused, 60);
    expect(
      [fresh, reused[fresh].value.right.value],
      `precondition: reuse()'s malloc returns 30's freed memory, ${old}, whose right link still points to 40\n${showHeap(reused)}`
    ).toEqual([old, keyOf(reused, 40)]);

    const deleting = stepAt('delete_two_children', 'freed-leaf').heap;
    const seventy = keyOf(deleting, 70);
    const left = deleting[seventy].value.left.value as string;
    expect(
      left !== '0x0' && !(left in deleting),
      `precondition: at @freed-leaf 70's left still holds the freed node's address\n${showHeap(deleting)}`
    ).toBe(true);

    const mixed = stepAt('mixed', 'mixed').heap;
    expect(
      Object.values(mixed).filter((entry) => entry.typeName === 'struct list').length,
      `precondition: mixed() has two list nodes on the heap\n${showHeap(mixed)}`
    ).toBe(2);
    const twig = Object.keys(mixed).find((key) => mixed[key].typeName === 'struct twig')!;
    expect(
      Number(keyOf(mixed, 5)) < Number(twig),
      `precondition: node 5 is below the twigs\n${showHeap(mixed)}`
    ).toBe(true);
  });
});
