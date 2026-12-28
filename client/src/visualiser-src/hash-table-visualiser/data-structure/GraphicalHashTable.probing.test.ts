// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashTableCode } from '@/test/hashTableCode';
import { hashTableAnswer, tableFrom } from '@/test/hashTableModel';
import { callText, CAPACITY, del, find, type HashOp, ins, STRATEGIES } from '@/test/hashTables';
import {
  allShownValues,
  expectedValues,
  K,
  pictureOf,
  play,
  resetCanvases,
  setUpHashTableEnvironment,
  show,
  T,
  table,
} from '@/test/hashTableVisualiser';
import { createRng } from '@/test/sortingParity';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { VisualiserSession } from '@/visualiser/session';
import { shareLink } from '@/visualiser/topics';
import type { HashSlot, ProbingStrategy } from '../c/hashTableStep';
import GraphicalHashTable from './GraphicalHashTable';

// The strategy a table keeps ("State and links" in section 28 of docs/structs-compiler.md): from loadSlots or a saved
// state, through operations, and through the page's Clear and New.

setUpHashTableEnvironment();

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
});

afterEach(() => {
  vi.restoreAllMocks();
  setCanvasTheme();
});

const PROBING = ['quadratic', 'double'] as const;
/** Right for all three strategies: each key in its own bucket. */
const SLOTS = table({ 1: K(12), 2: T, 6: K(6) });

/** A table's saved state: bare slots for linear probing, and with its strategy otherwise. */
const stateOf = (strategy: ProbingStrategy, slots: readonly HashSlot[]) =>
  strategy === 'linear' ? slots : { strategy, slots };

const loaded = (strategy: ProbingStrategy, slots: readonly HashSlot[] = SLOTS) => {
  const hashTable = new GraphicalHashTable();
  hashTable.loadSlots(slots, strategy);
  return hashTable;
};

const keysOf = (slots: readonly HashSlot[]) =>
  slots.flatMap((slot) => (slot.kind === 'occupied' ? [slot.key] : []));

/** What is wrong with a table New made: 5 or 6 different keys, two sharing a bucket, each where the strategy puts it. */
const generatedProblems = (slots: readonly HashSlot[], strategy: ProbingStrategy): string[] => {
  const keys = keysOf(slots);
  const homes = new Set(keys.map((key) => key % CAPACITY));
  const lost = keys.filter(
    (key) => hashTableAnswer(slots, find(key), strategy).steps.at(-1)?.kind !== 'found'
  );
  return [
    keys.length === 5 || keys.length === 6 ? '' : `${keys.length} keys`,
    new Set(keys).size === keys.length ? '' : 'a key twice',
    homes.size < keys.length ? '' : 'no two keys that share a bucket',
    slots.some(({ kind }) => kind === 'tombstone') ? 'a tombstone' : '',
    lost.length === 0 ? '' : `${show(lost)} where ${strategy} probing can't find them`,
  ].filter(Boolean);
};

