import { describe, expect, it } from 'vitest';
import { describeRun } from './__tests__/treeStepsTestKit';
import {
  describeListOp,
  describeListSteps,
  LIST_FILES,
  LIST_RECORDING_COUNT,
  LIST_RECORDINGS,
  LIST_RECORDINGS_DIR,
  type ListRecording,
  listSessionWith,
  listStepsFor,
  writtenRecording,
} from './__tests__/listStepsTestKit';
import linkedList from '../../visualiser-src/linked-list-visualiser/c/linked_list.c?session';

// listSteps' general rules against the linked list page's own steps: every step
// of its 27 recordings, with its line, head, row, nodes below and pointers, and
// no differences allowed. The list is built by the real linked_list.c's append,
// then the recording's `before` operations run, then its operation.

const OPERATIONS = ['prepend', 'append', 'insert', 'search', 'delete'];

const run = async ({ name, case: { data, before, operation } }: ListRecording) => {
  const session = await listSessionWith(name, linkedList, data, { before });
  return listStepsFor(session, operation.command, operation.args);
};

const context = ({ name, case: c }: ListRecording) =>
  `${name}: linked_list.c ${describeListOp(c.operation)} on [${c.data}]${c.before.length ? ` after ${c.before.map(describeListOp).join(', ')}` : ''}`;

describe('the linked list page’s recordings', () => {
  it(`are all ${LIST_RECORDING_COUNT} files, each an operation linked_list.c has`, () => {
    expect(LIST_FILES.length, `the .json files in e2e/fixtures/${LIST_RECORDINGS_DIR}`).toBe(
      LIST_RECORDING_COUNT
    );
    LIST_RECORDINGS.forEach(({ name, case: c, played }) => {
      [...c.before, c.operation].forEach(({ command }) =>
        expect(OPERATIONS, `${name}: linked_list.c has a function for ${command}`).toContain(
          command
        )
      );
      played.steps.forEach(({ drawing }, i) =>
        expect(drawing.stray, `${name}, step ${i + 1}: anything else drawn on the page`).toBe('')
      );
    });
  });
});

describe('listSteps against the linked list page’s recordings', () => {
  it.each(LIST_RECORDINGS)('gives exactly the page’s steps for $name', async (recording) => {
    const page = await run(recording);
    const expected = writtenRecording(recording);
    expect(
      page.written,
      [
        `${context(recording)}: listSteps, every step as line | head | row | below | pointers in the page's notation (e2e/support/list-notation.ts; [accent] is lit, [danger] red)`,
        `Expected, the page's recording:\n${describeListSteps(expected)}`,
        `Actual:\n${describeListSteps(page.written)}`,
        `The run (function:line@depth): ${describeRun(page.run)}`,
      ].join('\n')
    ).toEqual(expected);
  });

  it.each(LIST_RECORDINGS)(
    '$name: each step’s nodes go by place, a node below before the one on the row at its place',
    async (recording) => {
      const page = await run(recording);
      const order = (step: (typeof page.steps)[number]) =>
        step.nodes.map((n) => `${n.value}${n.at === 'below' ? ' below' : ''}@${n.place}`);
      const wrong = page.steps.flatMap((step, i) => {
        const sorted = [...step.nodes].sort(
          (a, b) => a.place - b.place || (a.at === b.at ? 0 : a.at === 'below' ? -1 : 1)
        );
        return sorted.every((n, k) => n === step.nodes[k])
          ? []
          : [`step ${i + 1}: [${order(step).join(', ')}]`];
      });
      expect(wrong, `${context(recording)}: steps whose nodes are out of order`).toEqual([]);
    }
  );
});
