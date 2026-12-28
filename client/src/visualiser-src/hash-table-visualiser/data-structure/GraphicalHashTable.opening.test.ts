// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HASH_TABLE_CODE, hashTableCode } from '@/test/hashTableCode';
import { hashTableAnswer, tableFrom } from '@/test/hashTableModel';
import { callText, del, find, type HashOp, ins, K, pictureOf, T, table } from '@/test/hashTables';
import { setUpHashTableEnvironment, show } from '@/test/hashTableVisualiser';
import { shownError, snapshotWithoutError } from '@/test/operationError';
import { canvasThemes } from '@/visualiser/canvasThemes';
import type { InitialContent } from '@/visualiser/sessionSnapshot';
import type { HashSlot } from '../c/hashTableStep';

// Opening linear_probing.c ("The page on it (10b)" in section 27 of docs/structs-compiler.md), through
// VisualiserSession as the page's Run, New, Clear and links call it. The page's modules are imported afresh for each
// test, so the program isn't open yet.

const FAILED = 'Couldn’t load the C code. Try again.';
const REFUSED = 'The test refused to compile it.';
const CANT = 'linear_probing.c can’t compile';
const CAN_AGAIN = 'once linear_probing.c can compile again';

setUpHashTableEnvironment();

/** 12, 34 and 45 start at bucket 1, and 32 at bucket 10. */
const START = table({ 1: K(12), 2: T, 3: K(34), 10: K(32) });
const OPS = [ins(45), find(34), del(34)];

const freshPage = async () => {
  vi.resetModules();
  const { VisualiserSession } = await import('@/visualiser/session');
  const visualiser = await import('@/test/hashTableVisualiser');
  const { default: GraphicalHashTable } = await import('./GraphicalHashTable');
  visualiser.resetCanvases();
  const open = (initial?: InitialContent | number[]) => {
    const session = new VisualiserSession();
    session.attach('Hash Tables', canvasThemes.light, initial, undefined, true);
    return session;
  };
  const { Module } = WebAssembly;
  /** Counts the C files compiled, or makes compiling any throw, as a browser that can't does. */
  const watchCompiling = ({ refuse }: { refuse: boolean }) =>
    vi.spyOn(WebAssembly, 'Module').mockImplementation(function compiled(bytes: BufferSource) {
      if (refuse) throw new RangeError(REFUSED);
      return new Module(bytes);
    } as unknown as typeof WebAssembly.Module);
  return { ...visualiser, GraphicalHashTable, open, watchCompiling };
};

type Page = Awaited<ReturnType<typeof freshPage>>;
type Session = ReturnType<Page['open']>;
type HashTable = InstanceType<Page['GraphicalHashTable']>;

const holding = (slots: readonly HashSlot[]): InitialContent => ({ kind: 'state', state: slots });

/** Everything the page shows and keeps, but for the error: the table, the drawing, and the last run with where it is. */
const everything = (page: Page, session: Session) => ({
  state: session.state,
  data: session.data,
  snapshot: snapshotWithoutError(session.getSnapshot()),
  drawing: page.canvasMarkup(),
});

const expectTable = (page: Page, session: Session, slots: readonly HashSlot[], what: string) => {
  expect(pictureOf(session.state as HashSlot[]), `${what}: the table`).toBe(pictureOf(slots));
  expect(page.allShownValues(), `${what}: the keys drawn`).toEqual(slots.map(page.expectedValues));
};

const run = (session: Session, { kind, key }: HashOp) => session.run(kind, [String(key)]);

const expectRefused = (page: Page, session: Session, op: HashOp, when: string) => {
  const before = everything(page, session);
  const what = `${when}: ${callText(op, before.state as HashSlot[])}`;
  expect(run(session, op), `${what}: the message`).toBe(FAILED);
  expect(everything(page, session), `${what}: the table, its drawing and the last run`).toEqual(
    before
  );
  expect(session.getSnapshot().operationError, `${what}: the error the page shows`).toEqual(
    shownError(op.kind, FAILED)
  );
  expect(console.error, `${what}: the reason, logged for whoever looks`).toHaveBeenLastCalledWith(
    expect.objectContaining({ message: REFUSED })
  );
};

