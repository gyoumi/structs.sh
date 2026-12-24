// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { actualNodeDiameter, markerLength } from '@/visualiser-src/common/constants';
import { canvasThemes } from '@/visualiser/canvasThemes';
import {
  describeListSteps,
  type ListOp,
  listSessionWith,
  listStepsFor,
} from '@/Services/compiler/__tests__/listStepsTestKit';
import { describeRun } from '@/Services/compiler/__tests__/treeStepsTestKit';
import oddLists from '@/Services/compiler/fixtures/odd_lists.c?session';
import { COMPILED, freshStages, pausedController, type Seen } from '@/test/bstStepParity';
import { compiledProducer, listDrawingOf, loadedList, playOn } from '@/test/listStepParity';
import { stubSvgLayout } from '@/test/svgLayout';
import { nodePathWidth, topOffset } from '../util/constants';
import { getPointerPath, Style } from '../util/util';

// How LinkedListStepAnimationProducer draws arrows and new nodes (step 5c,
// "Playing the steps" and rule 4 in docs/structs-compiler.md), from what the
// review found. An arrow is curved when both ends are on the row and the
// target isn't the next place (for head, place 0); curved arrows are drawn
// along the page's arc, getPointerPath(..., Style.CURVED). The programs are
// odd_lists.c's, run for real; what is checked is the drawn paths and labels,
// read with listDrawingOf at the end of each step. Needs the instrumenter
// built first: `pnpm run instrumenter`.

stubSvgLayout({ groups: true });
beforeEach(() => setCanvasTheme(canvasThemes.light));
afterEach(() => setCanvasTheme());

/** The centre of the node at `place` on the row, once laid out. */
const onRow = (place: number): [number, number] => [
  (place + 1) * nodePathWidth + actualNodeDiameter / 2,
  topOffset,
];

/** A path's `d` as listDrawingOf writes it: commands and numbers to 3 decimals, one space apart. */
const written = (d: string) =>
  (d.match(/[a-df-z]|-?\d*\.?\d+(?:e-?\d+)?/gi) ?? [])
    .map((t) => (/[a-z]/i.test(t) ? t.toUpperCase() : `${Math.round(Number(t) * 1000) / 1000}`))
    .join(' ');

const curved = ([sx, sy]: [number, number], [ex, ey]: [number, number]) =>
  written(getPointerPath(sx, sy, ex, ey, Style.CURVED));

const straight = ([sx, sy]: [number, number], [ex, ey]: [number, number]) =>
  written(getPointerPath(sx, sy, ex, ey));

/** Where an arrow ends, short of its target's centre, as getPointerPath ends it. */
const END_OFFSET = actualNodeDiameter / 2 + markerLength / 2;

type Played = {
  what: string;
  steps: string;
  drawingAt: (step: number) => Seen[];
  finished: () => Seen[];
  list: ReturnType<typeof loadedList>;
};

/**
 * Runs `op` on odd_lists.c with `data` added by append and `before` run, and
 * plays its steps on a list drawn with `drawn` (the list after `before`).
 */
const play = async (
  op: ListOp,
  data: number[],
  { before = [], drawn = data }: { before?: ListOp[]; drawn?: number[] } = {}
): Promise<Played> => {
  freshStages();
  const session = await listSessionWith('odd_lists.c', oddLists, data, { before });
  const {
    run,
    operation,
    steps,
    written: writtenSteps,
  } = listStepsFor(session, op.command, op.args);
  const after = before.length
    ? ` after ${before.map((b) => `${b.command}(${b.args})`).join(', ')}`
    : '';
  const what = `odd_lists.c ${op.command}(${op.args}) on [${data}]${after}`;
  const describedSteps = `listSteps' steps (line | head | row | below | pointers):\n${describeListSteps(writtenSteps)}\nthe run: ${describeRun(run)}`;
  const list = loadedList(COMPILED, drawn);
  const producer = compiledProducer(list, operation.code);
  playOn(producer, steps);
  const controller = pausedController(producer);
  expect(
    controller.stepTimes.length,
    `${what}: one "Next step" stop per step, so each step's end can be looked at. ${describedSteps}`
  ).toBe(steps.length);
  return {
    what,
    steps: describedSteps,
    drawingAt: (step) => {
      controller.seekTime(controller.stepTimes[step - 1]);
      return listDrawingOf(COMPILED);
    },
    finished: () => {
      controller.finish();
      return listDrawingOf(COMPILED);
    },
    list,
  };
};

const look = (seen: Seen[], name: string) => seen.find((s) => s.name === name)?.look;

/** The drawn path of `name` ("head arrow", "node 10's arrow"), or `hidden`. */
const pathIn = (seen: Seen[], name: string) => (look(seen, name)?.path as string) ?? 'hidden';

const centreOf = (seen: Seen[], name: string): [number, number] | undefined => {
  const circle = look(seen, `${name}'s circle`);
  return circle ? [Number(circle.cx), Number(circle.cy)] : undefined;
};

