// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { canvasTheme, setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import oddLists from '@/Services/compiler/fixtures/odd_lists.c?session';
import twoLists from '@/Services/compiler/fixtures/two_lists.c?session';
import type { Seen } from '@/test/bstStepParity';
import {
  centreOf,
  curved,
  describeDrawing,
  look,
  onRow,
  pathIn,
  type Played,
  playIn,
  straight,
  straightAt,
} from '@/test/listStepPlay';
import { stubSvgLayout } from '@/test/svgLayout';
import { topOffset } from '../util/constants';

// LinkedListStepAnimationProducer on what the re-check of step 5c found
// (section 15 of docs/structs-compiler.md): a node of another list linked in,
// head set to NULL and back, and the first node freed and a last one added in
// one operation. The programs are two_lists.c and odd_lists.c, run for real;
// what is checked is what is drawn at the end of each step and after the
// operation, read with listDrawingOf. Needs the instrumenter built first:
// `pnpm run instrumenter`.

stubSvgLayout({ groups: true });
beforeEach(() => setCanvasTheme(canvasThemes.light));
afterEach(() => setCanvasTheme());

const inTwoLists = playIn('two_lists.c', twoLists);
const inOddLists = playIn('odd_lists.c', oddLists);

/** The step (from 1) on `line`: the first, or the last one if `last`. */
const stepOn = (p: Played, line: number, last = false) => {
  const index = last ? p.lines.lastIndexOf(line) : p.lines.indexOf(line);
  expect(index, `${p.what}: a step on line ${line}.\n  ${p.steps}`).toBeGreaterThanOrEqual(0);
  return index + 1;
};

/**
 * The list after `play`, laid out: the values `list.head` leads to, its
 * length, and each node's circle, arrow and label as drawn, with the head arrow.
 */
const layoutOf = (p: Played, seen: Seen[]) => {
  const values: number[] = [];
  for (let node = p.list.head; node !== null && values.length < 10; node = node.next) {
    values.push(node.value);
  }
  return {
    'values from list.head': values,
    'list.length': p.list.length,
    'head arrow': straightAt(pathIn(seen, 'head arrow'), onRow(0)),
    'circle centres': values.map((v) => centreOf(seen, `node ${v}`)),
    arrows: values.map((v) => pathIn(seen, `node ${v}'s arrow`)),
    'labels, in any order': seen
      .filter(({ name }) => name.endsWith('label'))
      .map(({ name }) => name)
      .sort(),
  };
};

/** What layoutOf gives for `values` laid out on the row with straight arrows. */
const laidOut = (values: number[]) => ({
  'values from list.head': values,
  'list.length': values.length,
  'head arrow': 'straight, at the target',
  'circle centres': values.map((_, i) => onRow(i)),
  arrows: values.map((_, i) =>
    i < values.length - 1 ? straight(onRow(i), onRow(i + 1)) : 'hidden'
  ),
  'labels, in any order': values.map((v) => `node ${v}'s label`).sort(),
});

const strokeOf = (seen: Seen[], name: string) => look(seen, `node ${name}'s circle`)?.stroke;

const OTHER_7 = [{ command: 'push_other', args: [7] }];

describe('a node of another list linked in', () => {
  it.each([
    {
      fn: 'take_other',
      data: [],
      line: 2,
      after: [7],
      how: 'head, NULL, set to it (line 2)',
    },
    {
      fn: 'other_to_front',
      data: [10, 20],
      line: 5,
      after: [7, 10, 20],
      how: 'linked in at the front (line 5)',
    },
    {
      fn: 'other_to_end',
      data: [10, 20],
      line: 8,
      after: [10, 20, 7],
      how: 'linked in after 20 (line 8)',
    },
  ])('$fn() on $data: 7 is $how', async ({ fn, data, line, after }) => {
    const p = await inTwoLists({ command: fn, args: [] }, data, { before: OTHER_7 });
    const linked = p.drawingAt(stepOn(p, line));
    expect(
      strokeOf(linked, '7'),
      `${p.what}, end of the step on line ${line}, which links 7 in: 7's circle is drawn lit (canvasTheme.accent ${canvasTheme.accent}).\n  ${p.steps}\n  drawn:\n    ${describeDrawing(linked)}`
    ).toBe(canvasTheme.accent.toLowerCase());
    const end = p.finished();
    expect(
      layoutOf(p, end),
      `${p.what}, finished: the list after, [${after}], with 7's value and label, laid out on the row.\n  ${p.steps}\n  drawn:\n    ${describeDrawing(end)}`
    ).toEqual(laidOut(after));
  });

  it('other_to_end() on [10, 20]: the arrow from 20 to 7, the next place, is straight', async () => {
    const p = await inTwoLists({ command: 'other_to_end', args: [] }, [10, 20], {
      before: OTHER_7,
    });
    const linked = p.drawingAt(stepOn(p, 8));
    const seven = centreOf(linked, 'node 7');
    expect(
      seven && straightAt(pathIn(linked, "node 20's arrow"), seven),
      `${p.what}, end of the step on line 8 (curr->next = n): 20's arrow is a straight line to 7's circle at ${seven}. Drawn: ${pathIn(linked, "node 20's arrow")}\n  ${p.steps}\n  drawn:\n    ${describeDrawing(linked)}`
    ).toBe('straight, at the target');
  });
});