/** Runs it to the end, and checks the table, the drawing and the code. */
const expectRuns = (page: Page, session: Session, op: HashOp, when: string) => {
  const before = session.state as HashSlot[];
  const what = `${when}: ${callText(op, before)}`;
  expect(run(session, op), `${what}: no message, as it runs`).toBe('');
  expect(session.getSnapshot().operationError, `${what}: no error left showing`).toEqual({
    status: 'none',
  });
  session.finish();
  expectTable(page, session, hashTableAnswer(before, op).slots, `${what}, finished`);
  expect(session.getSnapshot().code.join('\n'), `${what}: the code shown`).toBe(
    HASH_TABLE_CODE[op.kind]
  );
};

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

describe('a browser that can’t open the C', () => {
  it.each(OPS)('refuses $kind $key, changes nothing, and runs it on a later try', async (op) => {
    const page = await freshPage();
    const compile = page.watchCompiling({ refuse: true });
    const session = page.open(holding(START));
    expectRefused(page, session, op, CANT);
    expectRefused(page, session, op, `${CANT}, a second try`);
    expect(session.getSnapshot().lastRun, `${CANT}: no run has started`).toBe(null);
    compile.mockRestore();
    expectRuns(page, session, op, CAN_AGAIN);
  });

  it('leaves an empty table for the keys of a link, and the same link works later', async () => {
    const page = await freshPage();
    const compile = page.watchCompiling({ refuse: true });
    const link = [12, 23, 12, 32];
    expectTable(page, page.open(link), table(), `${CANT}: a link that inserts ${show(link)}`);
    expect(console.error, `${CANT}: errors logged by that link`).toHaveBeenCalledWith(
      expect.objectContaining({ message: REFUSED })
    );
    compile.mockRestore();
    expectTable(page, page.open(link), tableFrom(link), `the link ${show(link)} ${CAN_AGAIN}`);
  });

  it('leaves an empty table for New, and New works later', async () => {
    const page = await freshPage();
    const compile = page.watchCompiling({ refuse: true });
    expectTable(page, page.open(), table(), `${CANT}: a new page`);
    const session = page.open(holding(START));
    session.generate();
    expectTable(page, session, table(), `${CANT}: New on ${pictureOf(START)}`);
    compile.mockRestore();
    session.generate();
    const keys = session.data;
    const again = `New ${CAN_AGAIN}, giving ${pictureOf(session.state as HashSlot[])}`;
    expect([5, 6].includes(keys.length), `${again}: 5 or 6 keys, got ${keys.length}`).toBe(true);
    expectTable(page, session, session.state as HashSlot[], again);
  });

  it('replaces the table that was drawn, by load or by generate', async () => {
    const page = await freshPage();
    page.watchCompiling({ refuse: true });
    const ways = [
      { how: 'load([12, 23])', load: (t: Loaded) => t.load([12, 23]) },
      { how: 'generate()', load: (t: Loaded) => t.generate() },
    ];
    type Loaded = InstanceType<Page['GraphicalHashTable']>;
    ways.forEach(({ how, load }) => {
      const hashTable = new page.GraphicalHashTable();
      hashTable.loadSlots(START);
      load(hashTable);
      const what = `${CANT}: ${how} on ${pictureOf(START)}`;
      expect(pictureOf(hashTable.slots), `${what}: an empty table`).toBe(pictureOf(table()));
      expect(page.allShownValues(), `${what}: no key drawn`).toEqual(
        table().map(page.expectedValues)
      );
    });
  });

  it.each([
    { call: 'load([5, -1])', refused: (hashTable: HashTable) => hashTable.load([5, -1]) },
    { call: 'insert(100)', refused: (hashTable: HashTable) => hashTable.insert(100) },
    { call: 'search(-1)', refused: (hashTable: HashTable) => hashTable.search(-1) },
    { call: 'delete(1.5)', refused: (hashTable: HashTable) => hashTable.delete(1.5) },
  ])('still refuses the key in $call with a RangeError, and keeps the table', async (bad) => {
    const page = await freshPage();
    page.watchCompiling({ refuse: true });
    const hashTable = new page.GraphicalHashTable();
    hashTable.loadSlots(START);
    const what = `${CANT}: ${bad.call} on ${pictureOf(START)}`;
    expect(
      () => bad.refused(hashTable),
      `${what}: a RangeError about the key, not the compile error "${REFUSED}"`
    ).toThrow(
      expect.objectContaining({ name: 'RangeError', message: expect.not.stringContaining(REFUSED) })
    );
    expect(hashTable.slots, `${what}: the table, as it was`).toEqual(START);
  });

  it('still draws, clears and rethemes a table that is drawn as it stands', async () => {
    const page = await freshPage();
    page.watchCompiling({ refuse: true });
    const session = page.open(holding(START));
    const what = `${CANT}: a link to ${pictureOf(START)}`;
    expectTable(page, session, START, what);
    expect(page.isDashed(2), `${what}: bucket 2, a tombstone, is dashed`).toBe(true);
    session.retheme(canvasThemes.dark);
    expectTable(page, session, START, `${what}, then the dark theme`);
    session.clear();
    expectTable(page, session, table(), `${what}, then Clear`);
    expect(console.error, `${what}: errors logged`).not.toHaveBeenCalled();
  });
});

