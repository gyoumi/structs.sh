// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { builtOf, COMMAND, emptyOf, STRATEGIES, type Strategy } from '@/test/hashTablePicker';
import { setUpHashTableEnvironment } from '@/test/hashTableVisualiser';
import { shownError, snapshotWithoutError } from '@/test/operationError';
import { canvasThemes } from '@/visualiser/canvasThemes';

// A switch in a browser that can't open the new strategy's C (11c in section 28 of docs/structs-compiler.md): refused,
// on an empty table too, and nothing else changes. The page's modules are imported afresh for each test, so no C is open
// yet. A linear table and a chained one can each be refused every strategy but their own.

const FAILED = 'Couldn’t load the C code. Try again.';
const REFUSED = 'The test refused to compile it.';

setUpHashTableEnvironment();

/** 12, 23 and 34 start at bucket 1, and 32 at bucket 10. 23 is deleted. */
const KEYS = [12, 23, 34, 32];
const LEFT = [12, 34, 32];

const freshPage = async () => {
  vi.resetModules();
  const { VisualiserSession } = await import('@/visualiser/session');
  const { canvasMarkup, resetCanvases, withFrameClock } =
    await import('@/test/hashTableVisualiser');
  resetCanvases();
  const open = (state: unknown) => {
    const session = new VisualiserSession();
    session.attach('Hash Tables', canvasThemes.light, { kind: 'state', state }, undefined, true);
    return session;
  };
  const { Module } = WebAssembly;
  /** Makes compiling any C throw while `refuse` is true. A program that is open already stays open. */
  const watchCompiling = ({ refuse }: { refuse: boolean }) =>
    vi.spyOn(WebAssembly, 'Module').mockImplementation(function compiled(bytes: BufferSource) {
      if (refuse) throw new RangeError(REFUSED);
      return new Module(bytes);
    } as unknown as typeof WebAssembly.Module);
  return { canvasMarkup, withFrameClock, open, watchCompiling };
};

type Page = Awaited<ReturnType<typeof freshPage>>;
type Session = ReturnType<Page['open']>;

/** Everything the page shows and keeps, but for the error. */
const everything = (page: Page, session: Session) => ({
  state: session.state,
  data: session.data,
  snapshot: snapshotWithoutError(session.getSnapshot()),
  drawing: page.canvasMarkup(),
});

const expectRefused = (page: Page, session: Session, to: Strategy, when: string) => {
  const before = everything(page, session);
  const what = `${when}: ${COMMAND[to]} while its C can’t compile`;
  expect(session.run(COMMAND[to], []), `${what}: the message`).toBe(FAILED);
  expect(
    everything(page, session),
    `${what}: the saved state, the keys, the drawing, and the last run with where it is and whether it plays`
  ).toEqual(before);
  expect(session.getSnapshot().operationError, `${what}: the error the page shows`).toEqual(
    shownError(COMMAND[to], FAILED)
  );
  expect(console.error, `${what}: the reason, logged for whoever looks`).toHaveBeenLastCalledWith(
    expect.objectContaining({ message: REFUSED })
  );
};

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

const PAIRS = (['linear', 'chaining'] as const).flatMap((from) =>
  STRATEGIES.filter((to) => to !== from).map((to) => ({ from, to }))
);

describe.each(PAIRS)('$from to $to, whose C can’t open', ({ from, to }) => {
  it.each([
    { what: 'a table with keys', state: builtOf(from, KEYS, [23]), after: builtOf(to, LEFT) },
    { what: 'an empty table', state: emptyOf(from), after: emptyOf(to) },
  ])('refuses the switch on $what, and makes it once the C can open', async (table) => {
    const page = await freshPage();
    page.withFrameClock(() => {
      const compile = page.watchCompiling({ refuse: true });
      const session = page.open(table.state);
      const what = `${table.what} under ${from}`;
      expectRefused(page, session, to, what);
      expectRefused(page, session, to, `${what}, a second try`);
      compile.mockRestore();
      const again = `${what}: ${COMMAND[to]} once its C can compile again`;
      expect(session.run(COMMAND[to], []), `${again}: no message`).toBe('');
      session.finish();
      expect(session.state, `${again}: the table`).toEqual(table.after);
      expect(session.getSnapshot().operationError, `${again}: no error left showing`).toEqual({
        status: 'none',
      });
    });
  });
});

it.each(PAIRS)(
  '$from to $to, whose C can’t open: an insert that is playing goes on playing',
  async ({ from, to }) => {
    const page = await freshPage();
    page.withFrameClock(() => {
      const session = page.open(builtOf(from, KEYS));
      const what = `${from}, insert(45) playing`;
      expect(session.run('insert', ['45']), `${what}: no message`).toBe('');
      vi.advanceTimersByTime(700);
      const { playback, progress } = session.getSnapshot();
      expect(playback, `${what}, 700 ms in`).toBe('playing');
      page.watchCompiling({ refuse: true });
      expectRefused(page, session, to, what);
      vi.advanceTimersByTime(200);
      const later = session.getSnapshot();
      expect(later.playback, `${what}, a refused ${COMMAND[to]}, 200 ms later`).toBe('playing');
      expect(later.progress, `${what}, 200 ms later: further on than ${progress}%`).toBeGreaterThan(
        progress
      );
    });
  }
);
