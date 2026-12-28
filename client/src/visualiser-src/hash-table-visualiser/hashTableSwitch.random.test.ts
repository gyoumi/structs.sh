// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { chained } from '@/test/chainedTables';
import { chainAnswer, chainsFrom } from '@/test/chainModel';
import { setUpChainingEnvironment } from '@/test/hashChains';
import { hashTableAnswer } from '@/test/hashTableModel';
import { del, ins, table } from '@/test/hashTables';
import { canvasMarkup, resetCanvases } from '@/test/hashTableVisualiser';
import {
  builtOf,
  COMMAND,
  describeState,
  firstThatDoesNotFit,
  keysIn,
  probed,
  STRATEGIES,
  type Strategy,
} from '@/test/hashTablePicker';
import { refusalMessage } from '@/test/hashTableReinsert';
import GraphicalHashTable from './data-structure/GraphicalHashTable';
import { rebuildUnder, savedStateOf } from './util/tableState';

/**
 * A switch never loses a key (11c in section 28 of docs/structs-compiler.md), on many tables from every strategy to every
 * other, tombstones and chained tables of more than 11 keys included. Either it ends with the table that the rules
 * (test/hashTableModel.ts and test/chainModel.ts, not the C) give for inserting the keys one by one, or it is refused
 * naming the first key that doesn't fit, and changes nothing.
 */

setUpChainingEnvironment();

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
});

afterEach(() => setCanvasTheme());

/** The same numbers from 0 up to 1 each time, from `seed`. A small seed's first number would be close to 0. */
const randomFrom = (seed: number) => {
  let state = (seed * 7919 * 48271) % 2147483647;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
};

/** Keys to pick from: any, or only those of two buckets, so that quadratic probing runs out of buckets it can reach. */
const POOLS = {
  any: Array.from({ length: 100 }, (_, key) => key),
  crowded: Array.from({ length: 100 }, (_, key) => key).filter((key) => key % 11 < 2),
};

/** The table that random inserts and deletes leave, about one in four of them a delete. */
const randomTable = (strategy: Strategy, seed: number): unknown => {
  const random = randomFrom(seed);
  const pool = seed % 2 === 0 ? POOLS.any : POOLS.crowded;
  const edits = 1 + Math.floor(random() * (strategy === 'chaining' ? 32 : 24));
  const ops = Array.from({ length: edits }, () => {
    const key = pool[Math.floor(random() * pool.length)];
    return random() < 0.25 ? del(key) : ins(key);
  });
  if (strategy === 'chaining')
    return chained(ops.reduce((c, op) => chainAnswer(c, op).chains, chainsFrom([])));
  return probed(
    strategy,
    ops.reduce((slots, op) => hashTableAnswer(slots, op, strategy).slots, table())
  );
};

/** Drawing takes most of the time, so only the first of these are switched on the page's structure. */
const TABLES_EACH = 60;
const DRAWN_EACH = 8;

const CASES = STRATEGIES.flatMap((from, f) =>
  Array.from({ length: TABLES_EACH }, (_, i) => ({
    start: randomTable(from, 1 + i + f * 1000),
    drawn: i < DRAWN_EACH,
  })).flatMap((c) => STRATEGIES.map((to) => ({ ...c, from, to })))
);

const PAIRS = STRATEGIES.flatMap((from) => STRATEGIES.map((to) => ({ from, to })));
const casesOf = (from: Strategy, to: Strategy) =>
  CASES.filter((c) => c.from === from && c.to === to);

/** What the picker does: asks, then switches unless it is refused. */
const switchTable = (start: unknown, to: Strategy) => {
  const hashTable = new GraphicalHashTable();
  hashTable.restoreState(start);
  const before = canvasMarkup();
  const refusal = hashTable.validateOperation(COMMAND[to]);
  const untouched = canvasMarkup() === before;
  if (refusal !== '') return { refusal, untouched, after: hashTable.snapshotState() };
  const switches = {
    linear: () => hashTable.switchToLinear(),
    quadratic: () => hashTable.switchToQuadratic(),
    double: () => hashTable.switchToDouble(),
    chaining: () => hashTable.switchToChaining(),
  };
  switches[to]();
  return { refusal, untouched, after: hashTable.snapshotState() };
};

it('test setup: the tables include DEL marks, chained tables of more than 11 keys, and refusals', () => {
  const count = (drawn: typeof CASES) => ({
    'DEL marks': drawn.filter(({ start }) => describeState(start).includes('DEL')).length,
    'over 11 keys': drawn.filter(({ start }) => keysIn(start).length > 11).length,
    'refused by quadratic probing': drawn.filter(
      ({ to, start }) => to === 'quadratic' && firstThatDoesNotFit(to, keysIn(start)) !== undefined
    ).length,
    'refused by linear probing': drawn.filter(
      ({ to, start }) => to === 'linear' && firstThatDoesNotFit(to, keysIn(start)) !== undefined
    ).length,
  });
  const kinds = count(CASES.filter(({ drawn }) => drawn));
  expect(
    Object.entries(kinds).filter(([, found]) => found < 2),
    `of the switches that are drawn, kinds with fewer than 2: ${JSON.stringify(kinds)} (of all: ${JSON.stringify(count(CASES))})`
  ).toEqual([]);
});

it.each(PAIRS)(
  `rebuildUnder from $from to $to, on ${TABLES_EACH} random tables: the rules’ table, or the first key that doesn’t fit`,
  ({ from, to }) => {
    const problems = casesOf(from, to).flatMap(({ start }) => {
      const keys = keysIn(start);
      const lost = firstThatDoesNotFit(to, keys);
      const rebuild = rebuildUnder(to, keys);
      const got =
        rebuild.status === 'refused'
          ? { refused: rebuild.key }
          : { table: savedStateOf(rebuild.table), keys: rebuild.inserts.map(({ key }) => key) };
      const want = lost === undefined ? { table: builtOf(to, keys), keys } : { refused: lost };
      return JSON.stringify(got) === JSON.stringify(want)
        ? []
        : [`${describeState(start)}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`];
    });
    expect(
      problems,
      `rebuildUnder('${to}', the keys of each ${from} table in bucket order): the table, with an insert for every key`
    ).toEqual([]);
  }
);

describe('a switch keeps every key, or is refused and changes nothing', () => {
  it.each(PAIRS)(`from $from to $to, on ${DRAWN_EACH} random tables`, ({ from, to }) => {
    const problems = casesOf(from, to)
      .filter(({ drawn }) => drawn)
      .flatMap(({ start }) => {
        const keys = keysIn(start);
        const lost = firstThatDoesNotFit(to, keys);
        const want = {
          refusal: lost === undefined ? '' : refusalMessage(lost, to, from),
          untouched: true,
          after: lost === undefined ? builtOf(to, keys) : start,
        };
        const got = switchTable(start, to);
        return JSON.stringify(got) === JSON.stringify(want)
          ? []
          : [
              `${describeState(start)}: got "${got.refusal}" and ${describeState(got.after)}${got.untouched ? '' : ', having drawn while only asked'}; want "${want.refusal}" and ${describeState(want.after)}`,
            ];
      });
    expect(
      problems,
      `switching ${from} tables to ${to}: each should end with the table that inserting its keys in bucket order gives, or be refused naming the first key that doesn't fit and stay as it was`
    ).toEqual([]);
  });
});
