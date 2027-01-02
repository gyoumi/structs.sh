import { type TreeStep, treeSteps } from '../../../Services/compiler/treeSteps';
import type { OperationRun } from '../../../Services/debugger/wasm/session';
import type { VisualOperation, VisualTree } from '../../../Services/debugger/wasm/visualSection';

export type AvlOperation =
  | 'insert'
  | 'delete'
  | 'inorder_traversal'
  | 'preorder_traversal'
  | 'postorder_traversal';

/** The operation's lines from 1, by their text. */
const linesOf = (operation: VisualOperation) => {
  const texts = operation.code.split('\n').map((text) => text.trim());
  return (text: string) => texts.indexOf(text) + 1;
};

/** `delete` highlights `} else {` when it finds a node, which C passes without stopping. */
const findOnElse = (steps: TreeStep[], operation: VisualOperation): TreeStep[] => {
  const line = linesOf(operation);
  const cases = [
    line('struct node *temp = node->right;'),
    line('} else if (node->right == NULL) {'),
    line('struct node *temp = node->left;'),
  ];
  return steps.map((step) =>
    cases.includes(step.line) ? { ...step, line: line('} else {') } : step
  );
};

/**
 * The steps the AVL page shows for one run of avl.c: treeSteps' general steps,
 * then the page's one special case ("The special case on the AVL page" in
 * docs/structs-compiler.md).
 */
export const avlSteps = (
  run: OperationRun,
  operation: VisualOperation,
  tree: VisualTree
): TreeStep[] => {
  const steps = treeSteps(run, operation, tree);
  return operation.function === 'delete' ? findOnElse(steps, operation) : steps;
};
