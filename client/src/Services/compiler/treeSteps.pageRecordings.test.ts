import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { VisualOperation } from '../debugger/wasm/visualSection';
import bst from '../../visualiser-src/binary-search-tree-visualiser/c/bst.c?session';
import {
  describeRun,
  describeSteps,
  sessionWith,
  stepsFor,
  type WrittenStep,
} from './__tests__/treeStepsTestKit';

// treeSteps against the BST page's own steps: the 63 recordings in
// e2e/fixtures/visualiser-steps/binary-search-trees, made from the production
// page by e2e/record/visualiser-steps.spec.ts (each file's `about` says how).
// The tree is built and the operation run by the real bst.c. Every step's
// line, nodes and edges must match, but for the differences the spec lists in
// "Where the steps differ from the page's" (docs/structs-compiler.md, section
// 6), each made below to the expected steps only, and only where it belongs.

const fixture = (path: string) => new URL(`../../../../e2e/fixtures/${path}`, import.meta.url);

const RECORDINGS_DIR = 'visualiser-steps/binary-search-trees';
const RECORDING_COUNT = 63;

/** The page's command names, as its recordings use them, and bst.c's functions. */
const FUNCTIONS: Record<string, string> = {
  insert: 'insert',
  delete: 'delete',
  rotateLeft: 'rotate_left',
  rotateRight: 'rotate_right',
  inorderTraversal: 'inorder_traversal',
  preorderTraversal: 'preorder_traversal',
  postorderTraversal: 'postorder_traversal',
};

type RecordedStep = { line: number | null; drawing: { nodes: string; edges: string } };

type Recording = {
  name: string;
  case: { data: number[]; before: unknown[]; operation: { command: string; args: number[] } };
  played: { steps: RecordedStep[] };
};

const FILES = readdirSync(fixture(RECORDINGS_DIR)).filter((file) => file.endsWith('.json'));

const RECORDINGS: Recording[] = FILES.map((file) => ({
  name: file.replace(/\.json$/, ''),
  ...JSON.parse(readFileSync(fixture(`${RECORDINGS_DIR}/${file}`), 'utf8')),
}));

/** The page's code for each command, as it showed it when the recordings were made. */
const PAGE_CODE: Record<string, { code: string[] }> = JSON.parse(
  readFileSync(fixture('visualiser-code/binary-search-trees.json'), 'utf8')
).operations;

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

const writtenRecording = (recording: Recording): WrittenStep[] =>
  recording.played.steps.map(({ line, drawing }) => ({
    line,
    nodes: drawing.nodes,
    edges: drawing.edges,
  }));

type Adjustment = { why: string; apply: (steps: WrittenStep[]) => WrittenStep[] };

/**
 * The spec's differences that apply to this recording, each changing the
 * page's steps into what treeSteps should give instead.
 */
const adjustmentsFor = (recording: Recording, operation: VisualOperation): Adjustment[] => {
  const { command, args } = recording.case.operation;
  const pageCode = PAGE_CODE[command].code;
  const recordedSteps = writtenRecording(recording);
  const adjustments: Adjustment[] = [];

  if (command === 'delete') {
    const found = find(bstOf(recording.case.data), args[0]);
    // With two children the spec names no line: the case's own line,
    // tree_join's, is a step of its own as it changes links. Only that one
    // step's line is left open.
    const caseLine =
      found && !found.left && !found.right
        ? lineOf(operation, 'new_root = NULL;')
        : found && !found.left
          ? lineOf(operation, 'new_root = node->right;')
          : found && !found.right
            ? lineOf(operation, 'new_root = node->left;')
            : null;
    const findsNode = (step: WrittenStep) =>
      step.line !== null && pageCode[step.line - 1].trim() === '} else {';
    const caseLineSaid =
      caseLine === null
        ? `any line for ${args[0]}, as it has two children and the spec names none`
        : `line ${caseLine} for ${args[0]}'s children`;
    if (found)
      adjustments.push({
        why:
          'delete, the step that finds the node: the page marks `} else {`, which C never stops on; ' +
          `treeSteps marks the line that picks the case, ${caseLineSaid}`,
        apply: (steps) =>
          steps.map((step) =>
            findsNode(step) ? { ...step, line: caseLine ?? expect.any(Number) } : step
          ),
      });
    adjustments.push({
      why: 'delete, any other line after 3: one lower, as bst.c has no `// DOD{...}` line',
      apply: (steps) =>
        steps.map((step, i) =>
          step.line !== null && step.line > 3 && !findsNode(recordedSteps[i])
            ? { ...step, line: step.line - 1 }
            : step
        ),
    });
  }

  if (command === 'insert' && recording.case.data.includes(args[0])) {
    const failedComparison = lineOf(operation, 'else if (value > node->value)');
    adjustments.push({
      why:
        `inserting ${args[0]}, already there, the red step: on line ${failedComparison}, ` +
        'the comparison that failed, where C has stopped, not the line that walked to it (or none at the root)',
      apply: (steps) =>
        steps.map((step) =>
          step.nodes.includes('[red]') ? { ...step, line: failedComparison } : step
        ),
    });
    adjustments.push({
      why: `inserting ${args[0]}, already there, the end: the page shows the plain tree twice; treeSteps once`,
      apply: (steps) => {
        const [last, secondLast] = [steps.at(-1), steps.at(-2)];
        expect(
          last,
          `${recording.name}: the page's last two steps, which this adjustment makes one, are the same`
        ).toEqual(secondLast);
        return steps.slice(0, -1);
      },
    });
  }

  return adjustments;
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
    const adjustments = adjustmentsFor(recording, operation);
    const expected = adjustments.reduce((steps, { apply }) => apply(steps), recorded);

    expect(
      written,
      [
        `${name}: treeSteps for ${call} on bst.c after inserting [${data}], every step as line | nodes | edges in the page's notation.`,
        recorded.length === 0
          ? 'The page plays no steps for it, so treeSteps should give none.'
          : `Expected, from the page's recording${adjustments.length ? " with the spec's differences made" : ''}:\n${describeSteps(expected)}`,
        ...adjustments.map(({ why }) => `Difference made: ${why}.`),
        `Actual:\n${describeSteps(written)}`,
        `The run (function:line@depth): ${describeRun(run)}`,
      ].join('\n')
    ).toEqual(expected);
  });
});
