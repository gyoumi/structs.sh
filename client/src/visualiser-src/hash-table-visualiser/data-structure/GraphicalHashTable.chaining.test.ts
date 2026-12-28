// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  chainCallText,
  chained,
  chains,
  describeChains,
  pictureOfChains,
  type Chains,
} from '@/test/chainedTables';
import { chainAnswer } from '@/test/chainModel';
import { allChainLayoutProblems, drawnChains, setUpChainingEnvironment } from '@/test/hashChains';
import { CAPACITY, del, K, table, type HashOp } from '@/test/hashTables';
import { play, resetCanvases, show } from '@/test/hashTableVisualiser';
import { createRng } from '@/test/sortingParity';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { VisualiserSession } from '@/visualiser/session';
import { shareLink } from '@/visualiser/topics';
import GraphicalHashTable from './GraphicalHashTable';

// The chains a table keeps ("State and links" of 11b, section 28 of docs/structs-compiler.md): from loadChains or a saved
// state, through operations, and through the page's Clear and New.

setUpChainingEnvironment();

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
});

afterEach(() => {
  vi.restoreAllMocks();
  setCanvasTheme();
});

const START = chains({ 1: [12, 23, 34], 2: [2], 4: [4, 15] });
const PICTURE = pictureOfChains(START);

const loaded = (start: Chains = START) => {
  const hashTable = new GraphicalHashTable();
  hashTable.loadChains(start);
  return hashTable;
};

const chainsOf = (state: unknown) => (state as { chains: Chains }).chains;

/** What is wrong with a table New made: 5 or 6 different keys, each in its own bucket, and two sharing one. */
const generatedProblems = (made: Chains): string[] => {
  const keys = made.flat();
  const lost = made.flatMap((chain, b) => chain.filter((key) => key % CAPACITY !== b));
  return [
    keys.length === 5 || keys.length === 6 ? '' : `${keys.length} keys`,
    new Set(keys).size === keys.length ? '' : 'a key twice',
    made.some((chain) => chain.length > 1) ? '' : 'no two keys that share a bucket',
    lost.length === 0 ? '' : `${show(lost)} outside their buckets`,
  ].filter(Boolean);
};

const expectDrawn = (want: Chains, what: string) => {
  expect(drawnChains(), `${what}: the chains drawn`).toEqual(describeChains(want));
  expect(allChainLayoutProblems(), `${what}: where they are drawn`).toEqual([]);
};

describe('loadChains, snapshotState and restoreState', () => {
  it('loadChains keeps its own copy of the chains', () => {
    const given = START.map((chain) => [...chain]);
    const hashTable = loaded(given);
    given[1].push(45);
    given[0] = [11];
    const what = `loadChains(${PICTURE}), then changing the array given`;
    expect(hashTable.snapshotState(), `${what}: the table`).toEqual(chained(START));
    expect(hashTable.data, `${what}: its keys, bucket by bucket, first node first`).toEqual([
      12, 23, 34, 2, 4, 15,
    ]);
    expectDrawn(START, what);
  });

  it('a chained table over a probing one, and a probing one over it, leave nothing of the other', () => {
    const hashTable = new GraphicalHashTable();
    const slots = table({ 1: K(12), 2: K(23) });
    hashTable.loadSlots(slots, 'quadratic');
    hashTable.restoreState(chained(START));
    expect(hashTable.snapshotState(), `quadratic, then ${PICTURE}: the table`).toEqual(
      chained(START)
    );
    expectDrawn(START, `quadratic, then ${PICTURE}`);
    hashTable.restoreState({ strategy: 'quadratic', slots });
    expect(hashTable.snapshotState(), `then the quadratic table again`).toEqual({
      strategy: 'quadratic',
      slots,
    });
    expect(drawnChains(), 'then the quadratic table again: no chain left').toEqual(
      describeChains(chains())
    );
  });

  it.each([0, 10, 12])('%i chains are refused, and change nothing', (length) => {
    const hashTable = loaded();
    const bad = Array.from({ length }, (): number[] => []);
    expect(() => hashTable.loadChains(bad), `loadChains(${length} chains)`).toThrow(Error);
    expect(hashTable.snapshotState(), `${PICTURE}, then loadChains(${length} chains)`).toEqual(
      chained(START)
    );
  });

  it.each(['insert', 'search', 'delete'] as const)(
    '%s refuses a key outside 0 to 99 with a RangeError, and changes nothing',
    (kind) => {
      const hashTable = loaded();
      [-1, 100, 1.5, NaN].forEach((key) => {
        expect(() => hashTable[kind](key), `${kind}(${key}) on ${PICTURE}`).toThrow(RangeError);
      });
      expect(hashTable.snapshotState(), `${PICTURE} after ${kind} with four bad keys`).toEqual(
        chained(START)
      );
      expectDrawn(START, `${PICTURE} after ${kind} with four bad keys`);
    }
  );
});

describe('the chains an operation leaves', () => {
  it.each([1, 2, 3, 4])(
    'are right after each of 40 random operations in a row (seed %i)',
    (seed) => {
      expect.hasAssertions();
      const next = createRng(seed);
      const hashTable = loaded(chains());
      let now = chains();
      Array.from({ length: 40 }, (_, i) => i).forEach((i) => {
        const kind = (
          ['insert', 'insert', i < 20 ? 'insert' : 'delete', 'search', 'delete'] as const
        )[next(5)];
        const op: HashOp = { kind, key: next(35) };
        const call = `operation ${i + 1} of seed ${seed}, ${chainCallText(op, now)}`;
        now = chainAnswer(now, op).chains;
        play(hashTable[kind](op.key)).finish();
        expect(hashTable.snapshotState(), `${call}: the table it leaves`).toEqual(chained(now));
        expect(hashTable.data, `${call}: its keys, bucket by bucket`).toEqual(now.flat());
        expectDrawn(now, call);
      });
    }
  );
});

