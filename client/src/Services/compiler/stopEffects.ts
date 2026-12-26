import type { VisualTree } from '../debugger/wasm/visualSection';
import { finds } from './findsNode';
import { type HeapChange, heapChange, type Link } from './heapChange';
import { type Call, isReturningLine, settledStep, type Stop } from './runCalls';
import {
  asKey,
  isTreeNode,
  layOut,
  linkOf,
  readNodes,
  type Side,
  SIDES,
  type TreeShape,
  wholeTree,
} from './treeShape';
import { wayBackUp, type WayBackUpEffect } from './wayBackUp';

/** Part of the tree changes shape at once. `top` is the highest node that moved. */
type Move = { does: 'rearrange'; tree: TreeShape; top: string };

/** What a stop's line does that the page shows, one for each rule. */
export type Effect =
  | { does: 'enter'; key: string; tone: 'outline' | 'lit' | 'red' }
  | { does: 'print'; key: string }
  | { does: 'pickOut'; key: string }
  | { does: 'walk'; from: string; side: Side; end: 'node' | 'missing' }
  | { does: 'walkToNothing' }
  /** `tree` is the tree the new nodes are now part of, or null if they aren't yet. */
  | { does: 'create'; keys: string[]; tree: TreeShape | null }
  /** `nodes` are the nodes once the call has returned, to see what takes a freed one's place. */
  | { does: 'free'; keys: string[]; nodes: TreeShape['nodes'] }
  | { does: 'relink'; links: Link[] }
  | Move
  | { does: 'setValue'; key: string; value: number }
  | WayBackUpEffect;

export type OperationContext = {
  tree: VisualTree;
  /** The name of the operation's first argument, if it has one. */
  argument: string | null;
  /** Whether the tree is the same after the operation as before it. */
  unchanged: boolean;
};

const recursesOrReturns = (stop: Stop) => stop.callee !== null || isReturningLine(stop);

/**
 * Whether a later line of the stop's call, before the call recurses or
 * returns, changes the node's links.
 */
const relinkedLaterBy = (stops: Stop[], changes: HeapChange[]) => {
  const lastRelinkIn = new Map<Stop, Map<string, number>>();
  const open = new Map<Call, Map<string, number>>();
  stops.forEach((stop) => {
    if (recursesOrReturns(stop)) {
      open.delete(stop.call);
      return;
    }
    const lastRelink = open.get(stop.call) ?? new Map<string, number>();
    open.set(stop.call, lastRelink);
    lastRelinkIn.set(stop, lastRelink);
    changes[stop.order].links.forEach(({ from }) => lastRelink.set(from, stop.order));
  });
  return (stop: Stop, node: string) => (lastRelinkIn.get(stop)?.get(node) ?? -1) > stop.order;
};

/** Rule 1: enters a node. */
const enters = (stop: Stop, context: OperationContext): Effect[] => {
  const { node, stops } = stop.call;
  if (node === null || stops[0] !== stop) return [];
  const value = stop.step.heap[node]?.value[context.tree.value]?.value;
  const wanted = context.argument === null ? null : stop.step.variables[context.argument]?.value;
  if (typeof wanted !== 'number' || value !== wanted) {
    return [{ does: 'enter', key: node, tone: 'outline' }];
  }
  return [{ does: 'enter', key: node, tone: context.unchanged ? 'red' : 'lit' }];
};

/** Rule 2: prints. */
const prints = (stop: Stop): Effect[] =>
  stop.output !== '' && stop.call.node !== null ? [{ does: 'print', key: stop.call.node }] : [];

/** Rule 3: picks out a node to move. */
const picksToMove = (
  stop: Stop,
  context: OperationContext,
  relinkedLater: (stop: Stop, node: string) => boolean
): Effect[] => {
  const { step, after, callee, call } = stop;
  if (callee !== null) return [];
  return Object.entries(after.variables).flatMap(([name, { value }]): Effect[] => {
    const key = asKey(value);
    const given =
      key !== null &&
      key !== asKey(step.variables[name]?.value) &&
      key !== call.node &&
      isTreeNode(after.heap[key], context.tree);
    return given && relinkedLater(stop, key) ? [{ does: 'pickOut', key }] : [];
  });
};

/** Rule 4, walks to a child: whether a line does, and whether that gives a step. */
type Walk = { to: 'noChild' } | { to: 'child'; effect: Effect } | { to: 'childUnshown' };

