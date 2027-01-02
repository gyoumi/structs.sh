// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RunnerInfo } from '@/visualiser-src/common/AnimationProducer';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { type Recording, RECORDINGS } from '@/Services/compiler/__tests__/pageRecordings';
import { sessionWith } from '@/Services/compiler/__tests__/treeStepsTestKit';
import type { TreeStep } from '@/Services/compiler/treeSteps';
import { randomCases } from '@/test/bstStepCases';
import {
  compiledProducer,
  compiledSteps,
  describeOp,
  drawingOf,
  loadedBst,
  type Op,
  playOn,
} from '@/test/bstStage';
import { drawingDifferences, freshStages, pausedController, STAGE } from '@/test/stages';
import { stubSvgLayout } from '@/test/svgLayout';
import bst from '../c/bst.c?session';

// BSTStepAnimationProducer (step 2b, "Playing the steps" in docs/structs-compiler.md). Needs the
// instrumenter built first: `pnpm run instrumenter`.

stubSvgLayout();
beforeEach(() => setCanvasTheme(canvasThemes.light));
afterEach(() => setCanvasTheme());

/** A session and both stages loaded with `data`, and bstSteps' steps for `op` on it. */
const stepsOn = async (label: string, data: number[], op: Op) => {
  freshStages();
  const session = await sessionWith(label, bst, 'insert', data);
  return { session, ...compiledSteps(session, op) };
};

const byRecording = ({ name, case: { data, operation } }: Recording) => ({
  label: `recording ${name}`,
  data,
  op: operation,
});

const EXISTING_DURATIONS = [1, 400, 500];

describe('BSTStepAnimationProducer uses only existing motions', () => {
  it.each([
    ...RECORDINGS.map(byRecording),
    ...randomCases(20261223, 8).map(({ seed, wanted, data, op }) => ({
      label: `seed ${seed}, ${wanted}`,
      data,
      op,
    })),
  ])('$label: every runner lasts 1, 400 or 500 ms', async ({ label, data, op }) => {
    const { steps, code } = await stepsOn(label, data, op);
    const tree = { root: loadedBst(data).root };
    const producer = compiledProducer(tree, code);
    playOn(producer, steps);
    const phases: RunnerInfo[] = producer.allRunners;
    const odd = phases.flatMap((info, phase) =>
      info.runners
        .map((runner) => runner.duration())
        .filter((ms) => !EXISTING_DURATIONS.includes(ms))
        .map((ms) => `phase ${phase + 1} (line ${info.line}): a ${ms} ms runner`)
    );
    expect(
      odd,
      `${label}: ${describeOp(op)} on [${data}], ${steps.length} steps. The existing motions last 1 ms (highlightCode, the plot before showLine), 400 ms (svg.js's default, node moves, edges, createNode, freeNode) or 500 ms (tones, highlightLine). Runners of other lengths`
    ).toEqual([]);
  });
});

describe('a step that only closes up the tree after a free', () => {
  it('is still a "Next step" stop', async () => {
    const data = [50, 30, 70];
    const op: Op = { command: 'delete', args: [30] };
    const { steps, code } = await stepsOn('delete 30', data, op);
    const freed = steps.findIndex((step) => step.nodes.length === 2);
    const closing: TreeStep[] = [
      ...steps.slice(0, freed + 1),
      { ...steps[freed], line: 1 },
      ...steps.slice(freed + 1),
    ];
    const producer = compiledProducer({ root: loadedBst(data).root }, code);
    playOn(producer, closing);
    const { stepTimes, duration } = pausedController(producer);
    expect(
      stepTimes.length,
      `delete(30) on [${data}], with one more step after 30 is freed that keeps 50 outlined and only moves to line 1: ${closing.length} steps, so as many "Next step" stops. Stops at ${stepTimes.join(', ')} ms of ${duration} ms`
    ).toBe(closing.length);
  });
});

describe('play([]) adds nothing and leaves the tree', () => {
  it.each([
    { name: 'an empty tree', data: [] },
    { name: 'a loaded tree', data: [50, 30, 70, 20, 40] },
  ])('on a new producer, for $name', ({ data }) => {
    freshStages();
    const { root } = loadedBst(data);
    const tree = { root };
    const before = drawingOf(STAGE);
    const producer = compiledProducer(tree, 'int main(void) {\n}');
    playOn(producer, []);
    expect(
      producer.allRunners.length,
      `new BSTStepAnimationProducer on [${data}], play([]): phases added`
    ).toBe(0);
    expect(producer.currentSequence.length, 'play([]): runners left unfinished').toBe(0);
    expect(tree.root === root, `play([]) on [${data}]: tree.root is the same node as before`).toBe(
      true
    );
    expect(
      drawingDifferences(before, drawingOf(STAGE)),
      `play([]) on [${data}]: the drawing before (expected) against after (actual)`
    ).toEqual([]);
  });

  it('after a real operation, on the same producer', async () => {
    const data = [50, 30, 70, 20, 40];
    const op = { command: 'insert', args: [35] };
    const { steps, code } = await stepsOn('play([]) after insert(35)', data, op);
    const tree = { root: loadedBst(data).root };
    const producer = compiledProducer(tree, code);
    playOn(producer, steps);
    const phases = producer.allRunners.length;
    const { root } = tree;
    playOn(producer, []);
    expect(
      producer.allRunners.length,
      `insert(35) on [${data}] gave ${phases} phases; then play([]): phases`
    ).toBe(phases);
    expect(producer.currentSequence.length, 'play([]): runners left unfinished').toBe(0);
    expect(tree.root === root, 'play([]) after insert(35): tree.root is the same node').toBe(true);
  });
});

describe('a resting step that changes a node’s value', () => {
  it('updates the drawn SVG label text even when every node is plain', () => {
    freshStages();
    const tree = { root: loadedBst([50]).root };
    const producer = compiledProducer(tree, 'void swap(void) {\n  node->value = 60;\n}');
    playOn(producer, [
      {
        line: 2,
        nodes: [{ key: 'root', value: 50, column: 0, depth: 0, tone: 'plain' }],
        edges: [],
      },
      {
        line: 2,
        nodes: [{ key: 'root', value: 60, column: 0, depth: 0, tone: 'plain' }],
        edges: [],
      },
    ]);
    pausedController(producer).finish();
    const label = document.querySelector(`${STAGE.canvas} > text`);
    expect(
      label?.textContent,
      'a resting step changing root value 50 -> 60: drawn SVG label text after finish()'
    ).toBe('60');
  });
});
