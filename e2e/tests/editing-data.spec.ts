import { test, expect } from '../support/visualiser-test';
import { StagePlayback, WIDE } from '../support/stage-playback';
import { ADD_SEVEN, SHELL_RUNS } from '../support/shell-topics';
import type { TopicSlug } from '../support/topics';

/** Insert at index runs refused on the list 10 20 30, and the boxes each refusal should mark invalid. */
const refusals: { title: string; input: string; args: (number | string)[]; error: string; invalid: string[] }[] = [
  {
    title: 'an index out of range marks only the Index box',
    input: 'Value 5 and Index 9',
    args: [5, 9],
    error: 'Index needs to be between 0 and 3.',
    invalid: ['Index'],
  },
  {
    title: 'an empty box marks only the empty box',
    input: 'Value 5 and the Index box left empty',
    args: [5],
    error: 'Fill in every box first.',
    invalid: ['Index'],
  },
  {
    title: 'a value out of range marks only the Value box',
    input: 'Value 150 and Index 1',
    args: [150, 1],
    error: 'Values need to be between 0 and 99.',
    invalid: ['Value'],
  },
  {
    title: 'a value that is not a whole number marks only the Value box',
    input: 'Value abc and Index 0',
    args: ['abc', 0],
    error: 'Use whole numbers only.',
    invalid: ['Value'],
  },
  {
    title: 'an empty box marks only the empty box even when another box is not a whole number',
    input: 'Value abc and the Index box left empty',
    args: ['abc'],
    error: 'Fill in every box first.',
    invalid: ['Index'],
  },
];

/**
 * Every operation in each topic's menu, with arguments, run on the cleared (empty) structure. `refused` is
 * today's message where the run is refused; every other run goes ahead. What each run draws on an empty
 * structure is pinned elsewhere; here only that it runs without a console error and the page stays usable.
 */
const onEmpty: Record<string, { command: string; args: (number | string)[]; refused?: string }[]> = {
  'linked-lists': [
    { command: 'append', args: [40] },
    { command: 'prepend', args: [5] },
    { command: 'insert', args: [15, 0] },
    { command: 'delete', args: [0], refused: 'The list is empty, so there is nothing to remove.' },
    { command: 'search', args: [20] },
  ],
  'binary-search-trees': [
    { command: 'insert', args: [25] },
    { command: 'delete', args: [20] },
    { command: 'rotateLeft', args: [20] },
    { command: 'rotateRight', args: [20] },
    { command: 'inorderTraversal', args: [] },
    { command: 'preorderTraversal', args: [] },
    { command: 'postorderTraversal', args: [] },
  ],
  'avl-trees': [
    { command: 'insert', args: [25] },
    { command: 'delete', args: [20] },
    { command: 'inorderTraversal', args: [] },
    { command: 'preorderTraversal', args: [] },
    { command: 'postorderTraversal', args: [] },
  ],
  'sorting-algorithms': [
    { command: 'append', args: ['60 70'] },
    { command: 'delete', args: ['10'] },
    { command: 'bubble', args: [] },
    { command: 'insertion', args: [] },
    { command: 'selection', args: [] },
    { command: 'merge', args: [] },
    { command: 'quick', args: [] },
  ],
};