// odd_lists.c, head_null_and_back / head_null_and_next(list), on [10, 20]:
//   2 curr = list->head;   3 list->head = curr->next;   4 list->head = NULL;
//   5 list->head = curr;   (head_null_and_next: curr->next, then 6 list->head = curr;)
describe('head set to NULL and back', () => {
  it('head_null_and_back() on [10, 20]: head comes back straight to 10, not along the arc to 20', async () => {
    const p = await inOddLists({ command: 'head_null_and_back', args: [] }, [10, 20]);
    const gone = p.drawingAt(stepOn(p, 4));
    expect(
      pathIn(gone, 'head arrow'),
      `${p.what}, end of the step on line 4 (head = NULL): no head arrow is seen.\n  ${p.steps}\n  drawn:\n    ${describeDrawing(gone)}`
    ).toBe('hidden');
    const back = p.drawingAt(stepOn(p, 5));
    expect(
      straightAt(pathIn(back, 'head arrow'), onRow(0)),
      `${p.what}, end of the step on line 5 (head = curr, 10): head is seen again as a straight arrow to 10's circle at ${onRow(0)}, not the arc it had to 20 before line 4. Drawn: ${pathIn(back, 'head arrow')}\n  ${p.steps}\n  drawn:\n    ${describeDrawing(back)}`
    ).toBe('straight, at the target');
  });

  it('head_null_and_next() on [10, 20]: head comes back to 20, where it last pointed, along the arc', async () => {
    const p = await inOddLists({ command: 'head_null_and_next', args: [] }, [10, 20]);
    const back = p.drawingAt(stepOn(p, 5));
    expect(
      pathIn(back, 'head arrow'),
      `${p.what}, end of the step on line 5 (head = curr->next, 20, again): head is seen again along the page's arc to 20, getPointerPath(0, topOffset, 20's centre, Style.CURVED).\n  ${p.steps}\n  drawn:\n    ${describeDrawing(back)}`
    ).toBe(curved([0, topOffset], onRow(1)));
    const ten = p.drawingAt(stepOn(p, 6));
    expect(
      straightAt(pathIn(ten, 'head arrow'), onRow(0)),
      `${p.what}, end of the step on line 6 (head = curr, 10): a straight arrow to 10's circle. Drawn: ${pathIn(ten, 'head arrow')}\n  ${p.steps}\n  drawn:\n    ${describeDrawing(ten)}`
    ).toBe('straight, at the target');
  });
});

// odd_lists.c, pop_then_append(value, list):
//   2 curr = list->head;  3 list->head = curr->next;  4 free(curr);
//   5 n = new_node(value);  6 if (list->head == NULL) {  7 list->head = n;  8 return;
//   10 curr = list->head;  11 while (curr->next != NULL) {  12 curr = curr->next;
//   14 curr->next = n;
describe('the first node freed and a last one added in one operation', () => {
  it.each([
    { data: [10, 20], after: [20, 5] },
    { data: [10], after: [5] },
  ])('pop_then_append(5) on $data', async ({ data, after }) => {
    const p = await inOddLists({ command: 'pop_then_append', args: [5] }, data);
    const shared = p.lines.flatMap((line, i) => {
      const seen = p.drawingAt(i + 1);
      const centres = seen
        .filter(({ name }) => name.endsWith('circle'))
        .map(({ name, look: l }) => ({ name, at: `${l.cx},${l.cy}` }));
      return centres
        .filter(({ at }, k) => centres.findIndex((c) => c.at === at) !== k)
        .map(
          ({ name, at }) =>
            `step ${i + 1} (line ${line}): ${name} at ${at}, where another circle is:\n    ${describeDrawing(seen)}`
        );
    });
    expect(
      shared,
      `${p.what}: circles drawn on top of each other at the end of a step.\n  ${p.steps}`
    ).toEqual([]);
    if (data.length > 1) {
      const linked = p.drawingAt(stepOn(p, 14));
      const five = centreOf(linked, 'node 5');
      expect(
        five && straightAt(pathIn(linked, "node 20's arrow"), five),
        `${p.what}, end of the step on line 14 (curr->next = n): 20's arrow is a straight line to 5's circle at ${five}, the next place after 20. Drawn: ${pathIn(linked, "node 20's arrow")}\n  ${p.steps}\n  drawn:\n    ${describeDrawing(linked)}`
      ).toBe('straight, at the target');
    }
    const end = p.finished();
    expect(
      layoutOf(p, end),
      `${p.what}, finished: the list after, [${after}], laid out on the row.\n  ${p.steps}\n  drawn:\n    ${describeDrawing(end)}`
    ).toEqual(laidOut(after));
  });
});
