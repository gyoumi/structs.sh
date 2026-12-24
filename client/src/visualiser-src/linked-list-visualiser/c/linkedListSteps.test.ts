import { describe, expect, it } from 'vitest';
import { describeRun } from '../../../Services/compiler/__tests__/treeStepsTestKit';
import {
  describeListOp,
  describeListSteps,
  LIST_FILES,
  LIST_RECORDING_COUNT,
  LIST_RECORDINGS,
  LIST_RECORDINGS_DIR,
  lineIn,
  type ListRecording,
  listSessionWith,
  listStepsFor,
  type WrittenListStep,
  writtenRecording,
} from '../../../Services/compiler/__tests__/listStepsTestKit';
import linkedList from './linked_list.c?session';
import { linkedListSteps } from './linkedListSteps';

// The steps the compiled linked list page shows, against today's page: every
// step of its 27 recordings, with its line, head, row, nodes below and
// pointers, and no differences allowed. Then listSteps' general rules on the
// same runs, which differ only in the page's special cases ("Special cases on
// the linked list page", docs/structs-compiler.md section 15). The list is
// built by the real linked_list.c's append, then the recording's `before`
// operations run, then its operation.

const OPERATIONS = ['prepend', 'append', 'insert', 'search', 'delete'];

const runBoth = async (recording: ListRecording) => {
  const { name, case: c } = recording;
  const open = () => listSessionWith(name, linkedList, c.data, { before: c.before });
  const { command, args } = c.operation;
  const general = listStepsFor(await open(), command, args);
  const page = listStepsFor(await open(), command, args, linkedListSteps);
  return { general, page };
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

describe('linkedListSteps', () => {
  it.each(LIST_RECORDINGS)('gives exactly the page’s steps for $name', async (recording) => {
    const { page } = await runBoth(recording);
    const expected = writtenRecording(recording);
    expect(
      page.written,
      [
        `${context(recording)}: linkedListSteps, every step as line | head | row | below | pointers in the page's notation (e2e/support/list-notation.ts; [accent] is lit, [danger] red)`,
        `Expected, the page's recording:\n${describeListSteps(expected)}`,
        `Actual:\n${describeListSteps(page.written)}`,
        `The run (function:line@depth): ${describeRun(page.run)}`,
      ].join('\n')
    ).toEqual(expected);
  });

  it.each(LIST_RECORDINGS)(
    '$name: each step’s nodes go by place, a node below before the one on the row at its place',
    async (recording) => {
      const { page } = await runBoth(recording);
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

type Adjustment = { why: string; apply: (steps: WrittenListStep[]) => WrittenListStep[] };

/**
 * The page's special cases that apply to this recording, each changing the
 * page's steps into what listSteps' general rules give instead.
 */
const adjustmentsFor = (recording: ListRecording, code: string): Adjustment[] => {
  const { data, operation } = recording.case;
  if (operation.command === 'delete' && operation.args[0] === 0) {
    const first = `${data[0]}`;
    return [
      {
        why: `special case 1, delete of index 0: the node curr starts on (${first}) is the one freed later, so rule 2 makes it lit ([accent]) from the step curr is put on it until it goes; the page leaves it plain`,
        apply: (steps) =>
          steps.map((step, i) => {
            const [cell, ...rest] = step.row.split(' ');
            const isFirst =
              cell === first || cell.startsWith(`${first}→`) || cell.startsWith(`${first}⌒`);
            if (i === steps.length - 1 || !isFirst) return step;
            return {
              ...step,
              row: [`${first}[accent]${cell.slice(first.length)}`, ...rest].join(' '),
            };
          }),
      },
    ];
  }
  if (operation.command === 'search' && data.length === 0) {
    const line = lineIn(code, 'return curr != NULL;');
    return [
      {
        why: `special case 2, search of an empty list: the rules give one step, the empty list on the return (line ${line}); the page plays nothing`,
        apply: () => [{ line, head: 'hidden', row: '', below: '', pointers: '' }],
      },
    ];
  }
  return [];
};

describe('listSteps’ general rules on the page’s recordings', () => {
  it.each(LIST_RECORDINGS)('$name', async (recording) => {
    const { general } = await runBoth(recording);
    const recorded = writtenRecording(recording);
    const adjustments = adjustmentsFor(recording, general.operation.code);
    const expected = adjustments.reduce((steps, { apply }) => apply(steps), recorded);
    expect(
      general.written,
      [
        `${context(recording)}: listSteps, without the page's special cases, every step as line | head | row | below | pointers`,
        `Expected, from the page's recording${adjustments.length ? " with the spec's differences made" : ''}:\n${describeListSteps(expected)}`,
        ...adjustments.map(({ why }) => `Difference made: ${why}.`),
        `Actual:\n${describeListSteps(general.written)}`,
        `The run (function:line@depth): ${describeRun(general.run)}`,
      ].join('\n')
    ).toEqual(expected);
  });

  it('differ from linkedListSteps only for a delete of index 0 and a search of an empty list', async () => {
    const results = await Promise.all(
      LIST_RECORDINGS.map(async (recording) => ({
        name: recording.name,
        ...(await runBoth(recording)),
      }))
    );
    const changed = results
      .filter(({ general, page }) => JSON.stringify(general.steps) !== JSON.stringify(page.steps))
      .map(({ name }) => name);
    const special = LIST_RECORDINGS.filter(
      ({ case: { data, operation } }) =>
        (operation.command === 'delete' && operation.args[0] === 0) ||
        (operation.command === 'search' && data.length === 0)
    ).map(({ name }) => name);
    expect(
      changed,
      'the recordings whose steps linkedListSteps changes from listSteps (whole ListSteps compared), against those that delete index 0 or search an empty list'
    ).toEqual(special);
  });
});
