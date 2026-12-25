import { expect } from 'vitest';
import type AnimationProducer from '@/visualiser-src/common/AnimationProducer';
import { type CanvasTarget, withCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { DataStructure } from '@/visualiser-src/common/typedefs';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';
import type GraphicalLinkedList from '@/visualiser-src/linked-list-visualiser/data-structure/GraphicalLinkedList';
import { describeListOp, type ListOp } from '@/Services/compiler/__tests__/listStepsTestKit';
import { type CodeChange, compareCode } from './bstPageParity';
import {
  COMPILED,
  compareControllers,
  compareTimelines,
  drawingDifferences,
  PAGE,
  pausedController,
  settleLoad,
} from './bstStepParity';
import type HandWrittenLinkedList from './handWrittenList/HandWrittenLinkedList';
import {
  atRest,
  compareLists,
  listDrawingOf,
  loadedList,
  loadedPage,
  onPage,
} from './listStepParity';
import { LIST_OPTIONS } from './listStepRuns';

// Step 5d's side-by-side tests ("The linked list page on linked_list.c" in
// docs/structs-compiler.md): the page as it is, GraphicalLinkedList running
// linked_list.c, drawing into COMPILED, against the hand-written list it
// replaced (./handWrittenList), drawing into PAGE, both through the public
// methods the page calls. Built on 5c's comparison (listStepParity.ts):
// everything visible, the step times, the highlighted line, the stage's
// bounds and focus, all through each animation.

/** The hand-written page on PAGE and GraphicalLinkedList on COMPILED, each loaded with `data`. */
export const loadedListPair = (data: number[]) => ({
  page: loadedPage(data),
  list: loadedList(COMPILED, data),
});

export type ListPair = { page: HandWrittenLinkedList; list: GraphicalLinkedList };

const OPERATIONS: Record<string, (list: GraphicalLinkedList, args: number[]) => AnimationProducer> =
  {
    prepend: (list, [value]) => list.prepend(value),
    append: (list, [value]) => list.append(value),
    insert: (list, [value, index]) => list.insert(value, index),
    search: (list, [value]) => list.search(value),
    delete: (list, [index]) => list.delete(index),
  };

/** Runs `op` on GraphicalLinkedList, drawing on `target` (COMPILED unless given). */
export const onList = (list: GraphicalLinkedList, op: ListOp, target: CanvasTarget = COMPILED) =>
  withCanvasTarget(target, () => OPERATIONS[op.command](list, op.args));

/**
 * Special case 3: append's last line gains the semicolon the page's code
 * didn't have. Made to all code compared, since a delete out of range leaves
 * the last operation's code on the code canvas.
 */
export const APPEND_SEMICOLON: CodeChange = {
  change: (code) => code.replace(/curr->next = new_tail$/m, 'curr->next = new_tail;'),
  what: "with a semicolon after append's `curr->next = new_tail`",
};

/** Both drawings at rest, the same. */
export const compareListAtRest = (label: string) => {
  const want = listDrawingOf(PAGE);
  expect(
    drawingDifferences(want, listDrawingOf(COMPILED)),
    `${label}: the drawing at rest, GraphicalLinkedList's against the hand-written page's (${want.length} things visible on the page)`
  ).toEqual([]);
};

/**
 * Runs `op` on both and compares the producers all through their animation,
 * the code shown, and the lists and data afterwards. Returns how many things
 * the page shows at rest afterwards, and how many it should.
 */
export const compareListOperation = (
  label: string,
  { page, list }: ListPair,
  op: ListOp,
  every?: number
) => {
  const before = page.data;
  const context = `${label}: ${describeListOp(op)} on [${before}]`;
  expect(list.data, `${context}: GraphicalLinkedList.data before it, against the page's`).toEqual(
    before
  );
  const pageProducer = onPage(page, op);
  const producer = onList(list, op);
  compareCode(context, pageProducer, producer, APPEND_SEMICOLON);
  compareTimelines(
    context,
    `GraphicalLinkedList.${describeListOp(op)} on a list holding [${before}]`,
    pageProducer,
    producer,
    { ...LIST_OPTIONS, every }
  );
  compareLists(context, page, list, 'GraphicalLinkedList once it has played');
  expect(list.data, `${context}: GraphicalLinkedList.data after it, against the page's`).toEqual(
    page.data
  );
  return atRest(page);
};

/** Loads `data` on both and runs `ops` one after another on the same two lists. */
export const compareListOperations = (
  label: string,
  data: number[],
  ops: ListOp[],
  every?: number
) => {
  const pair = loadedListPair(data);
  const rest = [atRest(pair.page)];
  ops.forEach((op, i) =>
    rest.push(
      compareListOperation(`${label}, operation ${i + 1} of ${ops.length}`, pair, op, every)
    )
  );
  compareListAtRest(`${label}, after ${ops.map(describeListOp).join(', ')} on [${data}]`);
  return {
    ...pair,
    visibleAtRest: rest.map((r) => r.visible),
    expectedAtRest: rest.map((r) => r.expected),
  };
};

/** The linked list page's controller on COMPILED, with `data` loaded and at rest. */
export const loadedListController = (data: number[]) => {
  const controller = withCanvasTarget(COMPILED, () => {
    const made = new VisualiserController(DataStructure.LINKED_LISTS);
    made.loadData([...data]);
    return made;
  });
  settleLoad(COMPILED);
  return controller;
};

/**
 * `op` through VisualiserController.doOperation, as the page's Run button
 * does, against the hand-written page's producer played on its own controller.
 */
export const compareListDoOperation = (
  label: string,
  page: HandWrittenLinkedList,
  controller: VisualiserController,
  op: ListOp
) => {
  const before = page.data;
  const context = `${label}: doOperation('${op.command}', ${op.args.map((a) => `'${a}'`).join(', ')}) on [${before}]`;
  expect(controller.data, `${context}: controller.data before it, against the page's`).toEqual(
    before
  );
  const pageProducer = onPage(page, op);
  const error = withCanvasTarget(COMPILED, () =>
    controller.doOperation(op.command, () => {}, ...op.args.map(String))
  );
  expect(error, `${context}: what doOperation returns, '' when it runs`).toBe('');
  controller.pause();
  controller.seekTime(0);
  expect(
    controller.code,
    `${context}: controller.code, against the page's producer, ${APPEND_SEMICOLON.what}`
  ).toBe(APPEND_SEMICOLON.change(pageProducer.code));
  compareControllers(
    context,
    `doOperation('${op.command}', ...) on GraphicalLinkedList holding [${before}]`,
    { controller: pausedController(pageProducer), producer: pageProducer },
    { controller },
    LIST_OPTIONS
  );
  expect(controller.data, `${context}: controller.data after it, against the page's`).toEqual(
    page.data
  );
  return atRest(page);
};
