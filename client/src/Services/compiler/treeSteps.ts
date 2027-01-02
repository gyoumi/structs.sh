import type { OperationRun } from '../debugger/wasm/session';
import type { VisualOperation, VisualTree } from '../debugger/wasm/visualSection';
import { apply, drawTree, picture, sameDrawing } from './drawing';
import { type Call, isReturningLine, readCalls, type Stop } from './runCalls';
import { type Effect, type OperationContext, type StopOutcome, stopOutcomes } from './stopEffects';
import { readTree, sameTree } from './treeShape';

export type NodeTone = 'plain' | 'outline' | 'lit' | 'red';

export type DrawnNode = {
  /** The node's address, as its key in a step's `heap`. */
  key: string;
  value: number;
  /** Its place in the in-order row, from 0. */
  column: number;
  /** 0 for the root. */
  depth: number;
  tone: NodeTone;
};

export type EdgeEnd =
  | { at: 'node'; key: string }
  /** Points where a missing child would be. */
  | { at: 'missing' }
  /** Points at the empty place a freed node left. */
  | { at: 'gap'; column: number; depth: number };

export type DrawnEdge = {
  /** The parent's key. */
  from: string;
  side: 'left' | 'right';
  end: EdgeEnd;
  lit: boolean;
};

export type TreeStep = {
  /** The line of the operation's `code` to highlight, from 1. */
  line: number;
  /** By column. */
  nodes: DrawnNode[];
  /** By the parent's column, left before right. */
  edges: DrawnEdge[];
};

/** The step drawn most recently, the stop and call that drew it, and what it did. */
type Latest = { step: TreeStep; stop: Stop; call: Call; effects: Effect[] };

/** Whether the step puts part of the tree to rest, so it can already be the last one. */
const rests = ({ effects }: Latest) =>
  effects.some(({ does }) => does === 'leave' || does === 'rearrange');

const movesLatestLine = (stop: Stop) => !isReturningLine(stop) && !stop.afterRecursing;

const lastLine = (stops: Stop[], latest: Latest | null) => {
  const later = latest === null ? stops : stops.slice(latest.stop.order + 1);
  return later.find(isReturningLine)?.line ?? latest?.step.line ?? null;
};

/** The steps the page shows for one operation's run, each with the whole tree as drawn. */
export const treeSteps = (
  run: OperationRun,
  operation: VisualOperation,
  tree: VisualTree
): TreeStep[] => {
  const [first] = run.steps;
  const final = run.steps.at(-1);
  if (!('returned' in run.end) || first === undefined || final === undefined) return [];

  const [parameter, argument] = Object.keys(first.variables);
  const { calls, stops } = readCalls(run.steps, operation, parameter);
  const before = readTree(first.heap, tree, calls[0]?.node ?? null);
  const after = readTree(final.heap, tree, run.root);
  const context: OperationContext = {
    tree,
    argument: operation.arguments.length === 0 ? null : argument,
    unchanged: sameTree(before, after),
  };

  const outcomes = stopOutcomes(stops, context);
  const steps: TreeStep[] = [];
  let drawing = drawTree(before);
  let latest = null as Latest | null;
  const draw = (stop: Stop, outcome: StopOutcome) => {
    switch (outcome.gives) {
      case 'steps':
        outcome.steps.forEach((effects) => {
          drawing = effects.reduce((drawn, effect) => apply(drawn, effect, after), drawing);
          const step = picture(drawing, stop.line);
          steps.push(step);
          latest = { step, stop, call: stop.call, effects };
        });
        return;
      case 'noStep':
        return;
      case 'nothing':
        if (latest !== null && latest.call === stop.call && movesLatestLine(stop)) {
          latest.step.line = stop.line;
        }
        return;
      default:
        outcome satisfies never;
    }
  };
  stops.forEach((stop) => draw(stop, outcomes[stop.order]));

  const line = lastLine(stops, latest);
  if (line === null) return [];
  const last = picture(drawTree(after), line);
  return latest !== null && rests(latest) && sameDrawing(latest.step, last)
    ? steps
    : [...steps, last];
};
