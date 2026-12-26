import { type DrawnNode, type TreeStep, treeSteps } from '../../../Services/compiler/treeSteps';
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
  return (text: string, after = 0) => texts.indexOf(text, after) + 1;
};

const nodeIn = (step: TreeStep, key: string) => step.nodes.find((node) => node.key === key);

const withTone = (step: TreeStep, key: string, tone: DrawnNode['tone']): TreeStep => ({
  ...step,
  nodes: step.nodes.map((node) => (node.key === key ? { ...node, tone } : node)),
});

const isAtRest = (step: TreeStep) =>
  step.nodes.every((node) => node.tone === 'plain') && step.edges.every((edge) => !edge.lit);

/** The new node turns plain in a step of its own, straight after it appears. */
const settleNewNode = (steps: TreeStep[]): TreeStep[] => {
  const at = steps.findIndex(
    (step, index) => index > 0 && step.nodes.length > steps[index - 1].nodes.length
  );
  if (at === -1) return steps;
  const created = steps[at].nodes.find((node) => !nodeIn(steps[at - 1], node.key))!;
  const settled = steps.slice(at).map((step) => withTone(step, created.key, 'plain'));
  // The last step only turned the new node plain, so now it changes nothing.
  if (isAtRest(settled[settled.length - 2])) settled.pop();
  return [...steps.slice(0, at + 1), ...settled];
};

/** A balanced node on the way back up lights on `} else {`, before `return node;` turns it plain. */
const lightBalancedNodes = (steps: TreeStep[], operation: VisualOperation): TreeStep[] => {
  const line = linesOf(operation);
  const balanced = line('} else {');
  const leaves = line('return node;', balanced);
  return steps.flatMap((step, index) => {
    const before = steps[index - 1];
    if (step.line !== leaves || before === undefined) return [step];
    const left = step.nodes.find(
      (node) => node.tone === 'plain' && nodeIn(before, node.key)?.tone !== 'plain'
    );
    return left === undefined
      ? [step]
      : [{ ...withTone(before, left.key, 'lit'), line: balanced }, step];
  });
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

/** How a delete ends. */
const endDelete = (steps: TreeStep[], operation: VisualOperation): TreeStep[] => {
  const line = linesOf(operation);
  const last = steps.at(-1);
  const before = steps.at(-2);
  if (last === undefined || before === undefined) return steps;
  if (last.nodes.length === steps[0].nodes.length && last.line === line('return node;')) {
    // The value isn't there: a step for each node on the way back up, though nothing changes.
    const passed = before.nodes.filter((node) => node.tone !== 'plain');
    const back = line('return node;', last.line);
    return [...steps, ...passed.map(() => ({ ...last, line: back }))];
  }
  // Emptying the tree ends on `free(node);`.
  if (last.nodes.length === 0) return steps.slice(0, -1);
  // The tree closes up in a step of its own, even if nothing has to move.
  return isAtRest(before)
    ? [...steps.slice(0, -1), { ...last, line: before.line }]
    : [...steps, last];
};

/**
 * The steps the AVL page shows for one run of avl.c: treeSteps' general steps,
 * then the page's special cases ("The special cases on the AVL page" in
 * docs/structs-compiler.md).
 */
export const avlSteps = (
  run: OperationRun,
  operation: VisualOperation,
  tree: VisualTree
): TreeStep[] => {
  const steps = treeSteps(run, operation, tree);
  const name = operation.function as AvlOperation;
  switch (name) {
    case 'insert':
      return lightBalancedNodes(settleNewNode(steps), operation);
    case 'delete':
      return endDelete(findOnElse(steps, operation), operation);
    case 'inorder_traversal':
    case 'preorder_traversal':
    case 'postorder_traversal':
      return steps;
    default:
      throw new Error(`avl.c has no steps for ${name satisfies never}.`);
  }
};
