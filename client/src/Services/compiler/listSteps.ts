import type { Step } from '../debugger/wasm/recorder';
import type { OperationRun } from '../debugger/wasm/session';
import type { VisualList, VisualOperation } from '../debugger/wasm/visualSection';
import { applyToList, drawList, pictureOfList } from './listDrawing';
import { effectsOf, type ListContext, type ListStop } from './listEffects';
import { readList } from './listShape';
import { codeLines, isOnlyClosingBrace } from './runCalls';

export type ListTone = 'plain' | 'lit' | 'red';

/** Where an arrow ends. It's curved when it passes over a node on the row. */
export type ListArrow = { to: string; curved: boolean };

export type DrawnListNode = {
  /** The node's address, as its key in a step's `heap`. */
  key: string;
  value: number;
  /** On the row, or below the gap before that place. */
  at: 'row' | 'below';
  /** Its place, from 0. */
  place: number;
  tone: ListTone;
  /** Its `next` arrow, or null when it has none. */
  next: ListArrow | null;
};

export type ListStep = {
  /** The line of the operation's `code` to highlight, from 1. */
  line: number;
  head: ListArrow | null;
  /** By place, one below the row before the one on it. */
  nodes: DrawnListNode[];
  /** The variables that point at a place on the row, in the order they first appear. */
  pointers: { name: string; place: number }[];
};

const readStops = (steps: Step[], operation: VisualOperation): ListStop[] => {
  const lines = codeLines(operation);
  const own = steps.filter((step) => step.function === operation.function);
  return own.flatMap((step, index): ListStop[] => {
    const code = lines.get(step.line);
    if (code === undefined || isOnlyClosingBrace(code.text)) return [];
    return [{ ...code, step, after: own[index + 1] ?? steps[steps.length - 1] }];
  });
};

/** The operation's first argument: its first parameter that isn't the root. */
const wantedBy = (first: Step, { rootAt }: VisualOperation): number | null => {
  const [, value] = Object.entries(first.variables)[rootAt === 0 ? 1 : 0] ?? [];
  return typeof value?.value === 'number' ? value.value : null;
};

/** The steps the page shows for one operation's run, each with the whole list as drawn. */
export const listSteps = (
  run: OperationRun,
  operation: VisualOperation,
  list: VisualList
): ListStep[] => {
  const [first] = run.steps;
  const final = run.steps.at(-1);
  if (!('returned' in run.end) || first === undefined || final === undefined) return [];

  const before = readList(first.heap, list, run.root);
  const after = readList(final.heap, list, run.root);
  const context: ListContext = {
    list,
    root: run.root,
    wanted: operation.arguments.length === 0 ? null : wantedBy(first, operation),
    wereInList: new Set(before.nodes.map(({ key }) => key)),
  };
  const stops = readStops(run.steps, operation);
  const effects = stops.map((stop) => effectsOf(stop, context));
  const freed = new Set(
    effects.flat().flatMap((effect) => (effect.does === 'free' ? [effect.key] : []))
  );

  const steps: ListStep[] = [];
  let drawing = drawList(before);
  stops.forEach(({ line }, index) => {
    if (effects[index].length === 0) return;
    drawing = effects[index].reduce(
      (drawn, effect) => applyToList(drawn, effect, after, freed),
      drawing
    );
    steps.push(pictureOfList(drawing, line));
  });

  const end = stops.at(-1);
  const line = end && /\breturn\b/.test(end.text) ? end.line : steps.at(-1)?.line;
  return line === undefined ? [] : [...steps, pictureOfList(drawList(after), line)];
};
