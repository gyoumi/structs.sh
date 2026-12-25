// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListOperation } from '@/Services/crumbs/crumbs';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { withCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { recordingsIn } from '@/Services/compiler/__tests__/pageRecordings';
import { describeListSteps } from '@/Services/compiler/__tests__/listStepsTestKit';
import { COMPILED, freshStages, pausedController } from '@/test/bstStepParity';
import { writtenStage } from '@/test/listNotation';
import { loadedList } from '@/test/listStepParity';
import { stubSvgLayout } from '@/test/svgLayout';

// Structs CRUMBS' runOperations on the linked list page (step 5d in
// docs/structs-compiler.md, "What needs the C and what doesn't"): it stays on
// the TypeScript in linkedListRun.ts and never opens linked_list.c, so it
// plays exactly as before. Each case is one of the Index drift recordings in
// e2e/fixtures/visualiser-steps/crumbs, made in a browser from the production
// build (each file's `about` says how), and checked at the end of every step:
// the drawing in e2e/support/list-notation.ts's notation, and the counts
// beside it. Every case runs with a browser that can't compile the C.

type Stage = { head: string; row: string; below: string; pointers: string; stray: string };

type CrumbRecording = {
  name: string;
  case: { crumb: { start: number[] }; operations: { list: ListOperation[]; listed: string[] } };
  played: {
    steps: { readout: string; stages: { stage: Stage }; readouts: Record<string, string> }[];
  };
};

const RECORDINGS = recordingsIn<Omit<CrumbRecording, 'name'>>(
  'visualiser-steps/crumbs'
).recordings.filter(({ name }) => name.startsWith('index-drift'));

stubSvgLayout({ groups: true });
let compile: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  freshStages();
  compile = vi.spyOn(WebAssembly, 'Module').mockImplementation(function refuse() {
    throw new RangeError('The test refused to compile it.');
  } as unknown as typeof WebAssembly.Module);
});
afterEach(() => {
  setCanvasTheme();
  vi.restoreAllMocks();
});

/** A step as described for messages, with its counts. */
type Shown = Omit<Stage, 'stray'> & { line: null; counts: string };

const describeShown = (steps: Shown[]) =>
  `${describeListSteps(steps)}\n  counts by step: ${steps.map((s) => s.counts).join(' | ')}`;

describe('runOperations plays CRUMBS’ Index drift as it was recorded', () => {
  it('has the recordings', () => {
    expect(
      RECORDINGS.map(({ name }) => name).length,
      'Index drift recordings in e2e/fixtures/visualiser-steps/crumbs'
    ).toBeGreaterThanOrEqual(10);
  });

  it.each(RECORDINGS)('$name', ({ name, case: { crumb, operations }, played }) => {
    const what = `${name}: GraphicalLinkedList.runOperations([${operations.listed}]) on [${crumb.start}] while linked_list.c can’t compile`;
    const list = loadedList(COMPILED, crumb.start);
    const producer = withCanvasTarget(COMPILED, () => list.runOperations([...operations.list]));
    const controller = pausedController(producer);
    const shown: Shown[] = controller.stepTimes.map((time) => {
      controller.seekTime(time);
      const { operations: ops, nodesWalked, cost } = controller.countersAt(time);
      return {
        line: null,
        ...writtenStage(COMPILED),
        counts: `Cost ${cost}, Operations ${ops}, Nodes walked ${nodesWalked}`,
      };
    });
    const recorded: Shown[] = played.steps.map(({ stages: { stage }, readouts }) => ({
      line: null,
      head: stage.head,
      row: stage.row,
      below: stage.below,
      pointers: stage.pointers,
      counts: `Cost ${readouts.Cost}, Operations ${readouts.Operations}, Nodes walked ${readouts['Nodes walked']}`,
    }));
    expect(
      shown,
      `${what}: the drawing (head | row | below | pointers) and counts at the end of each step, against the recording.\nExpected:\n${describeShown(recorded)}\nActual:\n${describeShown(shown)}`
    ).toEqual(recorded);
    expect(compile, `${what}: new WebAssembly.Module(...) calls`).not.toHaveBeenCalled();
  });
});
