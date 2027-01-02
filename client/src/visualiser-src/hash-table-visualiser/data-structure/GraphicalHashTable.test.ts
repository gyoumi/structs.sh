// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pointerShape, sampleTimeline, sortingPointerUnder } from '@/test/hashTableLook';
import { hashTableAnswer, tableFrom } from '@/test/hashTableModel';
import { callText, CAPACITY, type HashOp } from '@/test/hashTables';
import {
  allShownValues,
  canvasMarkup,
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
import { CODE_CANVAS, VISUALISER_CANVAS } from '@/visualiser-src/common/constants';
import { canvasThemes } from '@/visualiser/canvasThemes';
import type { HashSlot } from '../c/hashTableStep';
import GraphicalHashTable from './GraphicalHashTable';

// GraphicalHashTable on linear_probing.c ("The page on it (10b)" in section 27 of docs/structs-compiler.md): the table
// each operation leaves, the keys it takes, and where the pointer starts. ../hashTableVisualiser.test.ts has the rest of
// its state and its drawing, and GraphicalHashTable.opening.test.ts a browser that can't open the C.

setUpHashTableEnvironment();

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
});

afterEach(() => setCanvasTheme());

const OPERATIONS = ['insert', 'search', 'delete'] as const;
const MIXED = table({ 0: K(22), 3: T, 4: K(14), 5: T, 7: K(7), 10: K(10) });

const keysOf = (slots: readonly { kind: string; key?: number }[]) =>
  slots.flatMap(({ kind, key }) => (kind === 'occupied' ? [key] : []));

describe('the table an operation leaves', () => {
  const SEEDS = [1, 2, 3, 4, 5, 6];

  /** 60 operations in a row, with the table each starts from. Inserts of 25 keys fill it, and deletes come later. */
  const randomOperations = (seed: number) => {
    const next = createRng(seed);
    let slots = table();
    return Array.from({ length: 60 }, (_, i) => {
      const kind = OPERATIONS[[0, 0, 0, i < 30 ? 0 : 2, 1, 2][next(6)]];
      const op: HashOp = { kind, key: next(25) };
      const start = slots;
      const want = hashTableAnswer(start, op);
      slots = want.slots;
      return {
        op,
        start,
        want,
        call: `operation ${i + 1} of seed ${seed}, ${callText(op, start)}`,
      };
    });
  };

  it('test setup: the random operations end every way there is', () => {
    const endings = SEEDS.flatMap(randomOperations).map(({ want }) => want.steps.at(-1)?.kind);
    expect(
      [...new Set(endings)].sort(),
      `how the operations of the seeds ${show(SEEDS)} should end`
    ).toEqual(['alreadyPresent', 'found', 'markTombstone', 'notFound', 'place', 'tableFull']);
  });

  it.each(SEEDS)(
    'is right after each of 60 random operations in a row, and so is what they start from (seed %i)',
    (seed) => {
      expect.hasAssertions();
      const hashTable = new GraphicalHashTable();
      randomOperations(seed).forEach(({ op, start, want, call }) => {
        const controller = play(hashTable[op.kind](op.key));
        expect(allShownValues(), `${call}: the keys drawn before it plays`).toEqual(
          start.map(expectedValues)
        );
        controller.finish();
        expect(pictureOf(hashTable.slots), `${call}: the table it leaves`).toBe(
          pictureOf(want.slots)
        );
        expect(hashTable.data, `${call}: the keys it leaves, in bucket order`).toEqual(
          keysOf(want.slots)
        );
        expect(allShownValues(), `${call}: the keys drawn once it has played`).toEqual(
          want.slots.map(expectedValues)
        );
      });
    }
  );
});

describe('keys to insert in order', () => {
  const ELEVEN = [12, 23, 5, 99, 0, 34, 45, 71, 10, 21, 32];
  it.each([
    { what: 'none', keys: [] },
    { what: 'the smallest and largest keys', keys: [0, 99] },
    { what: 'the same key again and again', keys: [7, 7, 18, 7, 18, 7] },
    { what: 'as many as fit', keys: ELEVEN },
    { what: 'more than fit', keys: [...ELEVEN, 60, 1, 88] },
    { what: 'keys already there once it is full', keys: [...ELEVEN, 12, 60, 32] },
    { what: 'a repeat before the last that fits', keys: [...ELEVEN.slice(0, 10), 12, 32, 60] },
  ])('load leaves out what repeats or overflows: $what', ({ keys }) => {
    const hashTable = new GraphicalHashTable();
    hashTable.loadSlots(MIXED);
    hashTable.load(keys);
    const want = tableFrom(keys);
    expect(
      pictureOf(hashTable.slots),
      `load(${show(keys)}) on a table that held ${pictureOf(MIXED)}`
    ).toBe(pictureOf(want));
    expect(
      [...hashTable.data].sort((a, b) => a - b),
      `load(${show(keys)}).data: the first ${CAPACITY} different keys`
    ).toEqual([...new Set(keys)].slice(0, CAPACITY).sort((a, b) => a - b));
    expect(allShownValues(), `load(${show(keys)}): the keys drawn`).toEqual(
      want.map(expectedValues)
    );
  });
});

