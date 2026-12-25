import { beforeAll, describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import { drawLists } from './drawLists';
import { faultsOf } from './__tests__/listProperties';
import {
  arrowBetween,
  backArrowRoom,
  backControlHeight,
  backCurve,
  belowCurve,
  curveDistance,
  describeState,
  drawSteps,
  type Lists,
  type Recorded,
  recorded,
  showCurve,
  showNodes,
  stepAt,
} from './__tests__/listsTestKit';

// Circular lists (docs/structs-compiler.md, section 17), recorded for real
// and drawn step by step, each from the drawing of the step before. A
// circle's row starts with whichever of its nodes was first at the step
// before, by row and then from the left; with none drawn, section 13 decides
// by addresses. Each program is compiled on its own, so its nodes are at
// fresh addresses that go up as they're made.
//
// The arrow back to the first node is the list page's curve the other way
// round: from 26 up-left of the last node at 45°, to 33.5 up-right of the
// first, its one control point halfway between their centres and
// H = max(105, 22 + 10 n) above the row, for n columns apart, written as a
// cubic. Above a list's straight row there's max(63, 63 + (H - 105) / 2).

const HEADER =
  '#include <stdlib.h>\n\nstruct node {\n    int value;\n    struct node *next;\n};\n\n';
const MAKE = `struct node *node(int value, struct node *next) {
    struct node *n = malloc(sizeof(struct node));
    n->value = value;
    n->next = next;
    return n;
}

`;

/** 1 -> 2 -> ... -> count made front to back (addresses going up), then count -> 1. */
const frontToBack = (count: number, before = '') => `${HEADER}${MAKE}int main(void) {
${before}    struct node *head = node(1, NULL);
    struct node *tail = head;
    for (int value = 2; value <= ${count}; value++) {
        tail->next = node(value, NULL);
        tail = tail->next;
    }
    tail->next = head; // @open
    tail = NULL; // @closed
    return 0;
}
`;

/** 1 -> 2 -> ... -> count made back to front (addresses going down), then count -> 1. */
const backToFront = (count: number) => `${HEADER}${MAKE}int main(void) {
    struct node *head = NULL;
    for (int value = ${count}; value >= 1; value--) {
        head = node(value, head);
    }
    struct node *tail = head;
    while (tail->next != NULL) {
        tail = tail->next;
    }
    tail->next = head; // @open
    tail = NULL; // @closed
    return 0;
}
`;

/** Each test's program and its recording, made once. */
const programs = new Map<string, { source: string; program: Recorded }>();
const make = async (name: string, source: string) => {
  programs.set(name, { source, program: await recorded(name, source) });
};
const drawnAt = (name: string, marker: string) => {
  const { source, program } = programs.get(name)!;
  const state = stepAt(program, source, marker);
  return {
    lists: drawSteps(program)[program.states.indexOf(state)],
    where: `${name} at @${marker}, drawn from every step before it (${describeState(state)})`,
  };
};

/** The step at `marker` drawn on its own, with no previous. */
const drawnAlone = (name: string, marker: string) => {
  const { source, program } = programs.get(name)!;
  const state = stepAt(program, source, marker);
  return {
    lists: drawLists(state, program.annotation),
    where: `${name} at @${marker}, drawn on its own (${describeState(state)})`,
  };
};

const placesOf = (lists: Lists) =>
  new Map((lists?.nodes ?? []).map(({ label, x, y }) => [label, { x, y }]));
const row = (count: number, first = 1, y = 25) =>
  Array.from({ length: count }, (_, i) => `${first + i}@${100 + 102 * i},${y}`).join(' ');

/** Places that differ by more than `within`, as `label (x, y) -> (x, y)`. */
const moved = (before: Lists, after: Lists, within: number) => {
  const old = placesOf(before);
  return [...placesOf(after)].flatMap(([label, now]) => {
    const was = old.get(label);
    if (was && Math.abs(was.x - now.x) <= within && Math.abs(was.y - now.y) <= within) return [];
    return [`${label} (${was?.x}, ${was?.y}) -> (${now.x}, ${now.y})`];
  });
};

/** The arrow back, checked against the spec's curve between where its two nodes are drawn. */
const expectBackArrow = (lists: Lists, where: string, from: string, to: string) => {
  const places = placesOf(lists);
  const [start, end] = [places.get(from), places.get(to)];
  const arrow = arrowBetween(lists, from, to);
  const expected = start && end ? backCurve(start, end) : undefined;
  expect(
    arrow && expected ? curveDistance(arrow.curve, expected) : Infinity,
    `${where}: the arrow ${from}->${to} back to the start of the circle, from ${from} at (${start?.x}, ${start?.y}) to ${to} at (${end?.x}, ${end?.y}), ${Math.round(((start?.x ?? 0) - (end?.x ?? 0)) / 102)} columns across.\n  expected ${showCurve(expected)}\n  actual   ${showCurve(arrow?.curve)}\n  largest distance between their points`
  ).toBeLessThan(1e-6);
};

describe('circles made front to back', () => {
  beforeAll(async () => {
    const other = '    struct node *other = node(77, NULL);\n';
    await Promise.all([
      ...[1, 2, 3, 9, 10, 30].map((count) => make(`circle of ${count}`, frontToBack(count))),
      make('a node, then a circle of 9', frontToBack(9, other)),
      make('a node, then a circle of 10', frontToBack(10, other)),
    ]);
  }, CLANG_TIMEOUT);

  it.each([1, 2, 3, 9])(
    'a circle of %i keeps its places as it closes, with the arrow back over the top',
    (count) => {
      const open = drawnAt(`circle of ${count}`, 'open');
      const closed = drawnAt(`circle of ${count}`, 'closed');
      expect(
        showNodes(open.lists),
        `${open.where}: 1 -> ... -> ${count} in a row, before the circle closes`
      ).toBe(row(count));
      expect(
        moved(open.lists, closed.lists, 1e-9),
        `${closed.where}: ${count} -> 1 closes the circle. Most nexts go up in address, so 1, the lowest, is first and ${count} last; the arrow back over ${count - 1} columns needs no more than the 63 above the row, so no node moves. Nodes that moved`
      ).toEqual([]);
      expectBackArrow(closed.lists, closed.where, String(count), '1');
    }
  );

  it.each([
    [10, 9],
    [30, 29],
  ])('a circle of %i moves down by (H - 105) / 2 for its taller arrow', (count, across) => {
    const closed = drawnAt(`circle of ${count}`, 'closed');
    const y = 25 + backArrowRoom(across) - 63;
    const ys = [...placesOf(closed.lists).values()].map((p) => p.y);
    const xs = [...placesOf(closed.lists).values()].map((p) => p.x).sort((a, b) => a - b);
    expect(
      { highest: Math.max(...ys), lowest: Math.min(...ys), xs: xs.join(' ') },
      `${closed.where}: the arrow back over ${across} columns has its control point H = max(105, 22 + 10 × ${across}) = ${backControlHeight(across)} above the row, so it takes 63 + (H - 105) / 2 = ${backArrowRoom(across)} above it, and the row moves from y = 25 to 25 + ${backArrowRoom(across) - 63}`
    ).toEqual({
      highest: expect.closeTo(y, 9),
      lowest: expect.closeTo(y, 9),
      xs: Array.from({ length: count }, (_, i) => 100 + 102 * i).join(' '),
    });
    expectBackArrow(closed.lists, closed.where, String(count), '1');
  });

  it.each([
    [9, 25 + 182],
    [10, 25 + 98 + 21 + backArrowRoom(9)],
  ])(
    'below another list, a circle of %i has at least 63 above it, or 63 + (H - 105) / 2',
    (count, y) => {
      const closed = drawnAt(`a node, then a circle of ${count}`, 'closed');
      const circle = [...placesOf(closed.lists)]
        .filter(([label]) => label !== '77')
        .map(([, p]) => p.y);
      expect(
        {
          seven: placesOf(closed.lists).get('77'),
          circle: [Math.min(...circle), Math.max(...circle)],
        },
        `${closed.where}: 77, made first, is the top list at y = 25; the circle of ${count} is 98 + 21 below it, then max(63, 63 + (H - 105) / 2) = ${y - 144}`
      ).toEqual({
        seven: { x: 100, y: 25 },
        circle: [expect.closeTo(y, 9), expect.closeTo(y, 9)],
      });
    }
  );
});

describe('circles made back to front', () => {
  beforeAll(async () => {
    await make('circle of 3, back to front', backToFront(3));
    await make('circle of 2, back to front', backToFront(2));
    await make('circle of 5, back to front', backToFront(5));
  }, CLANG_TIMEOUT);

  it('a circle of 3 keeps its places as it closes, and with no previous 1, the highest address, is first as most nexts go down', () => {
    const open = drawnAt('circle of 3, back to front', 'open');
    const closed = drawnAt('circle of 3, back to front', 'closed');
    expect(showNodes(open.lists), open.where).toBe(row(3));
    expect(
      moved(open.lists, closed.lists, 1e-9),
      `${closed.where}: 3 -> 1 closes the circle; 1 was first at the step before, so it stays first. Nodes that moved`
    ).toEqual([]);
    expectBackArrow(closed.lists, closed.where, '3', '1');
    const alone = drawnAlone('circle of 3, back to front', 'closed');
    expect(
      showNodes(alone.lists),
      `${alone.where}: with no step before, section 13 decides: 1 -> 2 and 2 -> 3 go down in address and 3 -> 1 up, so the highest address, 1, is first`
    ).toBe(row(3));
  });

  it('a circle of 2 keeps its places as it closes, though with no previous 2, the lowest address, would be first', () => {
    const open = drawnAt('circle of 2, back to front', 'open');
    const closed = drawnAt('circle of 2, back to front', 'closed');
    expect(showNodes(open.lists), open.where).toBe(row(2));
    expect(
      showNodes(closed.lists),
      `${closed.where}: 2 -> 1 closes the circle; 1 was first at the step before (by row, then from the left), so it stays first`
    ).toBe('1@100,25 2@202,25');
    expectBackArrow(closed.lists, closed.where, '2', '1');
    const alone = drawnAlone('circle of 2, back to front', 'closed');
    expect(
      showNodes(alone.lists),
      `${alone.where}: with no step before, section 13 decides: 1 -> 2 goes down in address and 2 -> 1 up, as many each way, so the lowest address, 2 (made first), is first`
    ).toBe('2@100,25 1@202,25');
    expectBackArrow(alone.lists, alone.where, '1', '2');
  });

  it('a circle of 5 keeps its places as it closes', () => {
    const open = drawnAt('circle of 5, back to front', 'open');
    const closed = drawnAt('circle of 5, back to front', 'closed');
    expect(showNodes(open.lists), open.where).toBe(row(5));
    expect(
      moved(open.lists, closed.lists, 1e-9),
      `${closed.where}: 5 -> 1 closes the circle, and 1 was first at the step before. Nodes that moved`
    ).toEqual([]);
  });
});

describe('rows leading into a circle, and a node inserted into one', () => {
  const into = `${HEADER}${MAKE}int main(void) {
    struct node *head = node(1, node(2, node(3, NULL)));
    head->next->next->next = head;
    struct node *other = node(20, node(21, head));
    other = node(40, head);
    other = node(30, head->next);
    other = node(50, node(51, node(52, node(53, node(54, node(55, head->next->next)))))); // @leading
    other = NULL; // @leftmost
    return 0;
}
`;
  const insert = `${HEADER}${MAKE}int main(void) {
    struct node *head = node(1, NULL);
    head->next = node(2, NULL);
    head->next->next = node(3, head);
    struct node *n = node(9, NULL);
    n->next = head->next;
    head->next = n; // @joined
    n = NULL; // @inserted
    return 0;
}
`;
  beforeAll(async () => {
    await make('leading in', into);
    await make('insert', insert);
  }, CLANG_TIMEOUT);

  it('puts the longest chain into the first node before the circle, and the others in rows below', () => {
    const { lists, where } = drawnAt('leading in', 'leading');
    expect(
      showNodes(lists),
      `${where}: the circle is 1 -> 2 -> 3 -> 1 (made back to front, so 1 is first and 3 last); 20 -> 21 leads into 1, so the straight row is 20 21 1 2 3; 40 into 1 and 30 into 2 start rows below, the one further left first`
    ).toBe('20@100,25 21@202,25 1@304,25 2@406,25 3@508,25 40@202,170 30@304,315');
    expectBackArrow(lists, where, '3', '1');
    const one = placesOf(lists).get('1')!;
    const forty = placesOf(lists).get('40')!;
    const arrow = arrowBetween(lists, '40', '1');
    expect(
      arrow ? curveDistance(arrow.curve, belowCurve(forty, one, 1, 1)) : Infinity,
      `${where}: 40 -> 1 is the only arrow into 1 from below (the arrow back from 3 doesn't count), so it arrives at 135°.\n  expected ${showCurve(belowCurve(forty, one, 1, 1))}\n  actual   ${showCurve(arrow?.curve)}`
    ).toBeLessThan(1e-6);
  });

  it('starts the list at a row below that reaches further left than the straight row', () => {
    const { lists, where } = drawnAt('leading in', 'leftmost');
    expect(
      showNodes(lists),
      `${where}: 50 -> ... -> 55 leads into 3, so it ends one column left of 3 and starts two columns left of 20; that's the list's first column now, and everything moves two columns right. The straight row of a circle is still the chain into its first node and the circle. Rows below go by the column they join: 40 (into 1), 30 (into 2), then 50 -> ... -> 55 (into 3)`
    ).toBe(
      '20@304,25 21@406,25 1@508,25 2@610,25 3@712,25 40@406,170 30@508,315 50@100,460 51@202,460 52@304,460 53@406,460 54@508,460 55@610,460'
    );
    expectBackArrow(lists, where, '3', '1');
  });

  it('inserts a node into a circle as into any list, keeping the places it had as it was made', () => {
    const joined = drawnAt('insert', 'joined');
    expect(
      showNodes(joined.lists),
      `${joined.where}: node(3, head) sets 3 -> 1 before 2 -> 3 is set on return, so for one step 3 -> 1 -> 2 is a plain row with 3 in the first column. 2 -> 3 then closes the circle, which starts with 3, first at the step before. 9 -> 2 starts a row below, one column left of 2`
    ).toBe('3@100,25 1@202,25 2@304,25 9@202,170');
    const inserted = drawnAt('insert', 'inserted');
    expect(
      showNodes(inserted.lists),
      `${inserted.where}: 1 -> 9 -> 2 -> 3 -> 1, still starting with 3, which was first at the step before`
    ).toBe('3@100,25 1@202,25 9@304,25 2@406,25');
    expectBackArrow(inserted.lists, inserted.where, '2', '3');
  });
});

describe('every step of every circle program here', () => {
  it('keeps every promise of section 17', () => {
    const faults = [...programs.values()].flatMap(({ program }) =>
      program.states.flatMap((state, index) => {
        const found = faultsOf(state, program.annotation, drawSteps(program)[index]);
        return found.length === 0
          ? []
          : [
              `${program.name}, step ${index + 1} (${describeState(state)}):\n    ${found.join('\n    ')}`,
            ];
      })
    );
    expect(programs.size, 'circle programs recorded by the tests above').toBe(13);
    expect(
      faults,
      'Steps that break a promise: nodes and arrows each drawn once, no overlaps, no crossing arrows, no arrow through a node, arrows from below right of the nodes in the rows between and left of the node they point at, and arrows into a node (but the one back to the start of a circle) at 180° then every min(45, 65 / k)°'
    ).toEqual([]);
  });
});
