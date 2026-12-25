import { expect } from 'vitest';
import GraphicalBST from '@/visualiser-src/binary-search-tree-visualiser/data-structure/GraphicalBST';
import type AnimationProducer from '@/visualiser-src/common/AnimationProducer';
import { type CanvasTarget, withCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { DataStructure } from '@/visualiser-src/common/typedefs';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';
import {
  COMPILED,
  type CompareOptions,
  compareControllers,
  compareTimelines,
  compareTrees,
  describeOp,
  drawingDifferences,
  drawingOf,
  loadedTree,
  onPage,
  type Op,
  PAGE,
  pausedController,
  settleLoad,
} from './bstStepParity';
import type HandWrittenBST from './handWrittenBst/HandWrittenBST';

// Step 3's side-by-side tests ("The BST page on bst.c" in
// docs/structs-compiler.md): the page as it is, GraphicalBST running bst.c,
// drawing into COMPILED, against the hand-written BST it replaced
// (./handWrittenBst), drawing into PAGE, both through the public methods the
// page calls. Built on 2b's comparison (bstStepParity.ts): everything visible,
// the step times, the highlighted line, the stage's bounds and an insert's
// counters, all through each animation.

/** A GraphicalBST on `target` (COMPILED unless given), loaded with `data` as the page loads it, at rest. */
export const loadedBst = (data: number[], target: CanvasTarget = COMPILED) => {
  const bst = withCanvasTarget(target, () => {
    const tree = new GraphicalBST();
    tree.load([...data]);
    return tree;
  });
  settleLoad(target);
  return bst;
};

/** The hand-written BST on PAGE and GraphicalBST on COMPILED, each loaded with `data`. */
export const loadedPair = (data: number[]) => ({
  page: loadedTree(PAGE, data),
  bst: loadedBst(data),
});

const OPERATIONS: Record<string, (bst: GraphicalBST, args: number[]) => AnimationProducer> = {
  insert: (bst, [value]) => bst.insert(value),
  delete: (bst, [value]) => bst.delete(value),
  rotateLeft: (bst, [value]) => bst.rotateLeft(value),
  rotateRight: (bst, [value]) => bst.rotateRight(value),
  inorderTraversal: (bst) => bst.inorderTraversal(),
  preorderTraversal: (bst) => bst.preorderTraversal(),
  postorderTraversal: (bst) => bst.postorderTraversal(),
};

/** Runs `op` on GraphicalBST, drawing on `target` (COMPILED unless given). */
export const onBst = (bst: GraphicalBST, op: Op, target: CanvasTarget = COMPILED) =>
  withCanvasTarget(target, () => OPERATIONS[op.command](bst, op.args));

const codeShown = (target: CanvasTarget) =>
  [...document.querySelector(target.code)!.querySelectorAll('text')]
    .map((text) => text.textContent)
    .join('\n');

/** A change the compiled page makes to the hand-written page's code, and what it is, for messages. */
export type CodeChange = { change: (code: string) => string; what: string };

const UNCHANGED: CodeChange = { change: (code) => code, what: '' };

/**
 * The code each producer shows, as its `code` and as the code canvas draws
 * it, against the hand-written page's with `change` made to it.
 */
export const compareCode = (
  label: string,
  page: AnimationProducer,
  compiled: AnimationProducer,
  { change, what }: CodeChange = UNCHANGED
) => {
  const changed = what ? `, ${what}` : '';
  expect(
    compiled.code,
    `${label}: the producer's code, against the hand-written page's${changed}`
  ).toBe(change(page.code));
  expect(
    codeShown(COMPILED),
    `${label}: the code canvas's lines, against the hand-written page's${changed}`
  ).toBe(change(codeShown(PAGE)));
};

/** Both drawings at rest, the same. */
export const compareAtRest = (label: string) => {
  const want = drawingOf(PAGE);
  expect(
    drawingDifferences(want, drawingOf(COMPILED)),
    `${label}: the drawing at rest, GraphicalBST's against the hand-written page's (${want.length} things visible on the page)`
  ).toEqual([]);
};

export type Pair = { page: HandWrittenBST; bst: GraphicalBST };

/**
 * How many things the hand-written page shows at rest, and how many a tree of
 * its size should: a circle and a label per node, and an edge and its
 * arrowhead per link. A test checks them equal, so a comparison where both
 * sides matched by showing nothing fails.
 */
export type AtRest = { visible: number; expected: number };

export const atRest = (page: HandWrittenBST): AtRest => {
  const nodes = page.data.length;
  return { visible: drawingOf(PAGE).length, expected: nodes === 0 ? 0 : 4 * nodes - 2 };
};

/**
 * Runs `op` on both and compares the producers all through their animation,
 * the code shown, and the trees and data afterwards.
 */
export const compareOperation = (
  label: string,
  { page, bst }: Pair,
  op: Op,
  options: Partial<CompareOptions> = {}
) => {
  const before = page.data;
  const context = `${label}: ${describeOp(op)} on the tree with preorder [${before}]`;
  expect(bst.data, `${context}: GraphicalBST.data before it, against the page's`).toEqual(before);
  const pageProducer = onPage(page, op);
  const producer = onBst(bst, op);
  compareCode(context, pageProducer, producer);
  compareTimelines(
    context,
    `GraphicalBST.${describeOp(op)} on a tree loaded with [${before}]`,
    pageProducer,
    producer,
    { counted: op.command === 'insert', ...options }
  );
  compareTrees(context, page.root, bst.root, 'GraphicalBST.root after it');
  expect(bst.data, `${context}: GraphicalBST.data after it, against the page's`).toEqual(page.data);
  return atRest(page);
};

/** Loads `data` on both and runs `ops` one after another on the same two trees. */
export const compareOperations = (label: string, data: number[], ops: Op[]) => {
  const pair = loadedPair(data);
  ops.forEach((op, i) =>
    compareOperation(`${label}, operation ${i + 1} of ${ops.length}`, pair, op)
  );
  compareAtRest(`${label}, after ${ops.map(describeOp).join(', ')} on [${data}]`);
  return { ...pair, atRest: atRest(pair.page) };
};

/** insertAll(values) on both, onto trees loaded with `data`. */
export const compareInsertAll = (label: string, data: number[], values: number[]) => {
  const pair = loadedPair(data);
  const context = `${label}: insertAll([${values}]) on [${data}]`;
  const pageProducer = withCanvasTarget(PAGE, () => pair.page.insertAll([...values]));
  const producer = withCanvasTarget(COMPILED, () => pair.bst.insertAll([...values]));
  compareCode(context, pageProducer, producer);
  compareTimelines(
    context,
    `GraphicalBST.insertAll([${values}]) on [${data}]`,
    pageProducer,
    producer,
    {
      counted: true,
    }
  );
  compareTrees(context, pair.page.root, pair.bst.root, 'GraphicalBST.root after it');
  compareAtRest(context);
  return { ...pair, atRest: atRest(pair.page) };
};

/** The BST page's controller on COMPILED, with `data` loaded and at rest. */
export const loadedController = (data: number[]) => {
  const controller = withCanvasTarget(COMPILED, () => {
    const made = new VisualiserController(DataStructure.BINARY_SEARCH_TREE);
    made.loadData([...data]);
    return made;
  });
  settleLoad(COMPILED);
  return controller;
};

/**
 * `op` through VisualiserController.doOperation, as the page's Run button
 * does, against the hand-written BST's producer played on its own controller.
 */
export const compareDoOperation = (
  label: string,
  page: HandWrittenBST,
  controller: VisualiserController,
  op: Op
) => {
  const before = page.data;
  const context = `${label}: doOperation('${op.command}', ${op.args.map((a) => `'${a}'`).join(', ') || 'no arguments'}) on the tree with preorder [${before}]`;
  const pageProducer = onPage(page, op);
  const error = withCanvasTarget(COMPILED, () =>
    controller.doOperation(op.command, () => {}, ...op.args.map(String))
  );
  expect(error, `${context}: what doOperation returns, '' when it runs`).toBe('');
  controller.pause();
  controller.seekTime(0);
  expect(controller.code, `${context}: controller.code, against the page's producer`).toBe(
    pageProducer.code
  );
  compareControllers(
    context,
    `doOperation('${op.command}', ...) on GraphicalBST with preorder [${before}]`,
    { controller: pausedController(pageProducer), producer: pageProducer },
    { controller },
    { counted: op.command === 'insert' }
  );
  expect(controller.data, `${context}: controller.data after it, against the page's`).toEqual(
    page.data
  );
  return atRest(page);
};
