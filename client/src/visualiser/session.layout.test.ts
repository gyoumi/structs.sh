// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { setUpChainingEnvironment } from '@/test/hashChains';
import {
  attach,
  COMMAND,
  emptyOf,
  STRATEGIES,
  withDel,
  type Strategy,
} from '@/test/hashTablePicker';
import { resetCanvases } from '@/test/hashTableVisualiser';
import { canvasThemes } from './canvasThemes';
import { VisualiserSession } from './session';

/**
 * When a run fits the stage again, by moving on the snapshot's `layoutVersion` ("A switch between a row and a column" in
 * 11d, section 28 of docs/structs-compiler.md). A switch of the hash table's strategy does only when the buckets go from
 * a row to a column or back, on an empty table too. One between two rows leaves the stage alone, as an insert does.
 * Commands with no timeline, such as sorting's append and delete, still do.
 */

setUpChainingEnvironment();

beforeEach(resetCanvases);

const layoutOf = (strategy: Strategy) => (strategy === 'chaining' ? 'column' : 'row');

const PAIRS = STRATEGIES.flatMap((from) => STRATEGIES.map((to) => ({ from, to })));
const STARTS = [
  { table: 'an empty table', stateOf: emptyOf },
  { table: 'a table with keys', stateOf: withDel },
];

/** How far `act` moves the session's layoutVersion on. */
const movedOnBy = (session: VisualiserSession, act: () => void) => {
  const before = session.getSnapshot().layoutVersion;
  act();
  return session.getSnapshot().layoutVersion - before;
};

describe.each(STARTS)('a switch of strategy on $table', ({ table, stateOf }) => {
  it.each(PAIRS)('from $from to $to fits the stage again only if the layout changes', (pair) => {
    const { from, to } = pair;
    const what = `${table} under ${from}, run('${COMMAND[to]}')`;
    const session = attach(stateOf(from), `${table} under ${from}`);
    let answer = 'not run';
    const moved = movedOnBy(session, () => {
      answer = session.run(COMMAND[to], []);
    });
    session.dispose();
    expect(
      { answer, moved },
      `${what}: it should run, and layoutVersion should move on by 1 only from a row to a column or back. This one goes from a ${layoutOf(from)} to a ${layoutOf(to)}`
    ).toEqual({ answer: '', moved: layoutOf(from) === layoutOf(to) ? 0 : 1 });
  });
});

describe('what else leaves the stage alone, or fits it again', () => {
  it('a theme change, a skip to the end and an insert after a switch leave it alone', () => {
    const session = attach(withDel('chaining'), 'a chained table');
    session.run(COMMAND.linear, []);
    const moved = {
      retheme: movedOnBy(session, () => session.retheme(canvasThemes.dark)),
      finish: movedOnBy(session, session.finish),
      insert: movedOnBy(session, () => {
        session.run('insert', ['33']);
      }),
    };
    session.dispose();
    expect(
      moved,
      'a chained table switched to linear probing, then a theme change, finish() and insert(33): how far each moves layoutVersion on'
    ).toEqual({ retheme: 0, finish: 0, insert: 0 });
  });

  it('a refused switch leaves it alone', () => {
    const chains = Array.from({ length: 11 }, (_, b) => (b === 0 ? [0, 11, 22, 33] : [b]));
    const session = attach({ strategy: 'chaining', chains }, 'a chained table of 14 keys');
    let answer = '';
    const moved = movedOnBy(session, () => {
      answer = session.run(COMMAND.linear, []);
    });
    session.dispose();
    expect(
      { refused: answer !== '', moved },
      `14 chained keys, run('switchToLinear'), which has room for 11: it answered "${answer}"`
    ).toEqual({ refused: true, moved: 0 });
  });

  it('Clear fits it again', () => {
    const session = attach(withDel('linear'), 'a linear table');
    const moved = movedOnBy(session, session.clear);
    session.dispose();
    expect(moved, 'a linear table, clear(): how far it moves layoutVersion on').toBe(1);
  });

  it.each([
    { command: 'append', args: ['9'], want: 1 },
    { command: 'delete', args: ['3'], want: 1 },
    { command: 'bubble', args: [], want: 0 },
  ])("sorting's $command moves it on by $want", ({ command, args, want }) => {
    const session = new VisualiserSession();
    session.attach('Sorting Algorithms', canvasThemes.light, [5, 3, 8], undefined, true);
    let answer = 'not run';
    const moved = movedOnBy(session, () => {
      answer = session.run(command, args);
    });
    session.dispose();
    expect(
      { answer, moved },
      `sorting [5, 3, 8], run('${command}', ${JSON.stringify(args)}): only a command with no timeline fits the stage again`
    ).toEqual({ answer: '', moved: want });
  });
});
