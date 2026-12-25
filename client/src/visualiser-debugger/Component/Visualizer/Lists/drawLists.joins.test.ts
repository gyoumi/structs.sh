import { beforeAll, describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import { drawLists } from './drawLists';
import {
  arrivalAngle,
  arrowBetween,
  belowCurve,
  curveDistance,
  describeState,
  listsProgram,
  type Curve,
  type Lists,
  type Recorded,
  recorded,
  showCurve,
  showNodes,
  type Spot,
  stepAt,
  straightCurve,
} from './__tests__/listsTestKit';

// Rows that join other rows, and their arrows (docs/structs-compiler.md,
// section 17, "Rows" and "Arrows"), on __tests__/joins.c, recorded for real.
// Each test runs one of its functions as the whole program. A row joining at
// a node goes one column left of it and 145 below the row before; rows come
// right after the row they join and any that join it further left, and rows
// at the same node go longest first. The kth arrow of k from below arrives at
// 180° - i × min(45, 65 / k), the nearest row's first.

const source = listsProgram('joins.c');
const run = (call: string) =>
  recorded(`joins.c with ${call}`, `${source}\nint main(void) {\n    ${call};\n    return 0;\n}\n`);

const at = (x: number, y: number): Spot => ({ x, y });
const col = (c: number) => 100 + 102 * c;

type Expected = [from: string, to: string, curve: Curve, why: string];

/** Each arrow that isn't the curve expected, in words. */
const wrongArrows = (lists: Lists, expected: Expected[]) =>
  expected.flatMap(([from, to, curve, why]) => {
    const arrow = arrowBetween(lists, from, to);
    if (arrow && curveDistance(arrow.curve, curve) < 1e-6) return [];
    return [
      `${from}->${to} (${why}):\n      expected ${showCurve(curve)}\n      actual   ${showCurve(arrow?.curve)}`,
    ];
  });

const WRONG =
  "arrows whose curve (start, two control points, middle of arrowhead) isn't as section 17 says, to 1e-6";

describe('rows into one node: 10 -> ... -> 15 -> 1 -> 2, and rows of 2, 4, 1, 3 and 5 into 1', () => {
  let program: Recorded;
  beforeAll(async () => {
    program = await run('one_node()');
  }, CLANG_TIMEOUT);

  const straight = '10@100,25 11@202,25 12@304,25 13@406,25 14@508,25 15@610,25 1@712,25 2@814,25';
  it.each([
    ['one-row', '20 -> 21 into 1', `${straight} 20@508,170 21@610,170`],
    [
      'two-rows',
      '30 -> 31 -> 32 -> 33, longer, goes first',
      `${straight} 30@304,170 31@406,170 32@508,170 33@610,170 20@508,315 21@610,315`,
    ],
    [
      'three-rows',
      '40, shortest, goes last',
      `${straight} 30@304,170 31@406,170 32@508,170 33@610,170 20@508,315 21@610,315 40@610,460`,
    ],
    [
      'four-rows',
      '50 -> 51 -> 52 goes between the rows of 4 and 2',
      `${straight} 30@304,170 31@406,170 32@508,170 33@610,170 50@406,315 51@508,315 52@610,315 20@508,460 21@610,460 40@610,605`,
    ],
    [
      'five-rows',
      '60 -> ... -> 64 goes first',
      `${straight} 60@202,170 61@304,170 62@406,170 63@508,170 64@610,170 30@304,315 31@406,315 32@508,315 33@610,315 50@406,460 51@508,460 52@610,460 20@508,605 21@610,605 40@610,750`,
    ],
  ])('@%s: %s', (marker, what, expected) => {
    const state = stepAt(program, source, marker);
    expect(
      showNodes(drawLists(state, program.annotation)),
      `${program.name} at @${marker} (${describeState(state)}): ${what}. The straight row (6 nodes before 1) is longer than any row into 1, so it stays at y = 25; every row into 1 ends one column left of it (x = 610), 145 apart, longest first`
    ).toBe(expected);
  });

  it.each([
    [1, 'one-row', ['21']],
    [2, 'two-rows', ['33', '21']],
    [3, 'three-rows', ['33', '21', '40']],
    [4, 'four-rows', ['33', '52', '21', '40']],
    [5, 'five-rows', ['64', '33', '52', '21', '40']],
  ])(
    '%i arrows from below into 1 are spread evenly from the straight one, nearest row first',
    (k, marker, lasts) => {
      const state = stepAt(program, source, marker);
      const lists = drawLists(state, program.annotation);
      const one = at(712, 25);
      const step = Math.min(45, 65 / k);
      const where = `${program.name} at @${marker} (${describeState(state)})`;
      const wrong = wrongArrows(lists, [
        ['15', '1', straightCurve(at(610, 25), one), 'along the row'],
        ...lasts.map(
          (last, n): Expected => [
            last,
            '1',
            belowCurve(at(610, 170 + 145 * n), one, n + 1, k),
            `from the row at y = ${170 + 145 * n}, arrow ${n + 1} of ${k}, arriving at ${(180 - (n + 1) * step).toFixed(3)}°`,
          ]
        ),
      ]);
      expect(wrong, `${where}: ${WRONG}`).toEqual([]);
      const angles = lasts.map((last) => {
        const arrow = arrowBetween(lists, last, '1');
        return arrow ? arrivalAngle(arrow.curve, one).toFixed(3) : 'none';
      });
      expect(
        angles,
        `${program.name} at @${marker}: the arrival angles at 1 of the arrows from ${lasts.join(', ')} (nearest row first): ${k} arrows each min(45, 65 / ${k}) = ${step.toFixed(3)}° from the one before, starting from the straight one at 180°`
      ).toEqual(lasts.map((_, n) => (180 - (n + 1) * step).toFixed(3)));
    }
  );

  it('draws arrows along every other row straight, as cubics', () => {
    const state = stepAt(program, source, 'five-rows');
    const lists = drawLists(state, program.annotation);
    const wrong = wrongArrows(lists, [
      ['10', '11', straightCurve(at(100, 25), at(202, 25)), 'along the straight row'],
      ['14', '15', straightCurve(at(508, 25), at(610, 25)), 'along the straight row'],
      ['1', '2', straightCurve(at(712, 25), at(814, 25)), 'along the straight row'],
      ['60', '61', straightCurve(at(202, 170), at(304, 170)), 'along a row below'],
      ['20', '21', straightCurve(at(508, 605), at(610, 605)), 'along a row below'],
    ]);
    expect(wrong, `${program.name} at @five-rows (${describeState(state)}): ${WRONG}`).toEqual([]);
  });
});

describe('rows into different nodes, and a row into a row: 10 -> ... -> 15', () => {
  // A row can't reach left of a list's straight row unless the list is a
  // circle: it would be a longer chain to the end. Circles test that.
  let program: Recorded;
  beforeAll(async () => {
    program = await run('different_nodes()');
  }, CLANG_TIMEOUT);

  const straight = '10@100,25 11@202,25 12@304,25 13@406,25 14@508,25 15@610,25';
  it.each([
    [
      'rows-apart',
      '20 into 12 and 30 -> 31 -> 32 into 14: the row joining further left goes first, though it’s shorter',
      `${straight} 20@202,170 30@202,315 31@304,315 32@406,315`,
    ],
    [
      'row-joins-row',
      '40 into 32 comes right after 30 -> 31 -> 32, the row it joins, one column left of 32',
      `${straight} 20@202,170 30@202,315 31@304,315 32@406,315 40@304,460`,
    ],
    [
      'further-left',
      '50 into 11 joins the straight row further left than any other row, so it goes first, and the rest move down a row each',
      `${straight} 50@100,170 20@202,315 30@202,460 31@304,460 32@406,460 40@304,605`,
    ],
  ])('@%s: %s', (marker, what, expected) => {
    const state = stepAt(program, source, marker);
    expect(
      showNodes(drawLists(state, program.annotation)),
      `${program.name} at @${marker} (${describeState(state)}): ${what}. Nodes as label@x,y, top row first`
    ).toBe(expected);
  });

  it('draws each row’s arrow from below to the node it joins, each the only one there', () => {
    const state = stepAt(program, source, 'further-left');
    const wrong = wrongArrows(drawLists(state, program.annotation), [
      ['50', '11', belowCurve(at(col(0), 170), at(col(1), 25), 1, 1), 'one row below'],
      ['20', '12', belowCurve(at(col(1), 315), at(col(2), 25), 1, 1), 'two rows below'],
      ['32', '14', belowCurve(at(col(3), 460), at(col(4), 25), 1, 1), 'three rows below'],
      ['40', '32', belowCurve(at(col(2), 605), at(col(3), 460), 1, 1), 'into a row below'],
      ['30', '31', straightCurve(at(col(1), 460), at(col(2), 460)), 'along a row below'],
    ]);
    expect(wrong, `${program.name} at @further-left (${describeState(state)}): ${WRONG}`).toEqual(
      []
    );
  });
});

describe('rows of equal length into one node: 10 -> 11 -> 12 -> 1 -> 2, with 20 -> 21 and 30 -> 31 into 1', () => {
  let program: Recorded;
  beforeAll(async () => {
    program = await run('equal_lengths()');
  }, CLANG_TIMEOUT);

  const straight = '10@100,25 11@202,25 12@304,25 1@406,25 2@508,25';
  it('with no variable on either, the one with the lowest address goes first', () => {
    const state = stepAt(program, source, 'look');
    expect(
      showNodes(drawLists(state, program.annotation)),
      `${program.name} at @look (${describeState(state)}): look() has no pointer variables; 20 -> 21 was made before 30 -> 31, so has the lower addresses, and goes first`
    ).toBe(`${straight} 20@202,170 21@304,170 30@202,315 31@304,315`);
  });

  it('a row the earliest variable points into goes first', () => {
    const state = stepAt(program, source, 'picked');
    expect(
      showNodes(drawLists(state, program.annotation)),
      `${program.name} at @picked (${describeState(state)}): pick, declared first, points at 30, so 30 -> 31 goes first though first (on 20) is declared before second (on 30)`
    ).toBe(`${straight} 30@202,170 31@304,170 20@202,315 21@304,315`);
  });
  it('skips an earlier variable that points into neither chain', () => {
    const state = stepAt(program, source, 'skipped');
    expect(
      showNodes(drawLists(state, program.annotation)),
      `${program.name} at @skipped (${describeState(state)}): pick, declared first, points at 1, the node both rows lead into, which is in neither chain; other, declared next, points at 30. So 30 -> 31 goes first, though 20 -> 21 has the lower addresses`
    ).toBe(`${straight} 30@202,170 31@304,170 20@202,315 21@304,315`);
  });
});
