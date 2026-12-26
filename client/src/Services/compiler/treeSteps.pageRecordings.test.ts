import { describe, expect, it } from 'vitest';
import type { VisualOperation } from '../debugger/wasm/visualSection';
import bst from '../../visualiser-src/binary-search-tree-visualiser/c/bst.c?session';
import {
  FILES,
  FUNCTIONS,
  type Recording,
  RECORDING_COUNT,
  RECORDINGS,
  RECORDINGS_DIR,
  writtenRecording,
} from './__tests__/pageRecordings';
import {
  describeRun,
  describeSteps,
  sessionWith,
  stepsFor,
  type WrittenStep,
} from './__tests__/treeStepsTestKit';

// treeSteps' general rules against the BST page's own steps
// (./__tests__/pageRecordings.ts). The tree is built and the operation run by
// the real bst.c. Every step's line, nodes and edges must match, but for the
// page's special case (docs/structs-compiler.md, section 6), undone below in the
// expected steps only, and only where it belongs. bstSteps, which adds the
// special case, is checked against the same recordings with nothing undone.

/** Line `n` from 1 of `operation`'s code whose text, trimmed, is `text`. */
const lineOf = (operation: VisualOperation, text: string) => {
  const index = operation.code.split('\n').findIndex((line) => line.trim() === text);
  if (index < 0) throw new Error(`${operation.function}'s code has no line "${text}"`);
  return index + 1;
};

type Bst = { value: number; left?: Bst; right?: Bst };

/** The tree inserting `data` in order builds, as the page and bst.c build it. */
const bstOf = (data: number[]) => {
  let root: Bst | undefined;
  data.forEach((value) => {
    const place = (at: Bst | undefined): Bst => {
      if (!at) return { value };
      if (value < at.value) at.left = place(at.left);
      else if (value > at.value) at.right = place(at.right);
      return at;
    };
    root = place(root);
  });
  return root;
};

const find = (at: Bst | undefined, value: number): Bst | undefined =>
  !at || at.value === value ? at : find(value < at.value ? at.left : at.right, value);

type Adjustment = { why: string; apply: (steps: WrittenStep[]) => WrittenStep[] };

/**
 * What the page's special case changes in this recording, or null: applied to
 * the page's steps, it gives what treeSteps should give instead.
 */
const adjustmentFor = (recording: Recording, operation: VisualOperation): Adjustment | null => {
  const { command, args } = recording.case.operation;
  if (command !== 'delete') return null;
  const found = find(bstOf(recording.case.data), args[0]);
  if (!found) return null;
  const foundLine = lineOf(operation, '} else {');
  // With two children, tree_join's line is a step of its own as it changes
  // links, so the step is on the check before it.
  const caseLine =
    !found.left && !found.right
      ? lineOf(operation, 'new_root = NULL;')
      : !found.left
        ? lineOf(operation, 'new_root = node->right;')
        : !found.right
          ? lineOf(operation, 'new_root = node->left;')
          : lineOf(operation, '} else if (node->right == NULL) {');
  return {
    why:
      'delete, the step that finds the node: the page marks `} else {`, which C passes without stopping as it enters that branch; ' +
      `treeSteps marks the line that picks the case, line ${caseLine} for ${args[0]}'s children`,
    apply: (steps) =>
      steps.map((step) => (step.line === foundLine ? { ...step, line: caseLine } : step)),
  };
};

describe('the page’s recordings', () => {
  it(`are all ${RECORDING_COUNT} files, each an operation bst.c has, with nothing run before it`, () => {
    expect(FILES.length, `the .json files in e2e/fixtures/${RECORDINGS_DIR}`).toBe(RECORDING_COUNT);
    RECORDINGS.forEach(({ name, case: { operation, before } }) => {
      expect(
        FUNCTIONS[operation.command],
        `${name}: bst.c's function for ${operation.command}`
      ).toBeDefined();
      expect(
        before,
        `${name}: operations run before it (the tests here build from data only)`
      ).toEqual([]);
    });
  });
});

describe('treeSteps against the BST page’s recordings', () => {
  it.each(RECORDINGS)('$name', async (recording) => {
    const { name } = recording;
    const { data, operation: page } = recording.case;
    const fn = FUNCTIONS[page.command];
    const call = `${fn}(${page.args.join(', ')})`;
    const session = await sessionWith(name, bst, 'insert', data);
    const { run, operation, written } = stepsFor(session, fn, ...page.args);

    const recorded = writtenRecording(recording);
    const adjustment = adjustmentFor(recording, operation);
    const expected = adjustment ? adjustment.apply(recorded) : recorded;

    expect(
      written,
      [
        `${name}: treeSteps for ${call} on bst.c after inserting [${data}], every step as line | nodes | edges in the page's notation.`,
        recorded.length === 0
          ? 'The page plays no steps for it, so treeSteps should give none.'
          : `Expected, from the page's recording${adjustment ? " with the spec's difference made" : ''}:\n${describeSteps(expected)}`,
        ...(adjustment ? [`Difference made: ${adjustment.why}.`] : []),
        `Actual:\n${describeSteps(written)}`,
        `The run (function:line@depth): ${describeRun(run)}`,
      ].join('\n')
    ).toEqual(expected);
  });
});
