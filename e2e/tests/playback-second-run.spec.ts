import { test, expect } from '../support/visualiser-test';
import { StagePlayback, WIDE } from '../support/stage-playback';
import type { TopicSlug } from '../support/topics';

/**
 * What happens today when a second operation is run while the first still plays: the first jumps to its
 * end and keeps its result, and the second plays from there. Back to the start then shows the data after
 * the first operation, not before it. Recorded from today's build at 0.25×, with the first run between 10%
 * and 100% when the second starts. Each test first times the first operation on its own at 0.25×, and
 * requires the second to take over in under half that time, so a second run queued behind the first fails.
 */
const cases: {
  topic: TopicSlug;
  data: number[];
  first: { command: string; args: (number | string)[] };
  second: { command: string; args: (number | string)[]; narration: string; steps: number };
  /** The values drawn after Back to the start: the first operation's result. */
  afterFirst: number[];
  /** The values drawn once the second operation has ended. */
  afterBoth: number[];
}[] = [
  {
    topic: 'linked-lists',
    data: [10, 20, 30],
    first: { command: 'append', args: [40] },
    second: { command: 'prepend', args: [5], narration: 'Prepend 5', steps: 4 },
    afterFirst: [10, 20, 30, 40],
    afterBoth: [5, 10, 20, 30, 40],
  },
  {
    topic: 'binary-search-trees',
    data: [20, 10, 30],
    first: { command: 'insert', args: [25] },
    second: { command: 'insert', args: [5], narration: 'Insert 5', steps: 6 },
    afterFirst: [10, 20, 25, 30],
    afterBoth: [5, 10, 20, 25, 30],
  },
  {
    topic: 'avl-trees',
    data: [20, 10, 30],
    first: { command: 'insert', args: [25] },
    second: { command: 'insert', args: [5], narration: 'Insert 5', steps: 10 },
    afterFirst: [10, 20, 25, 30],
    afterBoth: [5, 10, 20, 25, 30],
  },
  {
    topic: 'sorting-algorithms',
    data: [30, 10, 20],
    first: { command: 'bubble', args: [] },
    second: { command: 'selection', args: [], narration: 'Selection sort', steps: 11 },
    afterFirst: [10, 20, 30],
    afterBoth: [10, 20, 30],
  },
];

test.describe('a second operation run while one plays', () => {
  test.use({ viewport: WIDE });

  for (const { topic, data, first, second, afterFirst, afterBoth } of cases) {
    test(`${topic}: the first operation ends at once and keeps its result, and the second plays from there`, async ({ page, visualiser }) => {
      const playback = new StagePlayback(page);
      const ctx = `/visualiser/${topic} [${data.join(', ')}] at 0.25×, ${first.command}(${first.args.join(', ')}) playing, then ${second.command}(${second.args.join(', ')})`;

      const solo = `/visualiser/${topic} [${data.join(', ')}] at 0.25×, ${first.command}(${first.args.join(', ')}) on its own`;
      await visualiser.open(topic, data);
      await visualiser.transport.setSpeed(0.25);
      const soloStart = Date.now();
      await visualiser.run(first.command, ...first.args);
      await expect
        .poll(async () => (await playback.state(solo)).button, { intervals: [100], timeout: 70_000, message: `${solo}: should play to its end (Replay offered)` })
        .toBe('Replay');
      const alone = Date.now() - soloStart;

      await visualiser.open(topic, data);
      await visualiser.transport.setSpeed(0.25);
      const start = Date.now();
      await visualiser.run(first.command, ...first.args);
      await expect
        .poll(() => visualiser.progress(), { intervals: [50], message: `${ctx}: the first run should pass 10% before the second starts` })
        .toBeGreaterThanOrEqual(10);
      const firstAt = await playback.state(ctx);
      expect(firstAt.button, `${ctx}: the first run should still be playing (Pause offered) when the second starts`).toBe('Pause');

      await visualiser.run(second.command, ...second.args);
      const soon = { intervals: [50], timeout: 3_000 };
      await expect
        .poll(() => visualiser.narration(), { ...soon, message: `${ctx}: within 3 s of Run, the narration should name the second operation` })
        .toBe(second.narration);
      await expect
        .poll(async () => (await playback.position(ctx))?.of, {
          ...soon,
          message: `${ctx}: within 3 s of Run, the readout should count the second operation's steps (first was at "${firstAt.step}")`,
        })
        .toBe(second.steps);
      const tookOver = Date.now() - start;
      expect(
        tookOver,
        `${ctx}: the second operation took over ${tookOver} ms after the first started, which on its own plays for ${alone} ms; it should take over while the first would still be playing (in under half that), not wait for it to end`,
      ).toBeLessThan(alone / 2);
      expect((await playback.state(ctx)).button, `${ctx}: the second operation should be playing (Pause offered)`).toBe('Pause');

      await visualiser.transport.skipToEnd(ctx);
      await expect
        .poll(() => visualiser.values(), { message: `${ctx}, then Skip to the end: the values drawn should be both operations' result` })
        .toEqual(afterBoth);
      await visualiser.transport.rewind();
      await expect
        .poll(() => visualiser.values(), {
          message: `${ctx}, then Back to the start: the values drawn should be the first operation's finished result (it was cut short, but its result is kept), not the data from before it [${data.join(', ')}]`,
        })
        .toEqual(afterFirst);
    });
  }
});