describe('loadSlots, snapshotState and restoreState', () => {
  it('loadSlots without a strategy is linear probing', () => {
    const hashTable = new GraphicalHashTable();
    hashTable.loadSlots(SLOTS);
    expect(hashTable.snapshotState(), `loadSlots(${pictureOf(SLOTS)}), saved`).toEqual(SLOTS);
    expect(hashTable.insert(23).code, 'then insert(23): the code').toBe(
      hashTableCode('insert', 'linear')
    );
  });

  it.each(STRATEGIES)(
    '%s: a saved table is drawn again, and goes on with its strategy',
    (strategy) => {
      const what = `a ${strategy} table ${pictureOf(SLOTS)}`;
      const state = loaded(strategy).snapshotState();
      expect(state, `${what}, saved`).toEqual(stateOf(strategy, SLOTS));
      // From another strategy's table, so that nothing is left over from it.
      const restored = loaded(
        strategy === 'quadratic' ? 'double' : 'quadratic',
        table({ 3: K(3) })
      );
      restored.restoreState(state);
      expect(restored.snapshotState(), `${what}, restored on another's and saved again`).toEqual(
        state
      );
      expect(allShownValues(), `${what}, restored: the keys drawn`).toEqual(
        SLOTS.map(expectedValues)
      );
      const op = ins(23);
      const producer = restored.insert(op.key);
      const { slots } = hashTableAnswer(SLOTS, op, strategy);
      expect(producer.code, `${what}, restored, then insert(23): the code`).toBe(
        hashTableCode('insert', strategy)
      );
      expect(restored.snapshotState(), `${what}, restored, then insert(23): the table`).toEqual(
        stateOf(strategy, slots)
      );
      expect(state, `${what}: the saved state after insert(23), as it was`).toEqual(
        stateOf(strategy, SLOTS)
      );
    }
  );

  it('puts 23 in another bucket with each strategy, so these tests tell them apart', () => {
    const placed = STRATEGIES.map(
      (strategy) => hashTableAnswer(table({ 1: K(12), 6: K(6) }), ins(23), strategy).slots
    );
    expect(
      placed.map((slots) => slots.findIndex((slot) => slot.kind === 'occupied' && slot.key === 23)),
      `insert(23) on 12 and 6 in their own buckets, with ${STRATEGIES.join(', ')} probing: its bucket`
    ).toEqual([2, 2, 0]);
    expect(
      pictureOf(tableFrom([0, 11, 22], 'quadratic')),
      'inserting 0, 11 and 22 with quadratic probing, which linear probing packs in 0, 1 and 2'
    ).toBe(pictureOf(table({ 0: K(0), 1: K(11), 4: K(22) })));
  });

  it.each(PROBING)('%s: load(keys) makes a linear table', (strategy) => {
    const hashTable = loaded(strategy);
    hashTable.load([0, 11, 22]);
    expect(
      hashTable.snapshotState(),
      `load([0, 11, 22]) on a ${strategy} table: 0, 11 and 22 packed in 0, 1 and 2, saved as bare slots`
    ).toEqual(tableFrom([0, 11, 22]));
    expect(hashTable.search(22).code, 'then search(22): the code').toBe(
      hashTableCode('search', 'linear')
    );
  });

  it.each(PROBING)('%s: the wrong number of slots is refused, and changes nothing', (strategy) => {
    const hashTable = loaded(strategy);
    [0, 10, 12].forEach((length) =>
      expect(
        () =>
          hashTable.loadSlots(
            Array.from({ length }, () => T),
            strategy
          ),
        `loadSlots(${length} slots, '${strategy}')`
      ).toThrow(Error)
    );
    expect(hashTable.snapshotState(), `the ${strategy} table after them`).toEqual({
      strategy,
      slots: SLOTS,
    });
  });
});

describe('the table an operation leaves', () => {
  it.each(PROBING.flatMap((strategy) => [1, 2, 3].map((seed) => ({ strategy, seed }))))(
    '$strategy: is right after each of 60 random operations in a row (seed $seed)',
    ({ strategy, seed }) => {
      expect.hasAssertions();
      const next = createRng(seed);
      const hashTable = loaded(strategy, table());
      let slots = table();
      Array.from({ length: 60 }, (_, i) => i).forEach((i) => {
        const kind = (
          ['insert', 'insert', i < 30 ? 'insert' : 'delete', 'search', 'delete'] as const
        )[next(5)];
        const op: HashOp = { kind, key: next(25) };
        const call = `operation ${i + 1} of seed ${seed}, ${callText(op, slots, strategy)}`;
        slots = hashTableAnswer(slots, op, strategy).slots;
        play(hashTable[kind](op.key)).finish();
        expect(hashTable.snapshotState(), `${call}: the table it leaves`).toEqual({
          strategy,
          slots,
        });
        expect(hashTable.data, `${call}: its keys, in bucket order`).toEqual(keysOf(slots));
        expect(allShownValues(), `${call}: the keys drawn`).toEqual(slots.map(expectedValues));
      });
    }
  );
});

