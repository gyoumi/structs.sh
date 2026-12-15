// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { HashSlot } from '@/Services/crumbs/crumbs';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { describeChains, type Chains } from '@/test/hashChains';
import {
  expectedValues,
  K,
  resetCanvases,
  setUpHashTableEnvironment,
  show,
} from '@/test/hashTableVisualiser';
import {
  attach,
  builtOf,
  COMMAND,
  describeState,
  drawing,
  emptyOf,
  expectDrawnEmpty,
  generatedProblems,
  runToEnd,
  slotsIn,
  STRATEGIES,
  withDel,
  type Strategy,
} from '@/test/hashTablePicker';

/**
 * Switching the hash table's collision strategy with the picker's commands (docs/hash-table-v2.md,
 * step 3b): a switch on an empty table changes the strategy, drawn as that strategy's empty table,
 * and a following insert, Clear or New uses it. Until step 3c, a switch on a table with keys leaves
 * the table and strategy as they were. The commands themselves, emptyVariantState, Clear and New are
 * in hashTablePicker.test.ts.
 *
 * Everything runs through VisualiserSession, as the page does, against the real crumbs.wasm.
 * Needs `pnpm run crumbs` first.
 */

setUpHashTableEnvironment();

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
});

afterEach(() => setCanvasTheme());

// ---------------------------------------------------------------------------------------------
// Switching strategy.

describe('a switch on an empty table changes the strategy', () => {
  const PAIRS = STRATEGIES.flatMap((from) =>
    STRATEGIES.map((to) => ({ from, to, command: COMMAND[to] }))
  );

  it.each(PAIRS)(
    "session.run('$command') on an empty $from table gives an empty $to table, drawn as one",
    ({ from, to, command }) => {
      const what = `an empty ${from} table, run('${command}') then finish()`;
      const session = attach(emptyOf(from), `an empty ${from} table`);
      expect(
        runToEnd(session, command, [], what),
        `${what}: run() should return '' (no error)`
      ).toBe('');
      const seen = drawing();
      expect(
        session.state,
        `${what}: want an empty ${to} table, got ${describeState(session.state)}`
      ).toEqual(emptyOf(to));
      expect(session.data, `${what}: data`).toEqual([]);
      session.dispose();
      expectDrawnEmpty(seen, to, what);
    }
  );

  it.each([
    {
      from: 'linear' as Strategy,
      to: 'double' as Strategy,
      keys: [0, 11],
      want: '11 in bucket 3 (h₂(11) = 7 − 11 % 7 = 3), not 1 as linear probing puts it',
      check: (state: unknown) => (state as { slots?: HashSlot[] }).slots?.[3],
      expected: K(11),
    },
    {
      from: 'linear' as Strategy,
      to: 'quadratic' as Strategy,
      keys: [0, 11, 22],
      want: '22 in bucket 4 (0 + 2²), not 2 as linear probing puts it',
      check: (state: unknown) => (state as { slots?: HashSlot[] }).slots?.[4],
      expected: K(22),
    },
    {
      from: 'linear' as Strategy,
      to: 'chaining' as Strategy,
      keys: [0, 11],
      want: '0 then 11 in chain 0',
      check: (state: unknown) => (state as { chains?: Chains }).chains?.[0],
      expected: [0, 11],
    },
    {
      from: 'chaining' as Strategy,
      to: 'linear' as Strategy,
      keys: [0, 11, 22],
      want: '22 in bucket 2 (0 + 2)',
      check: (state: unknown) => (Array.isArray(state) ? (state as HashSlot[])[2] : undefined),
      expected: K(22),
    },
    {
      from: 'double' as Strategy,
      to: 'quadratic' as Strategy,
      keys: [0, 11, 22],
      want: '22 in bucket 4 (0 + 2²), not 6 as double hashing puts it',
      check: (state: unknown) => (state as { slots?: HashSlot[] }).slots?.[4],
      expected: K(22),
    },
  ])(
    'after switching an empty $from table to $to, inserting $keys probes by $to: $want',
    ({ from, to, keys, want, check, expected }) => {
      const session = attach(emptyOf(from), `an empty ${from} table`);
      const switched = `an empty ${from} table, run('${COMMAND[to]}')`;
      expect(runToEnd(session, COMMAND[to], [], switched), `${switched}: run()`).toBe('');
      keys.forEach((key) => {
        expect(
          runToEnd(session, 'insert', [String(key)], `${switched}, insert(${key})`),
          `${switched}, insert(${key}): run()`
        ).toBe('');
      });
      const what = `${switched}, then insert ${keys.join(', ')}, gave ${describeState(session.state)}`;
      expect(check(session.state), `${what}: want ${want}`).toEqual(expected);
      expect(
        session.state,
        `${what}: want the ${to} table crumbs.wasm builds from ${keys.join(', ')}`
      ).toEqual(builtOf(to, keys));
      session.dispose();
    }
  );

  it.each(STRATEGIES.filter((s) => s !== 'linear'))(
    'after switching an empty linear table to %s, Clear and New keep that strategy',
    (to) => {
      const session = attach(emptyOf('linear'), 'an empty linear table');
      const switched = `an empty linear table, run('${COMMAND[to]}')`;
      expect(runToEnd(session, COMMAND[to], [], switched), `${switched}: run()`).toBe('');
      session.generate();
      const problems = generatedProblems(to, session.state);
      expect(
        problems,
        `${switched}, then session.generate() gave ${describeState(session.state)}: problems ${show(problems)}`
      ).toEqual([]);
      session.clear();
      expect(
        session.state,
        `${switched}, then generate() and clear(): want an empty ${to} table, got ${describeState(session.state)}`
      ).toEqual(emptyOf(to));
      session.dispose();
    }
  );
});

describe('3b interim, replaced by 3c: a switch on a table with keys leaves it as it was', () => {
  const PAIRS = STRATEGIES.flatMap((from) =>
    STRATEGIES.filter((to) => to !== from).map((to) => ({ from, to, command: COMMAND[to] }))
  );

  it.each(PAIRS)(
    "[3b interim] session.run('$command') on a $from table with keys changes neither the table nor its strategy",
    ({ from, command }) => {
      const start = withDel(from);
      const what = `a ${from} table ${describeState(start)}, run('${command}') then finish() (3b: re-inserting is step 3c's)`;
      const session = attach(start, `a ${from} table`);
      runToEnd(session, command, [], what);
      expect(session.state, `${what}: snapshot, strategy and keys unchanged`).toEqual(start);
      const seen = drawing();
      if (from === 'chaining') {
        expect(seen.chains, `${what}: chains drawn unchanged`).toEqual(
          describeChains((start as { chains: Chains }).chains)
        );
      } else {
        expect(seen.values, `${what}: buckets drawn unchanged`).toEqual(
          slotsIn(start).map(expectedValues)
        );
      }
      session.dispose();
    }
  );
});
