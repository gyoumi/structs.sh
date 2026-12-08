// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HashOp, ProbingStrategy } from '@/Services/challenges/challenges';
import { canvasTheme, setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import GraphicalDataStructureFactory from '@/visualiser-src/common/GraphicalDataStructureFactory';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { VisualiserSession } from '@/visualiser/session';
import {
  allShownValues,
  expectedValues,
  K,
  pictureOf,
  resetCanvases,
  setUpHashTableEnvironment,
  show,
  T,
  table,
  wasmRun,
  wrapShown,
} from '@/test/hashTableVisualiser';
import GraphicalHashTable from './data-structure/GraphicalHashTable';
import type { ProbingTableState } from './util/probingState';

/**
 * VisualiserSession with a quadratic or double hashing table (docs/hash-table-v2.md, step 2b):
 * retheme() redraws it, idle or mid-run, and the redrawn table keeps its strategy, so a replayed
 * run shows the same C code and probes the same buckets. Needs `pnpm run challenges` first.
 */

setUpHashTableEnvironment();

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
});

afterEach(() => {
  vi.restoreAllMocks();
  setCanvasTheme();
});

const ins = (key: number): HashOp => ({ kind: 'insert', key });

/** The line that computes the probe, which tells the strategies' C apart. */
const PROBE_LINE: Record<Exclude<ProbingStrategy, 'linear'>, string> = {
  quadratic: 'int idx = (start + i * i) % ht->size;',
  double: 'int idx = (start + i * step) % ht->size;',
};

/** 0, 11, 22, 33, 44 (all hash to 0) where quadratic probing puts them: 0, 1, 4, 9, 5. */
const Q_COLLIDE = table({ 0: K(0), 1: K(11), 4: K(22), 5: K(44), 9: K(33) });
const Q_DEL = table({ 0: K(0), 1: T, 4: K(22) });
/** 12 in 1 and 6 in 6; 23 hashes to 1 with step 7 - 23 % 7 = 5. */
const D_HOP = table({ 1: K(12), 6: K(6) });
const D_DEL = table({ 0: K(0), 3: T, 6: K(11) });

describe('VisualiserSession.retheme() keeps the probing strategy', () => {
  type Seen = { before: unknown; ink: string; code: string };
  let instances: { table: GraphicalHashTable; inserts: Seen[] }[] = [];
  const latest = () => instances[instances.length - 1];

  const attach = (state: ProbingTableState) => {
    instances = [];
    vi.spyOn(GraphicalDataStructureFactory, 'create').mockImplementation(() => {
      const hashTable = new GraphicalHashTable();
      const entry = { table: hashTable, inserts: [] as Seen[] };
      const insert = hashTable.insert.bind(hashTable);
      hashTable.insert = (value: number) => {
        const before = hashTable.snapshotState();
        const producer = insert(value);
        entry.inserts.push({ before, ink: canvasTheme.ink, code: producer.code });
        return producer;
      };
      instances.push(entry);
      return hashTable;
    });
    const session = new VisualiserSession();
    session.attach('Hash Tables', canvasThemes.light, [], undefined, true);
    latest().table.loadSlots(state.slots, state.strategy);
    return session;
  };

  it.each([
    { strategy: 'quadratic', slots: Q_DEL },
    { strategy: 'double', slots: D_DEL },
  ] as const)('idle: redraws the same $strategy table in the dark theme', (state) => {
    const session = attach(state);
    session.retheme(canvasThemes.dark);
    expect(
      latest().table.snapshotState(),
      `idle retheme(dark) of ${state.strategy} ${pictureOf(state.slots)}: snapshotState() of the redrawn table`
    ).toEqual(state);
    expect(allShownValues(), `idle retheme(dark) of ${state.strategy}: buckets drawn`).toEqual(
      state.slots.map(expectedValues)
    );
    session.dispose();
  });

  it.each([
    {
      strategy: 'quadratic',
      slots: Q_COLLIDE,
      key: 55,
      stop: 5,
      wrap: true,
      what: 'probing 5 after 9',
    },
    { strategy: 'double', slots: D_HOP, key: 23, stop: 1, wrap: false, what: 'the second hash' },
  ] as const)(
    'mid-run $strategy insert($key): replays the same strategy from the pre-run table, at the same stop ($what)',
    ({ strategy, slots, key, stop, wrap }) => {
      const state: ProbingTableState = { strategy, slots };
      const run = `${strategy} ${pictureOf(slots)} insert(${key})`;
      const session = attach(state);
      const after = wasmRun(slots, ins(key), strategy);
      expect(session.run('insert', [String(key)]), `session.run for ${run}`).toBe('');
      const original = latest();
      expect(
        session.getSnapshot().code.join('\n').includes(PROBE_LINE[strategy]),
        `${run}: the session's code should contain "${PROBE_LINE[strategy]}"; got ${show(session.getSnapshot().code)}`
      ).toBe(true);
      session.pause();
      session.seekToTime(session.getSnapshot().stepTimes[stop]);
      const before = session.getSnapshot();

      session.retheme(canvasThemes.dark);
      const rebuilt = latest();
      expect(
        rebuilt !== original,
        `${run}: mid-run retheme(dark) builds a new GraphicalHashTable`
      ).toBe(true);
      expect(
        rebuilt.inserts.map(({ before: start, ink }) => ({ start, ink })),
        `${run}: mid-run retheme(dark) replays insert(${key}) once, in dark ink, from the pre-run ${strategy} state`
      ).toEqual([{ start: state, ink: canvasThemes.dark.ink }]);
      expect(
        rebuilt.inserts[0]?.code.includes(PROBE_LINE[strategy]),
        `${run}: the replayed insert's C should contain "${PROBE_LINE[strategy]}"; got:\n${rebuilt.inserts[0]?.code}`
      ).toBe(true);
      const now = session.getSnapshot();
      expect(now.step, `${run}: retheme keeps step ${before.step}`).toBe(before.step);
      expect(now.playback, `${run}: a paused run stays paused after retheme`).toBe('paused');
      expect(wrapShown(), `${run}: after retheme at stop ${stop}, the wrap arc`).toBe(wrap);

      session.finish();
      expect(
        allShownValues(),
        `${run}: finishing after retheme shows ${pictureOf(after.slots)}`
      ).toEqual(after.slots.map(expectedValues));
      expect(
        latest().table.snapshotState(),
        `${run}: after retheme and finish, snapshotState() keeps the strategy`
      ).toEqual({ strategy, slots: after.slots });
      session.dispose();
    }
  );
});