const describeDrawing = (seen: Seen[]) =>
  seen
    .filter(({ name }) => /arrow$|circle$|label$/.test(name))
    .map(({ name, look: l }) =>
      name.endsWith('arrow')
        ? `${name}: ${l.path}`
        : name.endsWith('circle')
          ? `${name} at ${l.cx},${l.cy}`
          : `${name} at ${l.x},${l.y}`
    )
    .join('\n    ');

/**
 * Whether `path` (M x y Q x y x y) is a straight line that ends where an
 * arrow at `target`'s centre ends, and if not, why.
 */
const straightAt = (path: string, target: [number, number]) => {
  const n = path
    .split(' ')
    .filter((t) => !/[A-Z]/.test(t))
    .map(Number);
  if (n.length !== 6) return `not an M … Q … path: ${path}`;
  const [sx, sy, qx, qy, ex, ey] = n;
  const problems: string[] = [];
  if (Math.hypot(qx - (sx + ex) / 2, qy - (sy + ey) / 2) > 0.5) {
    problems.push(
      `its control point ${qx},${qy} isn't halfway along, ${(sx + ex) / 2},${(sy + ey) / 2}`
    );
  }
  const [tx, ty] = target;
  const gap = Math.hypot(tx - ex, ty - ey);
  const across =
    Math.abs((ex - sx) * (ty - sy) - (ey - sy) * (tx - sx)) / (Math.hypot(ex - sx, ey - sy) || 1);
  if (Math.abs(gap - END_OFFSET) > 0.5 || across > 0.5) {
    problems.push(
      `it ends at ${ex},${ey}, not ${END_OFFSET} short of the target's centre ${tx},${ty} along its own line`
    );
  }
  return problems.length ? problems.join('; ') : 'straight, at the target';
};

describe('arrows that appear or move curve as rule 4 says, along the page’s arc', () => {
  // swap_front(list):
  //   2 list->head->next->next = list->head;   20's arrow appears, back to place 0: curved
  //   3 list->head = list->head->next;         head to place 1: curved
  //   4 list->head->next->next = NULL;         10's arrow goes
  it.each([
    { data: [10, 20], note: '' },
    { data: [10, 20, 30], note: ' (30 is left out of the list; not checked here)' },
  ])('swap_front on $data', async ({ data, note }) => {
    const p = await play({ command: 'swap_front', args: [] }, data);
    const at = (step: number) => p.drawingAt(step);
    const ten = onRow(0);
    const twenty = onRow(1);
    const one = at(1);
    expect(
      pathIn(one, "node 20's arrow"),
      `${p.what}${note}, end of step 1 (line 2, 20->next = 10): 20's arrow appears back over to 10 on the row, a place that isn't the next, so it is the page's arc, getPointerPath(20's centre, 10's centre, Style.CURVED), not straight.\n  ${p.steps}\n  drawn:\n    ${describeDrawing(one)}`
    ).toBe(curved(twenty, ten));
    const two = at(2);
    expect(
      pathIn(two, 'head arrow'),
      `${p.what}${note}, end of step 2 (line 3, head = 20): head curves over to place 1, as the page's pointHeadToNext draws it, getPointerPath(0, topOffset, 20's centre, Style.CURVED).\n  drawn:\n    ${describeDrawing(two)}`
    ).toBe(curved([0, topOffset], twenty));
    expect(
      pathIn(at(3), "node 10's arrow"),
      `${p.what}${note}, end of step 3 (line 4, 10->next = NULL): 10's arrow is gone`
    ).toBe('hidden');
    const end = p.finished();
    expect(
      {
        head: straightAt(pathIn(end, 'head arrow'), onRow(0)),
        '20 to 10': pathIn(end, "node 20's arrow"),
        "10's arrow": pathIn(end, "node 10's arrow"),
      },
      `${p.what}${note}, finished: the list after, 20 → 10, laid out on the row with straight arrows.\n  ${p.steps}\n  drawn:\n    ${describeDrawing(end)}`
    ).toEqual({
      head: 'straight, at the target',
      '20 to 10': straight(onRow(0), onRow(1)),
      "10's arrow": 'hidden',
    });
  });
});

