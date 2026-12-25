// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import oddLists from '@/Services/compiler/fixtures/odd_lists.c?session';
import {
  centreOf,
  curved,
  describeDrawing,
  look,
  onRow,
  pathIn,
  playIn,
  straight,
  straightAt,
} from '@/test/listStepPlay';
import { COMPILED, freshStages, type Seen } from '@/test/bstStepParity';
import { listDrawingOf, loadedList } from '@/test/listStepParity';
import { stubSvgLayout } from '@/test/svgLayout';
import { topOffset } from '../util/constants';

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

const play = playIn('odd_lists.c', oddLists);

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

  // Section 15, "The last step": nothing is freed and no node moves, but head's
  // arrow was pointed in the run, so the list is laid out again. Pointed
  // straight at a node, head's arrow starts 1 px left of where it rests.
  it('head_skip_and_back on [10, 20]: after the last step, head’s arrow is drawn as on a list just loaded', async () => {
    const p = await play({ command: 'head_skip_and_back', args: [] }, [10, 20]);
    const headOf = (seen: Seen[]) => seen.filter(({ name }) => name.startsWith('head arrow'));
    const end = headOf(p.finished());
    freshStages();
    loadedList(COMPILED, [10, 20]);
    const loaded = headOf(listDrawingOf(COMPILED));
    expect(
      end,
      `${p.what}, finished: head was pointed at 20 and back at 10 during the run, so the last step lays the list out again and head's arrow and arrowhead are drawn exactly as on [10, 20] just loaded (every attribute listDrawingOf reads). Left alone, the arrow pointed straight at 10 stays about 1 px left of where it rests.\n  ${p.steps}\n  drawn at the end: ${JSON.stringify(end)}\n  on [10, 20] just loaded: ${JSON.stringify(loaded)}`
    ).toEqual(loaded);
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
