// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HEAP_CODE } from '@/test/heapCode';
import { type HeapOp, heapAnswer, heapFrom, ins, otherOrder, POP, REBUILD } from '@/test/heapModel';
import { keyProblems } from '@/test/heapRun';
import { setUpHeapEnvironment, show } from '@/test/heapScene';
import { shownError, snapshotWithoutError } from '@/test/operationError';
import { canvasThemes } from '@/visualiser/canvasThemes';
import type { InitialContent } from '@/visualiser/sessionSnapshot';
import type { HeapOrder, HeapState } from '../util/heapState';

// Opening max_heap.c and min_heap.c ("The page on it (9b)" in section 26 of docs/structs-compiler.md), through
// VisualiserSession as the page's Run, New, Clear and links call it. The page's modules are imported afresh for each
// test, so neither program is open yet. One order's program can be refused while the other's opens.

const FAILED = 'Couldn’t load the C code. Try again.';
const REFUSED = 'The test refused to compile it.';

setUpHeapEnvironment();

const HEAPS: Record<HeapOrder, HeapState> = {
  max: { order: 'max', items: [9, 4, 7, 1, 3] },
  min: { order: 'min', items: [1, 3, 7, 4, 9] },
};
const ORDERS = ['max', 'min'] as const;
const SWITCH_TO = { max: 'switchToMax', min: 'switchToMin' } as const;

type Command = { command: string; args: string[]; op: HeapOp };
const INSERT_5: Command = { command: 'insert', args: ['5'], op: ins(5) };
const POP_IT: Command = { command: 'pop', args: [], op: POP };
const switchTo = (order: HeapOrder): Command => ({
  command: SWITCH_TO[order],
  args: [],
  op: REBUILD,
});
const callOf = ({ command, args }: Command) => `run('${command}', ${show(args)})`;

const freshPage = async () => {
  vi.resetModules();
  const { VisualiserSession } = await import('@/visualiser/session');
  const { canvasMarkup, withFrameClock } = await import('@/test/hashTableVisualiser');
  const { restingShownProblems } = await import('@/test/heapStops');
  const { settle } = await import('@/test/heapTimeline');
  const programs = {
    max: (await import('../c/max_heap.c?session')).default,
    min: (await import('../c/min_heap.c?session')).default,
  };
  const open = (initial?: InitialContent) => {
    const session = new VisualiserSession();
    session.attach('Heaps', canvasThemes.light, initial, undefined, true);
    settle();
    return session;
  };
  const { Module } = WebAssembly;
  /** Makes `new WebAssembly.Module(...)` throw for the programs of `orders`, as a browser that won't compile them does. */
  const refuse = (...orders: HeapOrder[]) => {
    const refused = orders.map((order) => Buffer.from(programs[order]));
    return vi.spyOn(WebAssembly, 'Module').mockImplementation(function compiled(
      bytes: BufferSource
    ) {
      if (refused.some((program) => program.equals(bytes as Uint8Array)))
        throw new RangeError(REFUSED);
      return new Module(bytes);
    } as unknown as typeof WebAssembly.Module);
  };
  return { open, refuse, canvasMarkup, withFrameClock, restingShownProblems, settle };
};

type Page = Awaited<ReturnType<typeof freshPage>>;
type Session = ReturnType<Page['open']>;

const holding = (state: HeapState): InitialContent => ({ kind: 'state', state });

/** Everything the page shows and keeps, but for the error: the heap, the drawing, and the last run with where it is. */
const everything = (page: Page, session: Session) => ({
  state: session.state,
  data: session.data,
  snapshot: snapshotWithoutError(session.getSnapshot()),
  drawing: page.canvasMarkup(),
});

const expectRefused = (page: Page, session: Session, run: Command, when: string) => {
  const before = everything(page, session);
  const what = `${when}: ${callOf(run)}`;
  expect(session.run(run.command, run.args), `${what}: the message`).toBe(FAILED);
  page.settle();
  const after = everything(page, session);
  expect(after.state, `${what}: the order and keys, as they were`).toEqual(before.state);
  expect(after.data, `${what}: the data, as it was`).toEqual(before.data);
  expect(after.snapshot, `${what}: the last run, its code, its steps and where it is`).toEqual(
    before.snapshot
  );
  expect(after.drawing === before.drawing, `${what}: the drawing's markup is unchanged`).toBe(true);
  expect(session.getSnapshot().operationError, `${what}: the error the page shows`).toEqual(
    shownError(run.command, FAILED)
  );
  expect(console.error, `${what}: the reason, logged for whoever looks`).toHaveBeenLastCalledWith(
    expect.objectContaining({ message: REFUSED })
  );
};

