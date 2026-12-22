import type { VisualTree } from '../debugger/wasm/visualSection';
import { type Call, type Stop, startsWithReturn } from './runCalls';
import { asKey, isTreeNode, linkOf, type Side, SIDES, type TreeShape } from './treeShape';

export type Link = { from: string; side: Side; to: string | null };

/** What a stop's line does that the page shows, one for each rule. */
export type Effect =
  | { does: 'enter'; key: string; tone: 'outline' | 'lit' | 'red' }
  | { does: 'print'; key: string }
  | { does: 'pickToMove'; key: string }
  | { does: 'walk'; from: string; side: Side; end: 'node' | 'missing' }
  | { does: 'walkToNothing' }
  | { does: 'create'; keys: string[] }
  | { does: 'free'; keys: string[] }
  | { does: 'relink'; links: Link[] };

export type OperationContext = {
  tree: VisualTree;
  /** The operation's first argument, if it has one. */
  wanted: number | null;
  before: TreeShape;
  after: TreeShape;
  unchanged: boolean;
};

type HeapChange = { created: string[]; freed: string[]; links: Link[] };

/**
 * Whether the caller of a call that returned stored what it gave back over the
 * call's node, which rule 7 leaves to the last step.
 */
const isStoredReturn = (link: Link, old: string | null, returned: Call[]) =>
  returned.some(({ node, caller }) => caller !== null && caller.node === link.from && node === old);

const heapChange = ({ step, after, returned }: Stop, tree: VisualTree): HeapChange => {
  const change: HeapChange = { created: [], freed: [], links: [] };
  Object.values(step.heap).forEach((entry) => {
    if (!isTreeNode(entry, tree)) return;
    const then = after.heap[entry.addr];
    if (!isTreeNode(then, tree)) {
      change.freed.push(entry.addr);
      return;
    }
    if (then === entry) return;
    SIDES.forEach((side) => {
      const old = linkOf(entry, tree, side);
      const link = { from: entry.addr, side, to: linkOf(then, tree, side) };
      if (link.to !== old && !isStoredReturn(link, old, returned)) change.links.push(link);
    });
  });
  Object.values(after.heap).forEach((entry) => {
    if (isTreeNode(entry, tree) && !isTreeNode(step.heap[entry.addr], tree)) {
      change.created.push(entry.addr);
    }
  });
  return change;
};

const recursesOrReturns = (stop: Stop) => stop.callee !== null || startsWithReturn(stop.text);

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
  if (context.wanted === null || value !== context.wanted) {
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
  const { step, after, callee, returned, call } = stop;
  if (callee !== null || returned.length > 0) return [];
  return Object.entries(after.variables).flatMap(([name, { value }]): Effect[] => {
    const key = asKey(value);
    const given =
      key !== null &&
      key !== asKey(step.variables[name]?.value) &&
      key !== call.node &&
      isTreeNode(after.heap[key], context.tree);
    return given && relinkedLater(stop, key) ? [{ does: 'pickToMove', key }] : [];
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
  const filled = missing.find((side) => {
    const child = context.after.nodes.get(from)?.[side] ?? null;
    return child !== null && context.after.nodes.has(child) && !context.before.nodes.has(child);
  });
  if (filled !== undefined) {
    return { to: 'child', effect: { does: 'walk', from, side: filled, end: 'missing' } };
  }
  if (callee.stops.some(({ text }) => startsWithReturn(text))) return { to: 'childUnshown' };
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

/** Rules 5 to 7: creates a node, frees a node, changes a link. */
const changesHeap = ({ created, freed, links }: HeapChange): Effect[] => [
  ...(created.length > 0 ? [{ does: 'create' as const, keys: created }] : []),
  ...(freed.length > 0 ? [{ does: 'free' as const, keys: freed }] : []),
  ...(links.length > 0 ? [{ does: 'relink' as const, links }] : []),
];

/**
 * What a stop's line does: draws a step, does one of the rules without a step
 * (so it doesn't move the latest step's line), or does none of them.
 */
export type StopOutcome =
  | { gives: 'step'; effects: Effect[] }
  | { gives: 'noStep' }
  | { gives: 'nothing' };

/** What each stop's line does, by the stop's order. */
export const stopOutcomes = (stops: Stop[], context: OperationContext): StopOutcome[] => {
  const changes = stops.map((stop) => heapChange(stop, context.tree));
  const relinkedLater = relinkedLaterBy(stops, changes);
  return stops.map((stop): StopOutcome => {
    const walk = walks(stop, context);
    const effects = [
      ...enters(stop, context),
      ...prints(stop),
      ...picksToMove(stop, context, relinkedLater),
      ...walkEffects(walk),
      ...changesHeap(changes[stop.order]),
    ];
    if (effects.length > 0) return { gives: 'step', effects };
    return walk.to === 'childUnshown' ? { gives: 'noStep' } : { gives: 'nothing' };
  });
};
