// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RunnerInfo } from '@/visualiser-src/common/AnimationProducer';
import { canvasTheme, setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { type Recording, RECORDINGS } from '@/Services/compiler/__tests__/pageRecordings';
import { sessionWith } from '@/Services/compiler/__tests__/treeStepsTestKit';
import { randomCases } from '@/test/bstStepCases';
import {
  COMPILED,
  compiledProducer,
  compiledSteps,
  describeOp,
  drawingDifferences,
  drawingOf,
  freshStages,
  loadedTree,
  type Op,
  PAGE,
  pausedController,
  playOn,
} from '@/test/bstStepParity';
import { stubSvgLayout } from '@/test/svgLayout';
import type { BstStep } from '../c/bstSteps';
import bst from '../c/bst.c?session';

// What the side-by-side parity tests can't show about BSTStepAnimationProducer
// (step 2b, "Playing the steps" in docs/structs-compiler.md). Needs the
// instrumenter built first: `pnpm run instrumenter`.

stubSvgLayout();
beforeEach(() => setCanvasTheme(canvasThemes.light));
afterEach(() => setCanvasTheme());

const recording = (name: string) => {
  const found = RECORDINGS.find((r) => r.name === name);
  if (!found) throw new Error(`No recording ${name}`);
  return found;
};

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
    const tree = { root: loadedTree(COMPILED, data).root };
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

/** The code panel's lines whose background is the accent, as line numbers from 1. */
const highlightedCode = () =>
  [...document.querySelector(COMPILED.code)!.querySelectorAll('rect')]
    .map((rect, i) => ({ line: i + 1, fill: (rect.getAttribute('fill') ?? '').toLowerCase() }))
    .filter(({ fill }) => fill === canvasTheme.accent.toLowerCase())
    .map(({ line }) => line);

describe('a step with line: null leaves the highlighted line alone', () => {
  it.each([
    { name: 'inorder-on-full-7', nulled: [0, 3, 4] },
    { name: 'delete-50-on-full-7', nulled: [1, 2] },
    { name: 'insert-15-on-full-7', nulled: [0, 6] },
    { name: 'rotate-left-30-on-full-7', nulled: [4, 5] },
  ])('$name, with the lines of steps $nulled (from 0) taken away', async ({ name, nulled }) => {
    const { label, data, op } = byRecording(recording(name));
    const { steps, code } = await stepsOn(label, data, op);
    const withNulls: BstStep[] = steps.map((step, i) =>
      nulled.includes(i) ? { ...step, line: null } : step
    );
    const lineShown = (k: number) =>
      withNulls
        .slice(0, k + 1)
        .map((step) => step.line)
        .filter((line) => line !== null)
        .at(-1) ?? null;

    const reference = compiledProducer({ root: loadedTree(PAGE, data).root }, code, PAGE);
    playOn(reference, steps, PAGE);
    const producer = compiledProducer({ root: loadedTree(COMPILED, data).root }, code);
    playOn(producer, withNulls);
    const intact = pausedController(reference);
    const controller = pausedController(producer);
    const context = `${label}: ${describeOp(op)} on [${data}], bstSteps' ${steps.length} steps with steps ${nulled} given line: null (lines as given: ${withNulls.map((s) => s.line).join(', ')})`;

    expect(
      controller.stepTimes,
      `${context}: stepTimes, against the same steps with their lines`
    ).toEqual(intact.stepTimes);
    const problems = controller.stepTimes.flatMap((end, k) => {
      const start = k === 0 ? 0 : controller.stepTimes[k - 1];
      return [start + (end - start) / 2, end - 1].flatMap((time) => {
        controller.seekTime(time);
        intact.seekTime(time);
        const want = lineShown(k);
        const found: string[] = [];
        if (controller.currentLine !== want) {
          found.push(`currentLine expected ${want}, actual ${controller.currentLine}`);
        }
        const marked = highlightedCode();
        if (JSON.stringify(marked) !== JSON.stringify(want === null ? [] : [want])) {
          found.push(
            `code lines with the accent background expected [${want ?? ''}], actual [${marked}]`
          );
        }
        found.push(...drawingDifferences(drawingOf(PAGE), drawingOf(COMPILED)));
        return found.length === 0
          ? []
          : [`At ${time} ms, step ${k + 1} (line ${withNulls[k].line}):\n  ${found.join('\n  ')}`];
      });
    });
    expect(
      problems,
      `${context}: at the middle and end of each step, the highlighted line should stay the last one given, and the drawing should be what the same steps with their lines draw (expected) against with nulls (actual)`
    ).toEqual([]);
  });
});

describe('a step that only closes up the tree after a free', () => {
  it('is still a "Next step" stop', async () => {
    const data = [50, 30, 70];
    const op: Op = { command: 'delete', args: [30] };
    const { steps, code } = await stepsOn('delete 30', data, op);
    const freed = steps.findIndex((step) => step.nodes.length === 2);
    const closing: BstStep[] = [
      ...steps.slice(0, freed + 1),
      { ...steps[freed], line: 1 },
      ...steps.slice(freed + 1),
    ];
    const producer = compiledProducer({ root: loadedTree(COMPILED, data).root }, code);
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
    const { root } = loadedTree(COMPILED, data);
    const tree = { root };
    const before = drawingOf(COMPILED);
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
      drawingDifferences(before, drawingOf(COMPILED)),
      `play([]) on [${data}]: the drawing before (expected) against after (actual)`
    ).toEqual([]);
  });

  it('after a real operation, on the same producer', async () => {
    const data = [50, 30, 70, 20, 40];
    const op = { command: 'insert', args: [35] };
    const { steps, code } = await stepsOn('play([]) after insert(35)', data, op);
    const tree = { root: loadedTree(COMPILED, data).root };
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