describe('a browser that can open one strategy’s C and not another’s', () => {
  const linearTable = holding(START);
  const saved = (strategy: 'quadratic' | 'double') =>
    ({ kind: 'state', state: { strategy, slots: START } }) satisfies InitialContent;

  it.each(['quadratic', 'double'] as const)(
    '%s: refuses an operation and leaves New empty, keeping the strategy, while linear probing runs',
    async (strategy) => {
      const page = await freshPage();
      const linear = page.open(linearTable);
      expectRuns(page, linear, ins(45), 'before the browser refuses');
      const compile = page.watchCompiling({ refuse: true });

      const session = page.open(saved(strategy));
      const what = `a ${strategy} table ${pictureOf(START)} whose C can’t compile`;
      expect(run(session, ins(45)), `${what}, insert(45): the message`).toBe(FAILED);
      expect(session.state, `${what}, insert(45): the table, as it was`).toEqual({
        strategy,
        slots: START,
      });
      session.generate();
      expect(session.state, `${what}, New: an empty table of the same strategy`).toEqual({
        strategy,
        slots: table(),
      });

      const again = page.open(linearTable);
      expectRuns(page, again, find(34), `${strategy} probing refused, linear probing already open`);
      compile.mockRestore();
      expect(run(session, ins(45)), `${what}, insert(45) once it can compile again`).toBe('');
      expect(session.getSnapshot().code.join('\n'), `${what}, then: the code shown`).toBe(
        hashTableCode('insert', strategy)
      );
    }
  );

  it('compiles only the C of the strategy a table has', async () => {
    const page = await freshPage();
    const compile = page.watchCompiling({ refuse: false });
    const session = page.open(saved('quadratic'));
    expect(compile, 'opening a quadratic table').toHaveBeenCalledTimes(0);
    expect(run(session, ins(45)), 'insert(45) on it: no message').toBe('');
    session.generate();
    expect(compile, 'then insert(45) and New: quadratic_probing.c only').toHaveBeenCalledTimes(1);
  });
});

it('compiles the C only once an operation or keys to insert need it, and then once', async () => {
  const page = await freshPage();
  const compile = page.watchCompiling({ refuse: false });
  const session = page.open(holding(START));
  session.retheme(canvasThemes.dark);
  session.clear();
  expect(
    compile,
    `opening a link to ${pictureOf(START)}, a theme switch and Clear`
  ).toHaveBeenCalledTimes(0);
  session.loadData([12, 23]);
  expect(compile, 'then loading the keys 12 and 23').toHaveBeenCalledTimes(1);
  OPS.forEach((op) => expectRuns(page, session, op, 'with the C open'));
  session.generate();
  expect(compile, 'then an insert, a search, a delete and New').toHaveBeenCalledTimes(1);
});

it('the page works without crumbs.wasm: nothing fetches or loads it', async () => {
  const page = await freshPage();
  const fetched = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network'));
  const instantiated = vi.spyOn(WebAssembly, 'instantiate');
  const session = page.open();
  const drawn = session.state as HashSlot[];
  expect(session.data.length, `a new page, ${pictureOf(drawn)}: 5 or 6 keys`).toBeGreaterThan(4);
  OPS.forEach((op) => expectRuns(page, session, op, 'crumbs.wasm never loaded'));
  expect(fetched, 'after New and three operations: files fetched').not.toHaveBeenCalled();
  expect(
    instantiated,
    'after New and three operations: WebAssembly.instantiate, which only crumbs.ts calls'
  ).not.toHaveBeenCalled();
});