describe('generate and emptyVariantState', () => {
  it.each(PROBING)('%s: emptyVariantState is an empty table of the strategy', (strategy) => {
    const hashTable = loaded(strategy);
    expect(hashTable.emptyVariantState(), `of a ${strategy} table ${pictureOf(SLOTS)}`).toEqual({
      strategy,
      slots: table(),
    });
    expect(hashTable.slots, 'the table itself, which it leaves alone').toEqual(SLOTS);
  });

  it.each(STRATEGIES)(
    '%s: generate inserts New’s keys with the strategy, 20 times over',
    (strategy) => {
      const hashTable = loaded(strategy);
      const tables = Array.from({ length: 20 }, () => {
        hashTable.generate();
        expect(hashTable.snapshotState(), `generate() on a ${strategy} table, saved`).toEqual(
          stateOf(strategy, hashTable.slots)
        );
        expect(allShownValues(), `generate() on a ${strategy} table: the keys drawn`).toEqual(
          hashTable.slots.map(expectedValues)
        );
        return hashTable.slots;
      });
      expect(
        tables.flatMap((slots) =>
          generatedProblems(slots, strategy).map((problem) => `${pictureOf(slots)}: ${problem}`)
        ),
        `generate() on a ${strategy} table: what is wrong with any of 20`
      ).toEqual([]);
    }
  );
});

describe('Clear and New on the page', () => {
  const pageWith = (strategy: ProbingStrategy) => {
    const session = new VisualiserSession();
    const initial = { kind: 'state' as const, state: stateOf(strategy, SLOTS) };
    session.attach('Hash Tables', canvasThemes.light, initial, undefined, true);
    return session;
  };
  const linkOf = (session: VisualiserSession) =>
    shareLink('hash-tables', session.state, 'https://structs.sh').split('/').at(-1) ?? '';
  const slotsOf = (session: VisualiserSession, strategy: ProbingStrategy) =>
    (strategy === 'linear'
      ? session.state
      : (session.state as { slots: unknown }).slots) as HashSlot[];
  const LINK = {
    linear: 's--12xx------06--------',
    quadratic: 'q--12xx------06--------',
    double: 'd--12xx------06--------',
  };
  const EMPTY = { linear: 'empty', quadratic: `q${'-'.repeat(22)}`, double: `d${'-'.repeat(22)}` };

  it.each(STRATEGIES)('%s: both keep the strategy, and so does what comes after', (strategy) => {
    const session = pageWith(strategy);
    const page = `the page on ${LINK[strategy]}`;
    expect(linkOf(session), `${page}: its share link`).toBe(LINK[strategy]);

    session.clear();
    expect(linkOf(session), `${page}, then Clear: its share link`).toBe(EMPTY[strategy]);
    expect(allShownValues(), `${page}, then Clear: the keys drawn`).toEqual(
      table().map(expectedValues)
    );
    [0, 11, 22].forEach((key) => {
      expect(session.run('insert', [String(key)]), `${page}, Clear, insert(${key})`).toBe('');
      session.finish();
    });
    expect(
      session.state,
      `${page}, then Clear and inserting 0, 11 and 22: where ${strategy} probing puts them`
    ).toEqual(stateOf(strategy, tableFrom([0, 11, 22], strategy)));

    // A drawn table can be right for two strategies by chance, so New is tried ten times.
    const made = Array.from({ length: 10 }, () => {
      session.generate();
      return { link: linkOf(session), slots: slotsOf(session, strategy) };
    });
    expect(
      made.map(({ link }) => link[0]),
      `${page}, then New ten times: the letter of each share link, one of ${show(made.map(({ link }) => link))}`
    ).toEqual(made.map(() => LINK[strategy][0]));
    expect(
      made.flatMap(({ link, slots }) =>
        generatedProblems(slots, strategy).map((problem) => `${link}: ${problem}`)
      ),
      `${page}, then New ten times: what is wrong with the tables`
    ).toEqual([]);
    expect(session.run('delete', ['50']), `${page}, New, delete(50)`).toBe('');
    expect(
      session.getSnapshot().code.join('\n'),
      `${page}, then New and ${callText(del(50), slotsOf(session, strategy), strategy)}: the code`
    ).toBe(hashTableCode('delete', strategy));
    session.dispose();
  });
});