describe('an arrow re-aimed at the next place on the row is straight', () => {
  // skip_and_back(list) on [10, 20, 30]:
  //   2 curr = list->head;   3 curr = curr->next;
  //   4 list->head->next = curr->next;   10 → 30, over 20: curved
  //   5 list->head->next = curr;         10 → 20, the next place: straight
  it('skip_and_back on [10, 20, 30]', async () => {
    const p = await play({ command: 'skip_and_back', args: [] }, [10, 20, 30]);
    const three = p.drawingAt(3);
    expect(
      pathIn(three, "node 10's arrow"),
      `${p.what}, end of step 3 (line 4, 10->next = 30): the arc over 20, getPointerPath(10's centre, 30's centre, Style.CURVED).\n  ${p.steps}\n  drawn:\n    ${describeDrawing(three)}`
    ).toBe(curved(onRow(0), onRow(2)));
    const four = p.drawingAt(4);
    expect(
      pathIn(four, "node 10's arrow"),
      `${p.what}, end of step 4 (line 5, 10->next = 20 again): 20 is the next place, so the arrow is straight, getPointerPath(10's centre, 20's centre), not an arc.\n  ${p.steps}\n  drawn:\n    ${describeDrawing(four)}`
    ).toBe(straight(onRow(0), onRow(1)));
  });

  // head_skip_and_back(list) on [10, 20]:
  //   2 curr = list->head;   3 list->head = curr->next;   head → place 1: curved
  //   4 list->head = curr;   head → place 0, its next place: straight
  it('head_skip_and_back on [10, 20]', async () => {
    const p = await play({ command: 'head_skip_and_back', args: [] }, [10, 20]);
    const two = p.drawingAt(2);
    expect(
      pathIn(two, 'head arrow'),
      `${p.what}, end of step 2 (line 3, head = 20): head curves over 10, getPointerPath(0, topOffset, 20's centre, Style.CURVED).\n  ${p.steps}\n  drawn:\n    ${describeDrawing(two)}`
    ).toBe(curved([0, topOffset], onRow(1)));
    const three = p.drawingAt(3);
    expect(
      straightAt(pathIn(three, 'head arrow'), onRow(0)),
      `${p.what}, end of step 3 (line 4, head = 10 again): head goes back to place 0, which is head's next place, so it is a straight line to 10's circle at ${onRow(0)}, not an arc. Drawn head arrow: ${pathIn(three, 'head arrow')}\n  ${p.steps}\n  drawn:\n    ${describeDrawing(three)}`
    ).toBe('straight, at the target');
  });
});

describe('head set to NULL, then to a new node below the row', () => {
  // detach_and_push(value, list):
  //   2 n = new_node(value);   3 n->next = list->head;
  //   4 list->head = NULL;     head goes
  //   5 list->head = n;        head comes back, straight at n below the row
  it.each([{ data: [10] }, { data: [10, 20] }])('detach_and_push(5) on $data', async ({ data }) => {
    const p = await play({ command: 'detach_and_push', args: [5] }, data);
    const three = p.drawingAt(3);
    expect(
      pathIn(three, 'head arrow'),
      `${p.what}, end of step 3 (line 4, head = NULL): the head arrow can't be seen.\n  ${p.steps}\n  drawn:\n    ${describeDrawing(three)}`
    ).toBe('hidden');
    const four = p.drawingAt(4);
    const five = centreOf(four, 'node 5');
    expect(
      five,
      `${p.what}, end of step 4: node 5 is drawn.\n  drawn:\n    ${describeDrawing(four)}`
    ).toBeDefined();
    expect(
      straightAt(pathIn(four, 'head arrow'), five!),
      `${p.what}, end of step 4 (line 5, head = n): head is seen again, a straight arrow ending at the new node 5's circle at ${five}, not where it pointed before line 4. Drawn head arrow: ${pathIn(four, 'head arrow')}\n  ${p.steps}\n  drawn:\n    ${describeDrawing(four)}`
    ).toBe('straight, at the target');
  });
});

describe('a node made inline is drawn with its final value', () => {
  // push_calloc / push_malloc(value, list):
  //   2 n = calloc(1, sizeof *n) / malloc(sizeof *n);   3 n->value = value;
  //   4 n->next = list->head;   5 list->head = n;
  // The node is drawn on line 2, before its value is set; the page draws 5.
  it.each([
    { command: 'push_calloc', data: [], before: [], drawn: [] },
    { command: 'push_calloc', data: [10, 20], before: [], drawn: [10, 20] },
    { command: 'push_malloc', data: [], before: [], drawn: [] },
    {
      command: 'push_malloc',
      data: [10, 20],
      before: [{ command: 'pop_front', args: [] }],
      drawn: [20],
    },
  ])('$command(5) on $data, before: $before', async ({ command, data, before, drawn }) => {
    const p = await play({ command, args: [5] }, data, { before, drawn });
    const one = p.drawingAt(1);
    expect
      .soft(
        look(one, "node 5's label"),
        `${p.what}, end of step 1 (line 2, the node is made): its label already says 5, the value it gets on line 3.\n  ${p.steps}\n  drawn:\n    ${describeDrawing(one)}`
      )
      .toBeDefined();
    const end = p.finished();
    const { head } = p.list;
    expect(
      {
        'list.head.value': head?.value,
        "list.head's label": head?.numberTarget.node.textContent,
        'drawn labels, in any order': end
          .filter(({ name }) => name.endsWith('label'))
          .map(({ name }) => name)
          .sort(),
      },
      `${p.what}, finished: the list given to the producer holds the new node as its head, with value 5 and the label 5, and one label is drawn per node of the list after, with its value (sorted by name, since the order things are added to the canvas isn't promised).\n  ${p.steps}\n  drawn:\n    ${describeDrawing(end)}`
    ).toEqual({
      'list.head.value': 5,
      "list.head's label": '5',
      'drawn labels, in any order': [5, ...drawn].map((v) => `node ${v}'s label`).sort(),
    });
  });
});