/** Runs it to the end, and checks the heap, the drawing and the code. */
const expectRuns = (page: Page, session: Session, run: Command, when: string) => {
  const before = session.state as HeapState;
  const order = run.command === 'insert' || run.command === 'pop' ? before.order : null;
  const after = order ?? (run.command === SWITCH_TO.max ? 'max' : 'min');
  const { items } = heapAnswer(after, before.items, run.op);
  const what = `${when}: ${callOf(run)} on ${show(before)}`;
  expect(session.run(run.command, run.args), `${what}: no message, as it runs`).toBe('');
  expect(session.getSnapshot().operationError, `${what}: no error left showing`).toEqual({
    status: 'none',
  });
  session.finish();
  page.settle();
  expect(session.state, `${what}: the heap after it`).toEqual({ order: after, items });
  expect(page.restingShownProblems(items), `${what}: the drawing after it`).toEqual([]);
  expect(session.getSnapshot().code.join('\n'), `${what}: the code shown`).toBe(
    HEAP_CODE[after][run.op.kind]
  );
};

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

describe.each(ORDERS)('a %s-heap when the browser can’t open its own program', (order) => {
  const own = `${order}_heap.c can’t compile`;

  it.each([INSERT_5, POP_IT, switchTo(order)])(
    '$command is refused, changes nothing, and works on a later try',
    async (run) => {
      const page = await freshPage();
      page.withFrameClock(() => {
        const compile = page.refuse(order);
        const session = page.open(holding(HEAPS[order]));
        expectRefused(page, session, run, own);
        expectRefused(page, session, run, `${own}, a second try`);
        expect(session.getSnapshot().lastRun, `${own}: no run has started`).toBe(null);
        compile.mockRestore();
        const again = `once ${order}_heap.c can compile again`;
        if (run.op.kind !== 'rebuild') {
          expectRuns(page, session, run, again);
          return;
        }
        expect(session.run(run.command, []), `${again}: ${callOf(run)}`).toBe('');
        expect(session.state, `${again}: ${callOf(run)} leaves the heap`).toEqual(HEAPS[order]);
      });
    }
  );

  it('still switches to the other order and runs there, and the way back is refused', async () => {
    const page = await freshPage();
    page.withFrameClock(() => {
      const compile = page.refuse(order);
      const session = page.open(holding(HEAPS[order]));
      expectRuns(page, session, switchTo(otherOrder(order)), own);
      expectRuns(page, session, INSERT_5, own);
      expectRuns(page, session, POP_IT, own);
      expectRefused(page, session, switchTo(order), `${own}, after a switch, an insert and a pop`);
      expect(session.getSnapshot().lastRun, `${own}: the pop is still the last run`).toMatchObject({
        command: 'pop',
      });
      compile.mockRestore();
      expectRuns(page, session, switchTo(order), `once ${order}_heap.c can compile again`);
    });
  });
});

describe.each(ORDERS)('a %s-heap when the browser can’t open the other order’s', (order) => {
  const target = otherOrder(order);
  const other = `${target}_heap.c can’t compile`;

  it('refuses the switch, leaving the last run where it was paused, and everything else runs', async () => {
    const page = await freshPage();
    page.withFrameClock(() => {
      const compile = page.refuse(target);
      const session = page.open(holding(HEAPS[order]));
      expect(session.run('insert', ['5']), `${other}: run('insert', ["5"])`).toBe('');
      session.pause();
      const { stepTimes, lastRun } = session.getSnapshot();
      session.seekToTime(stepTimes[1]);
      page.settle();
      expect(lastRun, `${other}: the last run before the switch`).toMatchObject({
        command: 'insert',
        args: ['5'],
      });
      expectRefused(page, session, switchTo(target), `${other}, an insert paused at its 2nd step`);
      expect(console.error, `${other}: errors logged, only by the switch`).toHaveBeenCalledTimes(1);
      session.finish();
      page.settle();
      expectRuns(page, session, POP_IT, `${other}, after the refused switch`);
      compile.mockRestore();
      expectRuns(page, session, switchTo(target), `once ${target}_heap.c can compile again`);
    });
  });
});

const TO_INSERT = [50, 30, 40, 10, 60];

