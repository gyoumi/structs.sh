import { type ListStep, listSteps } from '../../../Services/compiler/listSteps';
import type { OperationRun } from '../../../Services/debugger/wasm/session';
import type { VisualList, VisualOperation } from '../../../Services/debugger/wasm/visualSection';

/** Special case 1: deleting the first node, before `prev` is ever placed, leaves it plain. */
const deleteFirst = (steps: ListStep[]): ListStep[] => {
  if (steps.some(({ pointers }) => pointers.length > 1)) return steps;
  return steps.map((step) => ({
    ...step,
    nodes: step.nodes.map((node) => ({ ...node, tone: 'plain' })),
  }));
};

/** Special case 2: searching an empty list plays nothing. */
const searchEmpty = (steps: ListStep[]): ListStep[] => (steps.length === 1 ? [] : steps);

/**
 * The steps today's linked list page shows for one run of linked_list.c:
 * listSteps' general steps, then the page's special cases, numbered as in
 * "Special cases on the linked list page" in docs/structs-compiler.md.
 */
export const linkedListSteps = (
  run: OperationRun,
  operation: VisualOperation,
  list: VisualList
): ListStep[] => {
  const steps = listSteps(run, operation, list);
  switch (operation.function) {
    case 'delete':
      return deleteFirst(steps);
    case 'search':
      return searchEmpty(steps);
    default:
      return steps;
  }
};
