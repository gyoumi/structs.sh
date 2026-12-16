import { test, expect } from '../support/visualiser-test';
import { WIDE } from '../support/stage-playback';
import { BstPage, checkRun, describeBstRun, step, tree, walk, type BstOperation, type TreeShown } from '../support/bst-runs';
import { bstOf, preorderOf, restingTree, type Bst } from '../support/tree-notation';

/**
 * Rotate left and rotate right on the binary search tree visualiser, stepped one Next step at a time from the
 * start at 5×, comparing the code line and the whole tree after every step (`describeTreeView`'s notation, see
 * tree-notation.ts: `[outline]` an accent outline, `[lit]` filled). Every step was read from today's build, and is
 * checked to draw nothing off today's layout and to keep the tree on screen (`checkRun`).
 *
 * The C shown for rotate left (rotate right mirrors it): 2 `if (value == node->value)`, 3 `new_root =
 * node->right`, 4 `node->right = new_root->left`, 5 `new_root->left = node`, 6 `return new_root`, 7 `else if
 * (value < node->value)`, 8 `node->left = rotate_left(...)`, 9 `else if (value > node->value)`, 10 `node->right =
 * rotate_left(...)`. The walk to the node outlines each node passed (7 or 9) and lights the edge taken (8 or 10);
 * the node lights (2), then its child (3). Line 4 moves the node's edge from its child to the child's inner subtree,
 * or hides it when there is none; line 5 draws the child's edge up to the node, while the child's old edge to the
 * inner subtree stays. Line 6 re-lays out the tree and turns everything plain in one step. Nothing moves until then.
 *
 * A missing value, or a node without the child the rotation needs, shows the code but has no steps.
 */

const left = (value: number): BstOperation => ({ command: 'rotateLeft', args: [value] });
const right = (value: number): BstOperation => ({ command: 'rotateRight', args: [value] });
/** 50 at the root, 30 and 70 under it, 20, 40, 60 and 80 under those. */
const FULL = bstOf([50, 30, 20, 40, 70, 60, 80]);
const AT_REST = restingTree(FULL);

/** Opens `start`, runs `operation`, steps it from the start, and returns the comparisons that check every step against `expected` (`checkRun`). */
const checkRotate = async (bst: BstPage, start: Bst | undefined, operation: BstOperation, after: Bst | undefined, expected: [TreeShown, string][]) => {
  const ctx = describeBstRun(preorderOf(start), operation);
  const steps = await bst.stepThrough(start, operation, expected.length, after, ctx);
  return { steps, ctx, checks: checkRun(steps, expected, ctx) };
};

