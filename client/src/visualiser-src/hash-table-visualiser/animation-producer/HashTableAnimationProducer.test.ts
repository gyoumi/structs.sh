// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it } from 'vitest';
import { hashTableAnswer } from '@/test/hashTableModel';
import { callText, find, ins, withSlots } from '@/test/hashTables';
import {
  allShownValues,
  expectedValues,
  K,
  play,
  resetCanvases,
  setUpHashTableEnvironment,
  show,
  T,
  table,
} from '@/test/hashTableVisualiser';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import type { HashSlot, HashTableStep } from '../c/hashTableStep';
import { drawHashTable } from '../data-structure/HashTableCanvas';
import HashTableAnimationProducer from './HashTableAnimationProducer';

// HashTableAnimationProducer on its own ("The page on it (10b)" in section 27 of docs/structs-compiler.md): it plays the
// steps it is given on a drawn table, and marks the line each one carries. Every operation's look is in
// hashTableOperations.test.ts and hashTableHighlights.test.ts.

setUpHashTableEnvironment();

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
});

afterEach(() => setCanvasTheme());

const tombstoned = () => table({ 1: K(12), 2: T, 3: K(34) });
const START = tombstoned();
/** Lines enough for any step, and no C function, so nothing can be looked up in them. */
const CODE = Array.from({ length: 60 }, (_, i) => `line ${i + 1}`).join('\n');

const playOn = (steps: readonly HashTableStep[], start: readonly HashSlot[] = tombstoned()) => {
  const producer = new HashTableAnimationProducer(drawHashTable(start), start);
  producer.renderCode(CODE);
  producer.playSteps(steps);
  return play(producer);
};

it.each([ins(45), ins(34), find(34), find(56)])(
  'marks the line each step carries, whatever its kind: $kind $key',
  (op) => {
    const { steps, slots } = hashTableAnswer(START, op);
    // None of these is a line that the C has for the step.
    const lines = steps.map((_, i) => 57 - 7 * i);
    const controller = playOn(
      withSlots(steps, START, slots).map((step, i) => ({ ...step, line: lines[i] }))
    );
    const marked = controller.stepTimes.map((time) => {
      controller.seekTime(time);
      return controller.currentLine;
    });
    expect(
      marked,
      `${callText(op, START)}, its steps ${show(steps.map(({ kind }) => kind))} given the lines ${show(lines)}: the line marked at each stop`
    ).toEqual(lines);
    expect(controller.code, `${callText(op, START)}: the code it was given to show`).toBe(CODE);
  }
);

it('leaves the table and the steps it is given as they were', () => {
  const op = ins(45);
  // A table of its own, so that no other test can have changed it already.
  const start = tombstoned();
  const { steps, slots } = hashTableAnswer(start, op);
  const given = withSlots(steps, start, slots);
  const before = structuredClone({ given, start });
  const controller = playOn(given, start);
  controller.finish();
  expect(allShownValues(), `${callText(op, START)}, after finish(): the keys drawn`).toEqual(
    slots.map(expectedValues)
  );
  expect({ given, start }, `${callText(op, START)}: the steps and the table given`).toEqual(before);
});