describe('generate and emptyVariantState', () => {
  it('emptyVariantState is an empty chained table', () => {
    const hashTable = loaded();
    expect(hashTable.emptyVariantState(), `of ${PICTURE}`).toEqual(chained(chains()));
    expect(hashTable.snapshotState(), `${PICTURE} itself, which it leaves alone`).toEqual(
      chained(START)
    );
  });

  it('generate inserts New’s keys into chains, 20 times over', () => {
    const hashTable = loaded();
    const tables = Array.from({ length: 20 }, () => {
      hashTable.generate();
      const made = chainsOf(hashTable.snapshotState());
      expect(hashTable.snapshotState(), 'generate() on a chained table: the table').toEqual(
        chained(made)
      );
      expectDrawn(made, `generate() on a chained table, giving ${pictureOfChains(made)}`);
      return made;
    });
    expect(
      tables.flatMap((made) =>
        generatedProblems(made).map((p) => `${pictureOfChains(made)}: ${p}`)
      ),
      'generate() on a chained table: what is wrong with any of 20'
    ).toEqual([]);
  });
});

describe('the page on a c link', () => {
  const LINK = 'c-122334-02--0415------';
  const pageWith = () => {
    const session = new VisualiserSession();
    const initial = { kind: 'state' as const, state: chained(START) };
    session.attach('Hash Tables', canvasThemes.light, initial, undefined, true);
    return session;
  };
  const linkOf = (session: VisualiserSession) =>
    shareLink('hash-tables', session.state, 'https://structs.sh').split('/').at(-1) ?? '';

  it('Clear and New both keep chaining, and so does what comes after', () => {
    const session = pageWith();
    const page = `the page on ${LINK}`;
    expect(linkOf(session), `${page}: its share link`).toBe(LINK);

    session.clear();
    expect(linkOf(session), `${page}, then Clear: its share link`).toBe('c----------');
    expectDrawn(chains(), `${page}, then Clear`);
    [0, 11, 22].forEach((key) => {
      expect(session.run('insert', [String(key)]), `${page}, Clear, insert(${key})`).toBe('');
      session.finish();
    });
    expect(session.state, `${page}, Clear, then inserting 0, 11 and 22: one chain`).toEqual(
      chained(chains({ 0: [0, 11, 22] }))
    );

    session.generate();
    const link = linkOf(session);
    expect(link[0], `${page}, then New: the letter of its share link, ${link}`).toBe('c');
    const made = chainsOf(session.state);
    expect(generatedProblems(made), `${page}, then New, giving ${link}: what is wrong`).toEqual([]);
    expectDrawn(made, `${page}, then New, giving ${link}`);
    session.dispose();
  });
});

describe('a browser that can’t open separate_chaining.c', () => {
  const FAILED = 'Couldn’t load the C code. Try again.';
  const REFUSED = 'The test refused to compile it.';
  const CANT = `${PICTURE} when separate_chaining.c can’t compile`;

  afterEach(() => vi.resetModules());

  /** The page's modules afresh, so that no C file is open yet. */
  const freshPage = async () => {
    vi.resetModules();
    const { VisualiserSession: Session } = await import('@/visualiser/session');
    const session = new Session();
    const initial = { kind: 'state' as const, state: chained(START) };
    session.attach('Hash Tables', canvasThemes.light, initial, undefined, true);
    const { Module } = WebAssembly;
    const compile = (refuse: boolean) =>
      vi.spyOn(WebAssembly, 'Module').mockImplementation(function compiled(bytes: BufferSource) {
        if (refuse) throw new RangeError(REFUSED);
        return new Module(bytes);
      } as unknown as typeof WebAssembly.Module);
    return { session, compile };
  };

  it('refuses an operation and leaves New empty and chained, and both work later', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { session, compile } = await freshPage();
    const refusing = compile(true);
    expect(session.run('insert', ['45']), `${CANT}: insert(45)'s message`).toBe(FAILED);
    expect(logged, `${CANT}: the reason, logged`).toHaveBeenLastCalledWith(
      expect.objectContaining({ message: REFUSED })
    );
    expect(session.getSnapshot().lastRun, `${CANT}: no run has started`).toBe(null);
    expect(session.state, `${CANT}: the table, as it was`).toEqual(chained(START));
    expectDrawn(START, CANT);
    session.generate();
    expect(session.state, `${CANT}, New: an empty chained table`).toEqual(chained(chains()));
    expectDrawn(chains(), `${CANT}, New`);
    refusing.mockRestore();
    expect(session.run('insert', ['45']), 'insert(45) once it can compile again').toBe('');
    session.finish();
    expect(session.state, 'insert(45) once it can compile again: the table').toEqual(
      chained(chains({ 1: [45] }))
    );
  });

  it('compiles separate_chaining.c alone, once, and not to draw, retheme or clear a table', async () => {
    const { session, compile } = await freshPage();
    const counted = compile(false);
    session.retheme(canvasThemes.dark);
    session.clear();
    expect(
      counted,
      'opening a c link, a theme switch and Clear: C files compiled'
    ).toHaveBeenCalledTimes(0);
    [12, 23].forEach((key) => session.run('insert', [String(key)]));
    session.run(del(12).kind, ['12']);
    session.generate();
    expect(counted, 'then two inserts, a delete and New: C files compiled').toHaveBeenCalledTimes(
      1
    );
  });
});
