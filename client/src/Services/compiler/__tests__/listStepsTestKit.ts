import { expect } from 'vitest';
import type { OperationRun, Session } from '../../debugger/wasm/session';
import type { VisualList } from '../../debugger/wasm/visualSection';
import { type ListArrow, type ListStep, listSteps } from '../listSteps';
import { recordingsIn } from './pageRecordings';
import { describeRun, operationOf, sessionWith } from './treeStepsTestKit';

// Helpers for the listSteps tests (step 5c, "List steps, and playing them" in
// docs/structs-compiler.md). The `?session` imports they use need the
// instrumenter built first: `pnpm run instrumenter` from the repo root.

export type ListOp = { command: string; args: number[] };

export const describeListOp = ({ command, args }: ListOp) => `${command}(${args.join(', ')})`;

type RecordedDrawing = {
  head: string;
  row: string;
  below: string;
  pointers: string;
  stray: string;
};

/**
 * The linked list page's own steps: the 27 recordings in
 * e2e/fixtures/visualiser-steps/linked-lists, made from the production page.
 * Its commands are linked_list.c's function names.
 */
export type ListRecording = {
  name: string;
  case: { data: number[]; before: ListOp[]; operation: ListOp };
  played: { steps: { line: number | null; drawing: RecordedDrawing }[] };
};

export const LIST_RECORDINGS_DIR = 'visualiser-steps/linked-lists';
export const LIST_RECORDING_COUNT = 27;

const listRecordings = recordingsIn<Omit<ListRecording, 'name'>>(LIST_RECORDINGS_DIR);

export const LIST_FILES = listRecordings.files;
export const LIST_RECORDINGS: ListRecording[] = listRecordings.recordings;

/** A step in the notation of the page's recordings (e2e/support/list-notation.ts), without `stray`. */
export type WrittenListStep = {
  line: number | null;
  head: string;
  row: string;
  below: string;
  pointers: string;
};

export const writtenRecording = (recording: ListRecording): WrittenListStep[] =>
  recording.played.steps.map(({ line, drawing: { head, row, below, pointers } }) => ({
    line,
    head,
    row,
    below,
    pointers,
  }));

const TONE_MARK = { plain: '', lit: '[accent]', red: '[danger]' } as const;

/**
 * A ListStep written as list-notation.ts writes the page: `head` as `→20`,
 * `⌒20` (curved) or `hidden`; `row` by place with `·` for an empty one, each
 * node as its value, `[accent]` for lit and `[danger]` for red, then its arrow;
 * `below` as `gap <place>: <node>`; `pointers` as `name@<node>`, or
 * `name@place <n>` where no node is on the row, in the order the step gives
 * them. A value drawn twice is `20#1`, `20#2` from the left in arrows and
 * pointers, and an arrow to a key that isn't drawn is `→?`.
 */
export const writtenList = (step: Omit<ListStep, 'line'> & { line: number | null }) => {
  const leftToRight = [...step.nodes].sort(
    (a, b) => a.place - b.place || (a.at === b.at ? 0 : a.at === 'below' ? -1 : 1)
  );
  const labelOf = (key: string) => {
    const node = step.nodes.find((n) => n.key === key);
    if (!node) return '?';
    const same = leftToRight.filter((n) => n.value === node.value);
    return same.length > 1 ? `${node.value}#${same.indexOf(node) + 1}` : `${node.value}`;
  };
  const arrow = ({ to, curved }: ListArrow) => `${curved ? '⌒' : '→'}${labelOf(to)}`;
  const nodeText = (n: ListStep['nodes'][number]) =>
    `${n.value}${TONE_MARK[n.tone]}${n.next ? arrow(n.next) : ''}`;
  const row = step.nodes.filter((n) => n.at === 'row');
  const first = Math.min(0, ...row.map((n) => n.place));
  const last = Math.max(-1, ...row.map((n) => n.place));
  const cells: string[] = [];
  for (let place = first; place <= last; place += 1) {
    const here = row.filter((n) => n.place === place);
    cells.push(here.length ? here.map(nodeText).join('+') : '·');
  }
  return {
    line: step.line,
    head: step.head ? arrow(step.head) : 'hidden',
    row: cells.join(' '),
    below: step.nodes
      .filter((n) => n.at === 'below')
      .map((n) => `gap ${n.place}: ${nodeText(n)}`)
      .join(' '),
    pointers: step.pointers
      .map(({ name, place }) => {
        const node = row.find((n) => n.place === place);
        return `${name}@${node ? labelOf(node.key) : `place ${place}`}`;
      })
      .join(' '),
  };
};

/** Each step as "n. line L | head | row | below | pointers", one per line, for messages. */
export const describeListSteps = (steps: WrittenListStep[]) =>
  steps.length === 0
    ? '(no steps)'
    : steps
        .map(
          (s, i) =>
            `  ${i + 1}. line ${s.line} | head ${s.head} | row ${s.row} | below ${s.below || '-'} | pointers ${s.pointers || '-'}`
        )
        .join('\n');

export const listOf = (session: Session): VisualList => {
  if (!session.visual.list) throw new Error('The program has no //@structs list annotation');
  return session.visual.list;
};

/**
 * A session on `wasm` with `data` added in order by `add` (a function taking
 * one value, `append` unless given), then `before` run on it, each checked.
 */
export const listSessionWith = async (
  what: string,
  wasm: Uint8Array<ArrayBuffer>,
  data: number[],
  { add = 'append', before = [] }: { add?: string; before?: ListOp[] } = {}
) => {
  const session = await sessionWith(what, wasm, add, data);
  before.forEach((op) => {
    const run = session.call(op.command, ...op.args);
    expect(
      run.end,
      `${what}: ${describeListOp(op)}, run before the operation (${describeRun(run)})`
    ).toEqual({ returned: true });
  });
  return session;
};

type Stepper = typeof listSteps;

/** Runs `name(...args)` on the session and gives the run and `steps`' steps for it (listSteps unless given). */
export const listStepsFor = (
  session: Session,
  name: string,
  args: number[],
  steps: Stepper = listSteps
) => {
  const operation = operationOf(session, name);
  const run: OperationRun = session.call(name, ...args);
  const given = steps(run, operation, listOf(session));
  return { run, operation, steps: given, written: given.map(writtenList) };
};

/** Line `n` from 1 of `code` whose text, trimmed, is `text`. */
export const lineIn = (code: string, text: string) => {
  const index = code.split('\n').findIndex((line) => line.trim() === text);
  if (index < 0) throw new Error(`The code has no line "${text}":\n${code}`);
  return index + 1;
};
