import { type TreeStep, treeSteps } from '../../../Services/compiler/treeSteps';
import type { OperationRun } from '../../../Services/debugger/wasm/session';
import type { VisualOperation, VisualTree } from '../../../Services/debugger/wasm/visualSection';

const FOUND_LINE = '} else {';

/** `delete` highlights `} else {` when it finds the node, which C passes without stopping. */
const findOnElse = (steps: TreeStep[], operation: VisualOperation): TreeStep[] => {
  const found = steps.findIndex((step) => step.nodes.some((node) => node.tone === 'lit'));
  if (found === -1) return steps;
  const line = operation.code.split('\n').findIndex((text) => text.trim() === FOUND_LINE) + 1;
  return steps.map((step, i) => (i === found ? { ...step, line } : step));
};

/**
 * The steps the BST page shows for one run of bst.c: treeSteps' general steps,
 * then the page's one special case ("The special case on the BST page" in
 * docs/structs-compiler.md).
 */
export const bstSteps = (
  run: OperationRun,
  operation: VisualOperation,
  tree: VisualTree
): TreeStep[] => {
  const steps = treeSteps(run, operation, tree);
  return operation.function === 'delete' ? findOnElse(steps, operation) : steps;
};