describe.each(ORDERS)('keys to insert into a %s-heap whose program can’t open', (order) => {
  const own = `${order}_heap.c can’t compile`;

  it('from a link: leave an empty heap of that order, and the same link works later', async () => {
    const page = await freshPage();
    page.withFrameClock(() => {
      const compile = page.refuse(order);
      const link = { kind: 'state', state: { kind: 'insertInOrder', order, keys: TO_INSERT } };
      const session = page.open(link as InitialContent);
      const what = `${own}: a link that inserts ${show(TO_INSERT)}`;
      expect(session.state, `${what}: an empty ${order}-heap`).toEqual({ order, items: [] });
      expect(page.restingShownProblems([]), `${what}: nothing drawn`).toEqual([]);
      compile.mockRestore();
      const items = heapFrom(order, TO_INSERT);
      expect(
        page.open(link as InitialContent).state,
        `the link once ${order}_heap.c can compile again`
      ).toEqual({ order, items });
      expect(page.restingShownProblems(items), 'the drawing of that link').toEqual([]);
    });
  });

  it('from New: leave an empty heap of the order it had, and New works later', async () => {
    const page = await freshPage();
    page.withFrameClock(() => {
      const compile = page.refuse(order);
      const session = page.open(holding(HEAPS[order]));
      session.generate();
      page.settle();
      const what = `${own}: New on ${show(HEAPS[order])}`;
      expect(session.state, `${what}: an empty ${order}-heap`).toEqual({ order, items: [] });
      expect(page.restingShownProblems([]), `${what}: nothing drawn`).toEqual([]);
      compile.mockRestore();
      session.generate();
      page.settle();
      const { order: kept, items } = session.state as HeapState;
      const again = `New once ${order}_heap.c can compile again, giving ${show(items)}`;
      expect(kept, `${again}: the order`).toBe(order);
      expect(keyProblems(items, 7), `${again}: 7 keys`).toEqual([]);
      expect(page.restingShownProblems(items), `${again}: the drawing`).toEqual([]);
    });
  });

  it('replace a heap that was drawn, by loadKeys or by generate', async () => {
    const page = await freshPage();
    const { default: GraphicalHeap } = await import('./GraphicalHeap');
    page.withFrameClock(() => {
      page.refuse(order);
      const ways = [
        { how: `loadKeys('${order}', ${show(TO_INSERT)})`, start: HEAPS[otherOrder(order)] },
        { how: 'generate()', start: HEAPS[order] },
      ];
      ways.forEach(({ how, start }, index) => {
        const heap = new GraphicalHeap();
        heap.loadState(start);
        if (index === 0) heap.loadKeys(order, TO_INSERT);
        else heap.generate();
        const what = `${own}: ${how} on ${show(start)}`;
        expect(heap.snapshotState(), `${what}: an empty ${order}-heap`).toEqual({
          order,
          items: [],
        });
        expect(page.restingShownProblems([]), `${what}: nothing drawn`).toEqual([]);
      });
    });
  });

  it.each([
    { from: 'a saved heap', wrap: (state: HeapState): unknown => state },
    { from: 'a link to a heap', wrap: (state: HeapState): unknown => ({ kind: 'heap', state }) },
  ])('$from is still drawn as it stands', async ({ from, wrap }) => {
    const page = await freshPage();
    page.withFrameClock(() => {
      page.refuse('max', 'min');
      const session = page.open({ kind: 'state', state: wrap(HEAPS[order]) });
      const what = `neither program can compile: ${from}, ${show(HEAPS[order])}`;
      expect(session.state, `${what}: kept as it stands`).toEqual(HEAPS[order]);
      expect(page.restingShownProblems(HEAPS[order].items), `${what}: the drawing`).toEqual([]);
      session.clear();
      expect(session.state, `${what}, then Clear`).toEqual({ order, items: [] });
      expect(console.error, `${what}: errors logged`).not.toHaveBeenCalled();
    });
  });
});

it('plain values that aren’t a max-heap need max_heap.c, and those that are don’t', async () => {
  const page = await freshPage();
  page.withFrameClock(() => {
    page.refuse('max', 'min');
    const session = page.open(holding(HEAPS.min));
    session.loadData([9, 4, 7]);
    expect(session.state, 'neither program can compile: loadData([9, 4, 7]), a max-heap').toEqual({
      order: 'max',
      items: [9, 4, 7],
    });
    session.loadData([4, 9, 7]);
    expect(session.state, 'neither program can compile: loadData([4, 9, 7]), not a heap').toEqual({
      order: 'max',
      items: [],
    });
  });
});

it('the page works without the crumbs wasm: nothing fetches or loads it', async () => {
  const page = await freshPage();
  const instantiated = vi.spyOn(WebAssembly, 'instantiate');
  const fetched = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network'));
  page.withFrameClock(() => {
    const session = page.open();
    const { order, items } = session.state as HeapState;
    expect(order, 'a new heaps page: its order').toBe('max');
    expect(keyProblems(items, 7), `a new heaps page, ${show(items)}: its keys`).toEqual([]);
    const crumbless = 'crumbs.wasm never loaded';
    [INSERT_5, POP_IT, switchTo('min'), INSERT_5, POP_IT, switchTo('max')].forEach((run) =>
      expectRuns(page, session, run, crumbless)
    );
  });
  expect(
    instantiated,
    'after New, inserts, pops and switches: WebAssembly.instantiate, which only crumbs.ts calls'
  ).not.toHaveBeenCalled();
  expect(fetched, 'after New, inserts, pops and switches: files fetched').not.toHaveBeenCalled();
});