test.describe('rotate left on the binary search tree', () => {
  test.use({ viewport: WIDE });

  test('at the root, with an inner subtree: 50’s edge moves to 60, 70’s edge reaches up to 50, then 70 becomes the root', async ({ page, visualiser }) => {
    const { checks } = await checkRotate(new BstPage(page, visualiser), FULL, left(50), bstOf([70, 50, 30, 20, 40, 60, 80]), [
      ...walk(AT_REST, [
        [2, { 50: 'lit' }, 'value == node->value: 50 lights'],
        [3, { 70: 'lit' }, 'new_root = node->right: 70 lights'],
      ]),
      [step(4, tree('20@0,2 30@1,1 40@2,2 50[lit]@3,0 60@4,2 70[lit]@5,1 80@6,2', '30→20 30→40 50→30 50→60 70→60 70→80')), 'node->right = new_root->left: 50’s right edge moves from 70 to 60; 70’s edge to 60 stays'],
      [step(5, tree('20@0,2 30@1,1 40@2,2 50[lit]@3,0 60@4,2 70[lit]@5,1 80@6,2', '30→20 30→40 50→30 50→60 70→50 70→80')), 'new_root->left = node: 70’s left edge moves from 60 up to 50'],
      [step(6, restingTree(bstOf([70, 50, 30, 20, 40, 60, 80]))), 'return new_root: the tree re-lays out with 70 at the root, and everything turns plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('at the root, without an inner subtree: 50’s edge to 70 is hidden, then 70’s edge reaches up to 50', async ({ page, visualiser }) => {
    const start = bstOf([50, 30, 70, 80]);
    const { checks } = await checkRotate(new BstPage(page, visualiser), start, left(50), bstOf([70, 50, 30, 80]), [
      ...walk(restingTree(start), [
        [2, { 50: 'lit' }, '50 lights'],
        [3, { 70: 'lit' }, '70 lights'],
      ]),
      [step(4, tree('30@0,1 50[lit]@1,0 70[lit]@2,1 80@3,2', '50→30 70→80')), 'node->right = new_root->left (NULL): 50’s edge to 70 is hidden'],
      [step(5, tree('30@0,1 50[lit]@1,0 70[lit]@2,1 80@3,2', '50→30 70→50 70→80')), 'new_root->left = node: an edge from 70 up to 50 appears'],
      [step(6, restingTree(bstOf([70, 50, 30, 80]))), 'return new_root: 70 moves up to the root, everything plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('at an inner node, without an inner subtree: the walk to 30 is lit, then 40 takes 30’s place', async ({ page, visualiser }) => {
    const { checks } = await checkRotate(new BstPage(page, visualiser), FULL, left(30), bstOf([50, 40, 30, 20, 70, 60, 80]), [
      ...walk(AT_REST, [
        [7, { 50: 'outline' }, '30 < 50: 50 is outlined'],
        [8, { '50→30': 'lit' }, 'node->left = rotate_left(...): the edge to 30 lights'],
        [2, { 30: 'lit' }, '30 lights'],
        [3, { 40: 'lit' }, '40 lights'],
      ]),
      [step(4, tree('20@0,2 30[lit]@1,1 40[lit]@2,2 50[outline]@3,0 60@4,2 70@5,1 80@6,2', '30→20 50→30[lit] 50→70 70→60 70→80')), '30’s edge to 40 is hidden'],
      [step(5, tree('20@0,2 30[lit]@1,1 40[lit]@2,2 50[outline]@3,0 60@4,2 70@5,1 80@6,2', '30→20 40→30 50→30[lit] 50→70 70→60 70→80')), 'an edge from 40 up to 30 appears; 50’s lit edge still reaches 30'],
      [step(6, restingTree(bstOf([50, 40, 30, 20, 70, 60, 80]))), 'return new_root: 40 moves up under 50, 30 and 20 move down, everything plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('at an inner node, with an inner subtree: 30’s edge moves to 35, 40’s edge reaches up to 30, then 40 takes 30’s place', async ({ page, visualiser }) => {
    const start = bstOf([50, 30, 20, 40, 35, 70]);
    const { checks } = await checkRotate(new BstPage(page, visualiser), start, left(30), bstOf([50, 40, 30, 20, 35, 70]), [
      ...walk(restingTree(start), [
        [7, { 50: 'outline' }, '30 < 50: 50 is outlined'],
        [8, { '50→30': 'lit' }, 'the edge to 30 lights'],
        [2, { 30: 'lit' }, '30 lights'],
        [3, { 40: 'lit' }, '40 lights'],
      ]),
      [step(4, tree('20@0,2 30[lit]@1,1 35@2,3 40[lit]@3,2 50[outline]@4,0 70@5,1', '30→20 30→35 40→35 50→30[lit] 50→70')), '30’s right edge moves from 40 to 35; 40’s edge to 35 stays'],
      [step(5, tree('20@0,2 30[lit]@1,1 35@2,3 40[lit]@3,2 50[outline]@4,0 70@5,1', '30→20 30→35 40→30 50→30[lit] 50→70')), '40’s left edge moves from 35 up to 30'],
      [step(6, restingTree(bstOf([50, 40, 30, 20, 35, 70]))), 'return new_root: the tree re-lays out with 40 under 50, everything plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });
});

test.describe('rotate right on the binary search tree', () => {
  test.use({ viewport: WIDE });

  test('at the root, with an inner subtree: 50’s edge moves to 40, 30’s edge reaches up to 50, then 30 becomes the root', async ({ page, visualiser }) => {
    const { checks } = await checkRotate(new BstPage(page, visualiser), FULL, right(50), bstOf([30, 20, 50, 40, 70, 60, 80]), [
      ...walk(AT_REST, [
        [2, { 50: 'lit' }, '50 lights'],
        [3, { 30: 'lit' }, 'new_root = node->left: 30 lights'],
      ]),
      [step(4, tree('20@0,2 30[lit]@1,1 40@2,2 50[lit]@3,0 60@4,2 70@5,1 80@6,2', '30→20 30→40 50→40 50→70 70→60 70→80')), 'node->left = new_root->right: 50’s left edge moves from 30 to 40; 30’s edge to 40 stays'],
      [step(5, tree('20@0,2 30[lit]@1,1 40@2,2 50[lit]@3,0 60@4,2 70@5,1 80@6,2', '30→20 30→50 50→40 50→70 70→60 70→80')), 'new_root->right = node: 30’s right edge moves from 40 up to 50'],
      [step(6, restingTree(bstOf([30, 20, 50, 40, 70, 60, 80]))), 'return new_root: the tree re-lays out with 30 at the root, everything plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('at the root, without an inner subtree: 50’s edge to 30 is hidden, then 30’s edge reaches up to 50', async ({ page, visualiser }) => {
    const start = bstOf([50, 30, 70, 20]);
    const { checks } = await checkRotate(new BstPage(page, visualiser), start, right(50), bstOf([30, 20, 50, 70]), [
      ...walk(restingTree(start), [
        [2, { 50: 'lit' }, '50 lights'],
        [3, { 30: 'lit' }, '30 lights'],
      ]),
      [step(4, tree('20@0,2 30[lit]@1,1 50[lit]@2,0 70@3,1', '30→20 50→70')), 'node->left = new_root->right (NULL): 50’s edge to 30 is hidden'],
      [step(5, tree('20@0,2 30[lit]@1,1 50[lit]@2,0 70@3,1', '30→20 30→50 50→70')), 'new_root->right = node: an edge from 30 up to 50 appears'],
      [step(6, restingTree(bstOf([30, 20, 50, 70]))), 'return new_root: 30 moves up to the root, everything plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('at an inner node, without an inner subtree: the walk to 70 is lit, then 60 takes 70’s place', async ({ page, visualiser }) => {
    const { checks } = await checkRotate(new BstPage(page, visualiser), FULL, right(70), bstOf([50, 30, 20, 40, 60, 70, 80]), [
      ...walk(AT_REST, [
        [9, { 50: 'outline' }, '70 > 50: 50 is outlined'],
        [10, { '50→70': 'lit' }, 'node->right = rotate_right(...): the edge to 70 lights'],
        [2, { 70: 'lit' }, '70 lights'],
        [3, { 60: 'lit' }, '60 lights'],
      ]),
      [step(4, tree('20@0,2 30@1,1 40@2,2 50[outline]@3,0 60[lit]@4,2 70[lit]@5,1 80@6,2', '30→20 30→40 50→30 50→70[lit] 70→80')), '70’s edge to 60 is hidden'],
      [step(5, tree('20@0,2 30@1,1 40@2,2 50[outline]@3,0 60[lit]@4,2 70[lit]@5,1 80@6,2', '30→20 30→40 50→30 50→70[lit] 60→70 70→80')), 'an edge from 60 up to 70 appears'],
      [step(6, restingTree(bstOf([50, 30, 20, 40, 60, 70, 80]))), 'return new_root: 60 moves up under 50, 70 and 80 move down, everything plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });

  test('at an inner node, with an inner subtree: 70’s edge moves to 65, 60’s edge reaches up to 70, then 60 takes 70’s place', async ({ page, visualiser }) => {
    const start = bstOf([50, 30, 70, 60, 65, 80]);
    const { checks } = await checkRotate(new BstPage(page, visualiser), start, right(70), bstOf([50, 30, 60, 70, 65, 80]), [
      ...walk(restingTree(start), [
        [9, { 50: 'outline' }, '70 > 50: 50 is outlined'],
        [10, { '50→70': 'lit' }, 'the edge to 70 lights'],
        [2, { 70: 'lit' }, '70 lights'],
        [3, { 60: 'lit' }, '60 lights'],
      ]),
      [step(4, tree('30@0,1 50[outline]@1,0 60[lit]@2,2 65@3,3 70[lit]@4,1 80@5,2', '50→30 50→70[lit] 60→65 70→65 70→80')), '70’s left edge moves from 60 to 65; 60’s edge to 65 stays'],
      [step(5, tree('30@0,1 50[outline]@1,0 60[lit]@2,2 65@3,3 70[lit]@4,1 80@5,2', '50→30 50→70[lit] 60→70 70→65 70→80')), '60’s right edge moves from 65 up to 70'],
      [step(6, restingTree(bstOf([50, 30, 60, 70, 65, 80]))), 'return new_root: the tree re-lays out with 60 under 50, everything plain'],
    ]);
    for (const { actual, expected: want, message } of checks) expect(actual, message).toEqual(want);
  });
});

test.describe('a rotation that can’t be done', () => {
  test.use({ viewport: WIDE });

  const cases: [string, Bst | undefined, BstOperation, string][] = [
    ['rotate left on a missing value', FULL, left(45), 'struct node *rotate_left(struct node *node, int value) {'],
    ['rotate right on a missing value', FULL, right(45), 'struct node *rotate_right(struce node *node, int value) {'],
    ['rotate left on a leaf', FULL, left(20), 'struct node *rotate_left(struct node *node, int value) {'],
    ['rotate right on a leaf', FULL, right(80), 'struct node *rotate_right(struce node *node, int value) {'],
    ['rotate left on a node with only a left child', bstOf([50, 30, 20]), left(30), 'struct node *rotate_left(struct node *node, int value) {'],
    ['rotate right on a node with only a right child', bstOf([50, 30, 70, 80]), right(70), 'struct node *rotate_right(struce node *node, int value) {'],
  ];
  for (const [name, start, operation, firstLine] of cases) {
    test(`${name} shows its code but has no steps, and changes nothing`, async ({ page, visualiser }) => {
      const ctx = describeBstRun(preorderOf(start), operation);
      const code = await new BstPage(page, visualiser).runWithoutSteps(start, operation, ctx);
      expect({ lines: code.length, first: code[0] }, `${ctx}: the code panel shows the 13 lines of the rotation's C`).toEqual({ lines: 13, first: firstLine });
    });
  }
});
