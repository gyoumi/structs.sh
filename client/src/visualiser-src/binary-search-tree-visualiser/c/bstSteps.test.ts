import { describe, expect, it } from 'vitest';
import {
  FUNCTIONS,
  type Recording,
  RECORDINGS,
  writtenRecording,
} from '../../../Services/compiler/__tests__/pageRecordings';
import {
  describeRun,
  describeSteps,
  sessionWith,
  stepsFor,
  treeOf,
  written,
} from '../../../Services/compiler/__tests__/treeStepsTestKit';
import bst from './bst.c?session';
import { bstSteps } from './bstSteps';

// The steps the BST page shows, against its 63 recordings: every step, with its
// line, nodes and edges, and no differences allowed. The one special case that
// treeSteps' general rules don't cover is in docs/structs-compiler.md, section 6.

const run = async ({ name, case: { data, operation: page } }: Recording) => {
  const session = await sessionWith(name, bst, 'insert', data);
  const general = stepsFor(session, FUNCTIONS[page.command], ...page.args);
  const steps = bstSteps(general.run, general.operation, treeOf(session));
  return { ...general, onPage: steps.map(written) };
};

describe('bstSteps', () => {
  it.each(RECORDINGS)('gives exactly the page’s steps for $name', async (recording) => {
    const { command, args } = recording.case.operation;
    const { run: operationRun, onPage } = await run(recording);
    const expected = writtenRecording(recording);
    expect(
      onPage,
      [
        `${recording.name}: ${command}(${args}) on [${recording.case.data}], every step as line | nodes | edges`,
        `Expected, the page's recording:\n${describeSteps(expected)}`,
        `Actual:\n${describeSteps(onPage)}`,
        `The run (function:line@depth): ${describeRun(operationRun)}`,
      ].join('\n')
    ).toEqual(expected);
  });

  it('changes treeSteps’ steps only for a delete that finds its value', async () => {
    const results = await Promise.all(
      RECORDINGS.map(async (recording) => ({ name: recording.name, ...(await run(recording)) }))
    );
    const changed = results
      .filter(({ written: general, onPage }) => JSON.stringify(general) !== JSON.stringify(onPage))
      .map(({ name }) => name);
    const finds = RECORDINGS.filter(
      ({ case: { data, operation } }) =>
        operation.command === 'delete' && data.includes(operation.args[0])
    ).map(({ name }) => name);
    expect(
      changed,
      'the recordings bstSteps changes, against those that delete a value in the tree'
    ).toEqual(finds);
  });
});
