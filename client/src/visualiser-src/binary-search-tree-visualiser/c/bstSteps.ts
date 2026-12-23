import { type TreeStep, treeSteps } from '../../../Services/compiler/treeSteps';
import type { OperationRun } from '../../../Services/debugger/wasm/session';
import type { VisualOperation, VisualTree } from '../../../Services/debugger/wasm/visualSection';

/** A step as the BST page shows it. It highlights no line when `line` is null. */
export type BstStep = Omit<TreeStep, 'line'> & { line: number | null };

const FOUND_LINE = '} else {';

const hasTone = (tone: 'lit' | 'red') => (step: BstStep) =>
  step.nodes.some((node) => node.tone === tone);

const withLine = (steps: BstStep[], index: number, line: number | null) =>
  steps.map((step, i) => (i === index ? { ...step, line } : step));

/** Special case 1: `delete` highlights `} else {` when it finds the node. */
const findOnElse = (steps: BstStep[], operation: VisualOperation): BstStep[] => {
  const found = steps.findIndex(hasTone('lit'));
  if (found === -1) return steps;
  const line = operation.code.split('\n').findIndex((text) => text.trim() === FOUND_LINE) + 1;
  return withLine(steps, found, line);
};

/**
 * Special cases 2 and 3: inserting a value already there keeps the line that
 * walked to its node, or none at the root, and shows the end twice.
 */
const insertDuplicate = (steps: BstStep[]): BstStep[] => {
  const duplicate = steps.findIndex(hasTone('red'));
  if (duplicate === -1) return steps;
  const walkedFrom = steps[duplicate - 1]?.line ?? null;
  return [...withLine(steps, duplicate, walkedFrom), ...steps.slice(-1)];
};

/**
 * The steps today's BST page shows for one run of bst.c: treeSteps' general
 * steps, then the page's special cases, numbered as in "Special cases on the
 * BST page" in docs/structs-compiler.md.
 */
export const bstSteps = (
  run: OperationRun,
  operation: VisualOperation,
  tree: VisualTree
): BstStep[] => {
  const steps = treeSteps(run, operation, tree);
  switch (operation.function) {
    case 'delete':
      return findOnElse(steps, operation);
    case 'insert':
      return insertDuplicate(steps);
    default:
      return steps;
  }
};
