// @vitest-environment jsdom
import '@/test/setup';
import { describe, expect, it } from 'vitest';
import type { DrawnTrees } from './drawTrees';
import {
  byTheRules,
  circleCount,
  describeStep,
  difference,
  MAIN,
  newForest,
  onStage,
  REDRAWN,
  step,
  setUpForestStages,
  visibleOn,
} from './__tests__/forestPage';

// GraphicalForest (docs/structs-compiler.md, section 11, "Motion between
// steps"): after any run of shows, going forward, back or jumping, the page
// once finish() has run is what drawing that step from nothing gives
// (redraw()), and what the section's rules say is drawn. Steps are written by
// hand (see step() in ./__tests__/forestPage.ts); x = 100 + 64 × column and
// y = 75 × depth. Keys are letters; labels are numbers.

setUpForestStages();

/** The steps, each changing something from the one before. */
const STEPS: [string, DrawnTrees][] = [
  ['a root named root', step([['A', '5', 0, 0]], '', { A: ['root'] })],
  [
    'B new as A’s left child, A moved, n names B',
    step(
      [
        ['B', '3', 0, 1],
        ['A', '5', 1, 0],
      ],
      'A↙B',
      { A: ['root'], B: ['n'] }
    ),
  ],
  [
    'C new as A’s right child, n moves from B to C',
    step(
      [
        ['B', '3', 0, 1],
        ['A', '5', 1, 0],
        ['C', '8', 2, 1],
      ],
      'A↙B A↘C',
      { A: ['root'], C: ['n'] }
    ),
  ],
  [
    'A’s label changes, and its edges point the other way round: C left, B right',
    step(
      [
        ['C', '8', 0, 1],
        ['A', '6', 1, 0],
        ['B', '3', 2, 1],
      ],
      'A↙C A↘B',
      { A: ['root'], C: ['n'] }
    ),
  ],
  [
    'B freed, with its edge',
    step(
      [
        ['C', '8', 0, 1],
        ['A', '6', 1, 0],
      ],
      'A↙C',
      { A: ['root', 'n'] }
    ),
  ],
  [
    'B back as a tree of its own, with a new label',
    step(
      [
        ['C', '8', 0, 1],
        ['A', '6', 1, 0],
        ['B', '9', 3, 0],
      ],
      'A↙C',
      { A: ['root'] }
    ),
  ],
  [
    'C shared: A’s left and B’s right',
    step(
      [
        ['C', '8', 0, 1],
        ['A', '6', 1, 0],
        ['B', '9', 3, 0],
      ],
      'A↙C B↘C',
      { B: ['other'] }
    ),
  ],
  [
    'a cycle: A’s left is C, C’s right is A; B freed',
    step(
      [
        ['C', '8', 0, 1],
        ['A', '6', 1, 0],
      ],
      'A↙C C↘A',
      { A: ['root'] }
    ),
  ],
  [
    'a self link: A’s left is A',
    step(
      [
        ['A', '6', 0, 0],
        ['C', '8', 1, 1],
      ],
      'A↙A A↘C',
      { A: ['self'] }
    ),
  ],
  [
    'stacked and long names: a root’s centred, a left child’s moved left, a right child’s moved right, a lone root’s centred',
    step(
      [
        ['C', '8', 0, 1],
        ['A', '6', 1, 0],
        ['D', '7', 2, 1],
        ['E', '1', 4, 0],
      ],
      'A↙C A↘D',
      {
        A: ['root', 'current_node'],
        C: ['parent_of_new', 'p', 'x'],
        D: ['right_side_pointer'],
        E: ['lonely_long_name'],
      }
    ),
  ],
  ['nothing on the heap', step([])],
];

/** Shows `trees` on MAIN and finishes; shows it on REDRAWN and redraws. Returns both pages. */
const settle = (
  main: ReturnType<typeof newForest>,
  redrawn: ReturnType<typeof newForest>,
  trees: DrawnTrees | undefined
) => {
  onStage(MAIN, () => {
    main.show(trees);
    main.finish();
  });
  onStage(REDRAWN, () => {
    redrawn.show(trees);
    redrawn.redraw();
  });
  return { played: visibleOn(MAIN), redrawn: visibleOn(REDRAWN), circles: circleCount(MAIN) };
};

