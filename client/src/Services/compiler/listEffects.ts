import type { Step } from '../debugger/wasm/recorder';
import type { VisualList } from '../debugger/wasm/visualSection';
import { headOf, type ListNode, listNodeAt, readList } from './listShape';
import { asKey } from './treeShape';

/** One line of the operation's function, as it runs. */
export type ListStop = {
  /** The line of the operation's `code`, from 1. */
  line: number;
  /** That line's text, trimmed, without comments or what its strings say. */
  text: string;
  step: Step;
  /** The state once the line has run, helpers it called included. */
  after: Step;
};

/** What a stop's line does that the page shows, one for each rule. */
export type ListEffect =
  | { does: 'add'; node: ListNode }
  | { does: 'point'; name: string; key: string }
  | { does: 'compare'; key: string; tone: 'lit' | 'red' }
  | { does: 'moveHead'; to: string | null }
  | { does: 'relink'; from: string; to: string | null }
  | { does: 'free'; key: string };

export type ListContext = {
  list: VisualList;
  root: string | null;
  /** The operation's first argument, if it has one. */
  wanted: number | null;
  /** The nodes that were in the list before the operation, and aren't freed yet. */
  wereInList: ReadonlySet<string>;
};

/** Rules 1, 4 and 5: creates a node or links one in, changes a link, frees a node. */
const changesHeap = ({ step, after }: ListStop, { list, root }: ListContext): ListEffect[] => {
  const effects: ListEffect[] = [];
  Object.keys(after.heap).forEach((key) => {
    const node = listNodeAt(after.heap, list, key);
    if (node === null || after.heap[key] === step.heap[key]) return;
    const old = listNodeAt(step.heap, list, key);
    if (old === null) effects.push({ does: 'add', node });
    else if (old.next !== node.next) effects.push({ does: 'relink', from: key, to: node.next });
  });
  const head = headOf(after.heap, list, root);
  if (head !== headOf(step.heap, list, root)) effects.push({ does: 'moveHead', to: head });
  if (effects.length > 0) {
    readList(after.heap, list, root).nodes.forEach((node) => effects.push({ does: 'add', node }));
  }
  Object.keys(step.heap).forEach((key) => {
    if (listNodeAt(step.heap, list, key) !== null && listNodeAt(after.heap, list, key) === null) {
      effects.push({ does: 'free', key });
    }
  });
  return effects;
};

/** Rule 2: points a variable at a node that was in the list before. */
const points = ({ step, after }: ListStop, { wereInList }: ListContext): ListEffect[] =>
  Object.entries(after.variables).flatMap(([name, { value }]): ListEffect[] => {
    const key = asKey(value);
    if (key === null || key === asKey(step.variables[name]?.value)) return [];
    return wereInList.has(key) ? [{ does: 'point', name, key }] : [];
  });

/** Rule 3: compares a node's value. */
const compares = ({ step, text }: ListStop, { list, wanted }: ListContext): ListEffect[] => {
  const namesValue = new RegExp(`(?:->|\\.)\\s*${list.value}\\b`).test(text);
  if (!namesValue || wanted === null) return [];
  return step.reads.flatMap((key): ListEffect[] => {
    const node = listNodeAt(step.heap, list, key);
    if (node === null) return [];
    return [{ does: 'compare', key, tone: node.value === wanted ? 'lit' : 'red' }];
  });
};

export const effectsOf = (stop: ListStop, context: ListContext): ListEffect[] => [
  ...changesHeap(stop, context),
  ...points(stop, context),
  ...compares(stop, context),
];