const walks = (stop: Stop, context: OperationContext): Walk => {
  const { call, callee, step } = stop;
  const parent = call.node === null ? undefined : step.heap[call.node];
  if (callee === null || parent === undefined || !isTreeNode(parent, context.tree)) {
    return { to: 'noChild' };
  }
  const from = parent.addr;
  if (callee.node !== null) {
    const side = SIDES.find((each) => linkOf(parent, context.tree, each) === callee.node);
    return side === undefined
      ? { to: 'noChild' }
      : { to: 'child', effect: { does: 'walk', from, side, end: 'node' } };
  }
  const missing = SIDES.filter((side) => linkOf(parent, context.tree, side) === null);
  if (missing.length === 0) return { to: 'noChild' };
  const parentAfter = callee.returnedTo.heap[from];
  const filled = missing.find(
    (side) =>
      isTreeNode(parentAfter, context.tree) && linkOf(parentAfter, context.tree, side) !== null
  );
  if (filled !== undefined) {
    return { to: 'child', effect: { does: 'walk', from, side: filled, end: 'missing' } };
  }
  if (callee.stops.some(isReturningLine)) return { to: 'childUnshown' };
  return { to: 'child', effect: { does: 'walkToNothing' } };
};

const walkEffects = (walk: Walk): Effect[] => {
  switch (walk.to) {
    case 'child':
      return [walk.effect];
    case 'noChild':
    case 'childUnshown':
      return [];
    default:
      return walk satisfies never;
  }
};

/** The nodes whose links the line's helpers change. */
const relinkedByHelpers = ({ helpers }: Stop, tree: VisualTree) => {
  const first = helpers[0];
  const last = helpers.at(-1);
  if (first === undefined || last === undefined) return [];
  return heapChange(first.heap, last.heap, tree).links.map(({ from }) => from);
};

/** The move a line makes, through a helper that relinks and leaves one whole tree, or null. */
const moveOf = (stop: Stop, { links }: HeapChange, tree: VisualTree): Move | null => {
  const moved = links.length > 0 ? relinkedByHelpers(stop, tree) : [];
  const whole = moved.length > 0 ? wholeTree(settledStep(stop).heap, tree) : null;
  if (whole === null) return null;
  const places = layOut(whole);
  const depthOf = (key: string) => places.get(key)?.depth ?? Infinity;
  const top = moved.reduce((highest, key) => (depthOf(key) < depthOf(highest) ? key : highest));
  return { does: 'rearrange', tree: whole, top };
};

/** Rule 7: changes links, in one move or one by one. */
const relinks = (links: Link[], move: Move | null): Effect[] => {
  if (move !== null) return [move];
  return links.length > 0 ? [{ does: 'relink', links }] : [];
};

/** Rules 5 to 8: creates a node, frees a node, changes links, changes a value. */
const changesHeap = (
  stop: Stop,
  { created, freed, links, values }: HeapChange,
  move: Move | null,
  tree: VisualTree
): Effect[] => [
  ...(created.length > 0
    ? [
        {
          does: 'create' as const,
          keys: created,
          tree: wholeTree(settledStep(stop).heap, tree),
        },
      ]
    : []),
  ...(freed.length > 0
    ? [{ does: 'free' as const, keys: freed, nodes: readNodes(stop.call.returnedTo.heap, tree) }]
    : []),
  ...relinks(links, move),
  ...values.map((change): Effect => ({ does: 'setValue', ...change })),
];

/**
 * What a stop's line does: draws steps, does one of the rules without a step
 * (so it doesn't move the latest step's line), or does none of them.
 */
export type StopOutcome =
  /** The effects of each step. */
  { gives: 'steps'; steps: Effect[][] } | { gives: 'noStep' } | { gives: 'nothing' };

/** What each stop's line does, by the stop's order. */
export const stopOutcomes = (stops: Stop[], context: OperationContext): StopOutcome[] => {
  const { tree } = context;
  const changes = stops.map(({ step, after }) => heapChange(step.heap, after.heap, tree));
  const moves = stops.map((stop) => moveOf(stop, changes[stop.order], tree));
  const relinkedLater = relinkedLaterBy(stops, changes);
  return stops.map((stop): StopOutcome => {
    const walk = walks(stop, context);
    const effects = [
      ...enters(stop, context),
      ...prints(stop),
      ...picksToMove(stop, context, relinkedLater),
      ...walkEffects(walk),
      ...changesHeap(stop, changes[stop.order], moves[stop.order], tree),
      ...(context.unchanged
        ? []
        : wayBackUp(stop, tree, changes, ({ order }) => moves[order] !== null)),
    ];
    const found = finds(stop, changes[stop.order], tree);
    if (found.length > 0) return { gives: 'steps', steps: found };
    if (effects.length > 0) return { gives: 'steps', steps: [effects] };
    return walk.to === 'childUnshown' ? { gives: 'noStep' } : { gives: 'nothing' };
  });
};