test.describe('editing data', () => {
  test.use({ viewport: WIDE });

  test.describe('on the list 10 20 30', () => {
    test.beforeEach(async ({ visualiser }) => {
      await visualiser.open('linked-lists', [10, 20, 30]);
    });

    test('an out-of-range value shows an error and changes nothing', async ({ visualiser }) => {
      await visualiser.run('append', 150);
      await expect.poll(() => visualiser.operationError('append'), { message: 'On the list 10 20 30, Append 150 should show an error' }).not.toBe('');
      await expect.poll(() => visualiser.values(), { message: 'On the list 10 20 30, Append 150 is refused: the values drawn should not change' }).toEqual([10, 20, 30]);
    });

    test('a missing value shows an error and changes nothing', async ({ visualiser }) => {
      await visualiser.run('append');
      await expect.poll(() => visualiser.operationError('append'), { message: 'On the list 10 20 30, Append with the Value box empty should show an error' }).not.toBe('');
      await expect.poll(() => visualiser.values(), { message: 'On the list 10 20 30, Append with no value is refused: the values drawn should not change' }).toEqual([10, 20, 30]);
    });

    for (const { title, input, args, error, invalid } of refusals) {
      test(title, async ({ visualiser }) => {
        await visualiser.run('insert', ...args);
        await expect
          .poll(() => visualiser.operationError('insert'), {
            message: `On the list 10 20 30, Insert at index with ${input} should be refused with this error`,
          })
          .toBe(error);
        await expect
          .poll(() => visualiser.invalidBoxes(), {
            message: `On the list 10 20 30, Insert at index with ${input} is refused with "${error}". Only the ${invalid.join(' and ')} box should be marked invalid (aria-invalid="true", red outline); received the labels of every box marked invalid`,
          })
          .toEqual(invalid);
      });
    }

    test('typing in a box clears the invalid mark', async ({ visualiser }) => {
      await visualiser.run('insert', 5, 9);
      await expect.poll(() => visualiser.operationError('insert'), { message: 'On the list 10 20 30, Insert at index with Value 5 and Index 9 should show an error' }).not.toBe('');
      await visualiser.typeInBox('Index', '1');
      await expect
        .poll(() => visualiser.invalidBoxes(), {
          message: 'After a refused Insert at index (Value 5, Index 9 on the list 10 20 30), typing 1 in the Index box should clear the error, so no box stays marked invalid',
        })
        .toEqual([]);
    });
  });

  for (const op of SHELL_RUNS) {
    const topic: TopicSlug = op.topic;
    const where = `/visualiser/${topic} [${op.data.join(', ')}]`;

    test.describe(topic, () => {
      test.beforeEach(async ({ visualiser }) => {
        await visualiser.open(topic, op.data);
      });

      test('new data replaces the current data with 5 to 12 different random values', async ({ visualiser }) => {
        let previous = op.before;
        for (const times of ['once', 'twice']) {
          const ctx = `${where}, New pressed ${times}`;
          await visualiser.createNew();
          await expect
            .poll(() => visualiser.values(), { message: `${ctx}: the values drawn should change from [${previous.join(', ')}]` })
            .not.toEqual(previous);
          await visualiser.waitForDrawingToSettle();
          const drawn = await visualiser.values();
          // New draws 8 to 12 random numbers from 1 to 99 and drops repeats, so fewer than 5 is all but impossible.
          expect(drawn.length, `${ctx}: should draw 5 to 12 values (drew [${drawn.join(', ')}])`).toBeGreaterThanOrEqual(5);
          expect(drawn.length, `${ctx}: should draw 5 to 12 values (drew [${drawn.join(', ')}])`).toBeLessThanOrEqual(12);
          expect(new Set(drawn).size, `${ctx}: the values drawn should all differ (drew [${drawn.join(', ')}])`).toBe(drawn.length);
          expect(drawn.filter((value) => value < 1 || value > 99), `${ctx}: every value drawn should be from 1 to 99 (drew [${drawn.join(', ')}])`).toEqual([]);
          previous = drawn;
        }
      });

      test('clearing removes every value and the run', async ({ page, visualiser }) => {
        await visualiser.runToEnd(op.command, ...op.args);
        await visualiser.clear();
        await expect.poll(() => visualiser.values(), { message: `${op.name}, then Clear: nothing should be drawn` }).toEqual([]);
        await new StagePlayback(page).expectState(
          { button: 'Play', step: 'No steps yet' },
          `${op.name}, then Clear: the run should be dropped`,
        );
        expect(await visualiser.narration(), `${op.name}, then Clear: the code panel should narrate nothing`).toBe('');
        expect(await visualiser.codeListing(), `${op.name}, then Clear: the code panel should show no code`).toEqual([]);
      });

      for (const { command, args, refused } of onEmpty[topic]) {
        test(`${command} runs on the cleared structure${refused ? ', or is refused with a message' : ''}, and the page stays usable`, async ({ page, visualiser }) => {
          const playback = new StagePlayback(page);
          const ctx = `${where}, Clear, then ${command}(${args.join(', ')})`;
          await visualiser.clear();
          await expect.poll(() => visualiser.values(), { message: `${where}, then Clear: nothing should be drawn` }).toEqual([]);
          await visualiser.transport.setSpeed(5);
          await visualiser.run(command, ...args);
          await expect
            .poll(async () => (await playback.state(ctx)).button, { timeout: 30_000, message: `${ctx}: the run should end by itself (no Pause offered)` })
            .not.toBe('Pause');
          expect(await visualiser.operationError(command), `${ctx}: ${refused ? 'should be refused with this message' : 'should run without an error message'}`).toBe(refused ?? '');

          const seven = ADD_SEVEN[topic];
          const usable = `${ctx}, then ${seven.command}(${seven.args.join(', ')})`;
          await visualiser.run(seven.command, ...seven.args);
          expect(await visualiser.operationError(seven.command), `${usable}: should run without an error message`).toBe('');
          await expect
            .poll(() => visualiser.values(), { timeout: 30_000, message: `${usable}: the page should still work, and 7 should be drawn` })
            .toContain(7);
        });
      }
    });
  }

});