/** Visits STEPS in `order`, checking each against redraw and the rules. Returns what was wrong. */
const visit = (order: number[]) => {
  const main = newForest(MAIN);
  const redrawn = newForest(REDRAWN);
  return order.flatMap((index, i) => {
    const [what, trees] = STEPS[index];
    const { played, redrawn: fromNothing, circles } = settle(main, redrawn, trees);
    const rules = byTheRules(trees);
    const problems: string[] = [];
    if (JSON.stringify(played) !== JSON.stringify(fromNothing)) {
      problems.push(
        `played then finished differs from redrawn: ${JSON.stringify(difference(played, fromNothing), null, 1)}`
      );
    }
    if (JSON.stringify(played) !== JSON.stringify(rules)) {
      problems.push(
        `played then finished differs from the rules: ${JSON.stringify(difference(played, rules), null, 1)}`
      );
    }
    if (JSON.stringify(fromNothing) !== JSON.stringify(rules)) {
      problems.push(
        `redrawn differs from the rules: ${JSON.stringify(difference(fromNothing, rules), null, 1)}`
      );
    }
    if (circles !== trees.nodes.length) {
      problems.push(
        `${circles} circles are in the canvas after finish(), for ${trees.nodes.length} nodes: a node that’s gone must leave the page`
      );
    }
    return problems.length === 0
      ? []
      : [
          `visit ${i + 1}, step ${index} (${what}): ${describeStep(trees)}\n  after [${order.slice(0, i).join(', ')}]\n  ${problems.join('\n  ')}`,
        ];
  });
};

/** A seeded run of jumps between steps, repeats and neighbours included. */
const jumps = (seed: number, count: number) => {
  let state = seed;
  return Array.from({ length: count }, () => {
    state = (state * 1103515245 + 12345) % 2 ** 31;
    return state % STEPS.length;
  });
};

const forward = STEPS.map((_, i) => i);

describe('GraphicalForest: after finish(), the page is the step drawn from nothing', () => {
  it('stepping forward through every step', () => {
    expect(
      visit(forward),
      `GraphicalForest.show(step) then finish() for each of the ${STEPS.length} steps in turn, compared with show(step) then redraw() on a second canvas and with the rules (circles r25 at each node, its label at its centre, names centred above with the last 34 up and 20 between, moved off a parent’s edge, edges from 26 past one centre to 33.5 short of the other with an arrowhead). Each line of the page is "circle cx,cy …", "text "…" x,y …" or "line x1,y1 → x2,y2 …"`
    ).toEqual([]);
  });

  it('stepping back from the last step to the first', () => {
    expect(
      visit([...forward].reverse()),
      `GraphicalForest.show(step) then finish() for each step from the last to the first, compared with redraw() and the rules`
    ).toEqual([]);
  });

  it.each([
    [20261224, 30],
    [7, 30],
  ])('jumping between steps in a seeded order (seed %i, %i jumps)', (seed, count) => {
    const order = jumps(seed, count);
    expect(
      visit(order),
      `GraphicalForest.show(step) then finish() for the steps in the order [${order.join(', ')}], compared with redraw() and the rules`
    ).toEqual([]);
  });

  it('every step after every other: each pair, both ways', () => {
    const order = forward.flatMap((a) => forward.flatMap((b) => (a < b ? [a, b, a] : [])));
    expect(
      visit(order),
      `GraphicalForest.show(step) then finish() going from each step to each later one and back`
    ).toEqual([]);
  });
});

describe('GraphicalForest: undefined', () => {
  it('is the same as no trees, and the trees come back after it', () => {
    const main = newForest(MAIN);
    const redrawn = newForest(REDRAWN);
    const [, trees] = STEPS[2];
    settle(main, redrawn, trees);
    const empty = settle(main, redrawn, undefined);
    expect(
      [empty.played, empty.redrawn, empty.circles],
      `show(${describeStep(trees)}), finish(), then show(undefined) and finish(): nothing visible after finish or redraw, and no circle left in the canvas`
    ).toEqual([[], [], 0]);
    const back = settle(main, redrawn, trees);
    expect(
      { played: back.played, redrawn: back.redrawn },
      `then show(${describeStep(trees)}) again and finish(): the trees drawn as from nothing`
    ).toEqual({ played: byTheRules(trees), redrawn: byTheRules(trees) });
  });
});
