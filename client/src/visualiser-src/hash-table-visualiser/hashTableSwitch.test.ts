// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { shareLink } from '@/visualiser/topics';
import { setUpChainingEnvironment } from '@/test/hashChains';
import { resetCanvases, show, T, table } from '@/test/hashTableVisualiser';
import {
  attach,
  builtOf,
  COMMAND,
  describeState,
  drawing,
  emptyOf,
  expectDrawnEmpty,
  keysIn,
  STRATEGIES,
  strategyIn,
  withDel,
} from '@/test/hashTablePicker';
import GraphicalHashTable from './data-structure/GraphicalHashTable';

/**
 * The commands the hash table's strategy picker runs (11c in section 28 of docs/structs-compiler.md), a switch on a
 * table with no keys, and what comes after a switch: an insert, Clear, New and the share link all use the new strategy.
 * A switch on a table with keys is in hashTableReinsert.test.ts, and one that is refused in hashTableRefusal.test.ts.
 * Which switches fit the stage again is in session.layout.test.ts. Everything runs through VisualiserSession, as the page does.
 */

setUpChainingEnvironment();

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
});

afterEach(() => setCanvasTheme());

const PAIRS = STRATEGIES.flatMap((from) => STRATEGIES.map((to) => ({ from, to })));

it('documentation: the four switches take no arguments, are hidden from the menu and play as a run does', () => {
  const { documentation } = new GraphicalHashTable();
  const seen = Object.fromEntries(
    Object.entries(documentation).map(([command, { args, menu, noTimeline }]) => [
      command,
      { args, menu: menu ?? 'shown', noTimeline: noTimeline ?? false },
    ])
  );
  const operation = { args: ['value'], menu: 'shown', noTimeline: false };
  const change = { args: [], menu: 'hidden', noTimeline: false };
  expect(seen, 'GraphicalHashTable.documentation, by command').toEqual({
    insert: operation,
    search: operation,
    delete: operation,
    switchToLinear: change,
    switchToQuadratic: change,
    switchToDouble: change,
    switchToChaining: change,
  });
});

describe('a switch on a table with no keys draws the new strategy’s empty table', () => {
  it.each(PAIRS)('from an empty $from table to $to: no steps and no code', ({ from, to }) => {
    const what = `an empty ${from} table, run('${COMMAND[to]}')`;
    const session = attach(emptyOf(from), `an empty ${from} table`);
    expect(session.run(COMMAND[to], []), `${what}: no message, as it isn't refused`).toBe('');
    const { stepCount, code, line, lastRun } = session.getSnapshot();
    expect({ stepCount, code, line }, `${what}: the run has no steps and no code`).toEqual({
      stepCount: 0,
      code: [],
      line: null,
    });
    expect(lastRun, `${what}: the run the narration names`).toMatchObject({
      command: COMMAND[to],
      args: [],
    });
    const seen = drawing();
    expect(session.state, `${what}: the saved state, an empty ${to} table`).toEqual(emptyOf(to));
    session.dispose();
    expectDrawnEmpty(seen, to, what);
  });

  it.each(PAIRS.filter(({ from, to }) => from !== 'chaining' && from !== to))(
    'from a $from table of DEL marks alone to $to: the marks go',
    ({ from, to }) => {
      const slots = table({ 0: T, 4: T, 10: T });
      const start = from === 'linear' ? slots : { strategy: from, slots };
      const what = `a ${from} table with DEL in 0, 4 and 10 and no keys, run('${COMMAND[to]}')`;
      const session = attach(start, `a ${from} table of DEL marks`);
      expect(session.run(COMMAND[to], []), `${what}: no message`).toBe('');
      expect(session.getSnapshot().stepCount, `${what}: no steps, as it has no keys`).toBe(0);
      const seen = drawing();
      expect(session.state, `${what}: the saved state`).toEqual(emptyOf(to));
      session.dispose();
      expectDrawnEmpty(seen, to, what);
    }
  );
});

describe('after a switch, the page uses the new strategy', () => {
  it.each(PAIRS)(
    'from an empty $from table to $to: 0, 11 and 22 go where $to puts them',
    ({ from, to }) => {
      const session = attach(emptyOf(from), `an empty ${from} table`);
      const what = `an empty ${from} table, run('${COMMAND[to]}'), then insert 0, 11 and 22`;
      const answers = [session.run(COMMAND[to], [])].concat(
        ['0', '11', '22'].map((key) => session.run('insert', [key]))
      );
      expect(answers, `${what}: no message from any of the four runs`).toEqual(['', '', '', '']);
      expect(session.state, `${what}: got ${describeState(session.state)}`).toEqual(
        builtOf(to, [0, 11, 22])
      );
      session.dispose();
    }
  );

  it.each(PAIRS)(
    'from a $from table with keys to $to: an insert, the link, New and Clear keep it',
    ({ from, to }) => {
      const start = withDel(from);
      const keys = keysIn(start);
      const what = `${describeState(start)}, run('${COMMAND[to]}')`;
      const session = attach(start, `a ${from} table`);
      expect(session.run(COMMAND[to], []), `${what}: no message`).toBe('');
      const link = shareLink('hash-tables', session.state, '').split('/').at(-1) ?? '';
      const letter = { linear: 's', quadratic: 'q', double: 'd', chaining: 'c' }[to];
      expect(link[0], `${what}: Copy link gives ${link}, which starts with ${to}'s letter`).toBe(
        letter
      );

      expect(session.run('insert', ['33']), `${what}, insert(33): no message`).toBe('');
      expect(session.state, `${what}, insert(33): the keys ${show(keys)} and then 33`).toEqual(
        builtOf(to, [...keys, 33])
      );

      session.generate();
      const made = session.state;
      expect(strategyIn(made), `${what}, New: gave ${describeState(made)}`).toBe(to);
      expect([5, 6], `${what}, New: how many keys ${describeState(made)} has`).toContain(
        keysIn(made).length
      );
      session.clear();
      expect(session.state, `${what}, Clear: an empty ${to} table`).toEqual(emptyOf(to));
      expect(session.getSnapshot().lastRun, `${what}, Clear: no run left to narrate`).toBe(null);
      session.dispose();
    }
  );
});