describe('a key that isn’t a whole number from 0 to 99', () => {
  const BAD_KEYS = [-1, -11, 100, 2 ** 32, 1.5, -0.5, NaN, Infinity, -Infinity];

  const expectRefused = (call: string, refused: (hashTable: GraphicalHashTable) => unknown) => {
    const hashTable = new GraphicalHashTable();
    hashTable.loadSlots(MIXED);
    const drawn = canvasMarkup();
    expect(() => refused(hashTable), `${call} on ${pictureOf(MIXED)}`).toThrow(RangeError);
    expect(hashTable.slots, `${call} on ${pictureOf(MIXED)}: the table, as it was`).toEqual(MIXED);
    expect(
      canvasMarkup() === drawn,
      `${call} on ${pictureOf(MIXED)}: the drawing's markup is unchanged`
    ).toBe(true);
  };

  it.each(BAD_KEYS)('%d is refused by insert, search and delete, which change nothing', (key) => {
    expect.hasAssertions();
    OPERATIONS.forEach((operation) =>
      expectRefused(`${operation}(${key})`, (hashTable) => hashTable[operation](key))
    );
  });

  it.each(BAD_KEYS)('%d is refused by load, first, last or alone, which changes nothing', (key) => {
    expect.hasAssertions();
    [[key], [key, 5, 16], [5, 16, key]].forEach((keys) =>
      expectRefused(`load([${keys.join(', ')}])`, (hashTable) => hashTable.load(keys))
    );
  });

  it('is refused by load even after the table is full', () => {
    expect.hasAssertions();
    const keys = [...Array.from({ length: CAPACITY }, (_, i) => i), 50, -1];
    expectRefused(`load(${show(keys)})`, (hashTable) => hashTable.load(keys));
  });

  it.each(OPERATIONS)('0 and 99, the first and last keys, are taken by %s', (operation) => {
    [0, 99].forEach((key) => {
      const hashTable = new GraphicalHashTable();
      hashTable.loadSlots(MIXED);
      hashTable[operation](key);
      const op: HashOp = { kind: operation, key };
      expect(pictureOf(hashTable.slots), `${callText(op, MIXED)}: the table it leaves`).toBe(
        pictureOf(hashTableAnswer(MIXED, op).slots)
      );
    });
  });
});

describe('a call that throws while it draws', () => {
  const LOADED = table({ 2: K(35), 6: T });
  const insert = {
    call: 'insert(45)',
    draw: (hashTable: GraphicalHashTable) => hashTable.insert(45),
    leaves: hashTableAnswer(MIXED, { kind: 'insert', key: 45 }).slots,
  };
  const remove = {
    call: 'delete(14)',
    draw: (hashTable: GraphicalHashTable) => hashTable.delete(14),
    leaves: hashTableAnswer(MIXED, { kind: 'delete', key: 14 }).slots,
  };
  const loadSlots = {
    call: `loadSlots(${pictureOf(LOADED)})`,
    draw: (hashTable: GraphicalHashTable) => hashTable.loadSlots(LOADED),
    leaves: LOADED,
  };

  const kept = (hashTable: GraphicalHashTable) => ({
    slots: pictureOf(hashTable.slots),
    data: hashTable.data,
    snapshot: pictureOf(hashTable.snapshotState() as HashSlot[]),
  });

  // The table is drawn in one canvas, and the code of the animation in the other.
  it.each([
    { missing: VISUALISER_CANVAS, ...insert },
    { missing: VISUALISER_CANVAS, ...remove },
    { missing: VISUALISER_CANVAS, ...loadSlots },
    { missing: CODE_CANVAS, ...insert },
    { missing: CODE_CANVAS, ...remove },
  ])('changes nothing: $call without $missing', ({ missing, call, draw, leaves }) => {
    const hashTable = new GraphicalHashTable();
    hashTable.loadSlots(MIXED);
    const before = kept(hashTable);
    const what = `${call} on ${pictureOf(MIXED)}`;
    document.querySelector(missing)?.remove();
    expect(() => draw(hashTable), `${what} without ${missing}: it throws`).toThrow();
    expect(
      kept(hashTable),
      `${what}, which threw without ${missing}: the table, as it was before the call`
    ).toEqual(before);
    resetCanvases();
    draw(hashTable);
    expect(
      pictureOf(hashTable.slots),
      `${what}, tried again with ${missing} back: the table it leaves`
    ).toBe(pictureOf(leaves));
  });
});

describe('the pointer', () => {
  const HOMES = Array.from({ length: CAPACITY }, (_, home) => home);

  it.each(HOMES)('starts hidden under bucket %i, the key’s own, and shows there', (home) => {
    const key = home + 44;
    OPERATIONS.forEach((kind) => {
      const hashTable = new GraphicalHashTable();
      hashTable.loadSlots(MIXED);
      const controller = play(hashTable[kind](key));
      const call = callText({ kind, key }, MIXED);
      controller.seekTime(0);
      expect(
        { shown: pointerShape()?.shown, tipX: pointerShape()?.tipX },
        `${call}, at time 0: whether the pointer is shown, and where it is`
      ).toEqual({ shown: false, tipX: sortingPointerUnder(home).tipX });
      const [, firstProbe] = controller.stepTimes;
      const places = sampleTimeline(controller, 0, firstProbe, 20, () => pointerShape()?.tipX);
      expect(
        [...new Set(places.map(({ value }) => value))],
        `${call}, from the start to the end of its first probe: every x the pointer is at, as it fades in without moving`
      ).toEqual([sortingPointerUnder(home).tipX]);
    });
  });
});
