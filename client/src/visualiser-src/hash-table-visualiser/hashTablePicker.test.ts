// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { resetCanvases, setUpHashTableEnvironment, show } from '@/test/hashTableVisualiser';
import {
  attach,
  describeState,
  drawing,
  emptyOf,
  expectDrawnEmpty,
  generatedProblems,
  KEYS,
  keysIn,
  runToEnd,
  STRATEGIES,
  withDel,
  withKeys,
} from '@/test/hashTablePicker';
import GraphicalHashTable from './data-structure/GraphicalHashTable';

/**
 * The hash table's side of the shared strategy picker (docs/hash-table-v2.md, step 3b), apart from
 * switching (hashTableSwitch.test.ts):
 *
 * - four switch commands, kept out of the Operations menu;
 * - emptyVariantState(), so Clear (VisualiserController.clearDataStructure, which session.clear()
 *   calls) and New (generateDataStructure: clear, then generate) keep the strategy;
 * - New inserts v1's random keys (5 or 6 distinct keys 0–99, two sharing a home bucket) under the
 *   current strategy.
 *
 * Everything runs through VisualiserSession, as the page does, against the real crumbs.wasm.
 * Needs `pnpm run crumbs` first.
 */

setUpHashTableEnvironment();

beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  resetCanvases();
});

afterEach(() => setCanvasTheme());

// ---------------------------------------------------------------------------------------------

describe('GraphicalHashTable commands', () => {
  it('documentation: insert, search and delete take a value and stay in the menu; the four switches take none and stay out of it', () => {
    resetCanvases();
    const { documentation } = new GraphicalHashTable();
    const want: Record<string, { args: string[]; hidden: boolean }> = {
      insert: { args: ['value'], hidden: false },
      search: { args: ['value'], hidden: false },
      delete: { args: ['value'], hidden: false },
      switchToLinear: { args: [], hidden: true },
      switchToQuadratic: { args: [], hidden: true },
      switchToDouble: { args: [], hidden: true },
      switchToChaining: { args: [], hidden: true },
    };
    expect(
      Object.keys(documentation).sort(),
      `GraphicalHashTable documentation commands, got ${show(Object.keys(documentation))}`
    ).toEqual(Object.keys(want).sort());
    const ids = Object.entries(want).map(([command, { args, hidden }]) => {
      const usage = documentation[command];
      expect(usage, `documentation.${command} should exist`).toBeDefined();
      expect(usage.args, `documentation.${command}.args should be ${show(args)}`).toEqual(args);
      expect(
        usage.description.trim().length > 0,
        `documentation.${command}.description should be non-empty, got ${show(usage.description)}`
      ).toBe(true);
      expect(
        usage.menu === 'hidden',
        `documentation.${command}.menu should ${hidden ? '' : 'not '}be 'hidden', got ${show(usage.menu)}`
      ).toBe(hidden);
      return usage.id;
    });
    expect(new Set(ids).size, `the seven command ids should all differ, got ${show(ids)}`).toBe(7);
  });
});

describe('GraphicalHashTable.emptyVariantState() keeps the strategy and nothing else', () => {
  const CASES = STRATEGIES.flatMap((strategy) => [
    { strategy, build: emptyOf, what: 'empty' },
    { strategy, build: withKeys, what: `holding ${KEYS.join(', ')}` },
    { strategy, build: withDel, what: `holding ${KEYS.join(', ')}, 11 deleted` },
  ]);

  it.each(CASES)(
    'on a $strategy table $what: restoring it into a fresh table gives an empty $strategy table',
    ({ strategy, build, what }) => {
      const state = build(strategy);
      const hashTable = new GraphicalHashTable();
      hashTable.restoreState(state);
      const label = `a ${strategy} table ${what} (${describeState(state)}), emptyVariantState()`;
      const empty = hashTable.emptyVariantState();
      expect(hashTable.snapshotState(), `${label}: the table itself should be unchanged`).toEqual(
        state
      );

      resetCanvases();
      const fresh = new GraphicalHashTable();
      fresh.restoreState(empty);
      const restored = `${label} gave ${show(empty)}; a fresh GraphicalHashTable restoreState() of it`;
      expect(
        fresh.snapshotState(),
        `${restored}: want an empty ${strategy} table, ${describeState(emptyOf(strategy))}`
      ).toEqual(emptyOf(strategy));
      expect(fresh.data, `${restored}: data`).toEqual([]);
    }
  );
});

describe('Clear keeps the strategy', () => {
  it.each(STRATEGIES)(
    'session.clear() on a %s table that has run insert(33) leaves an empty table of that strategy',
    (strategy) => {
      const start = withDel(strategy);
      const what = `a ${strategy} table (${describeState(start)}) after insert(33)`;
      const session = attach(start, `a ${strategy} table`);
      expect(runToEnd(session, 'insert', ['33'], what), `${what}: run('insert', ['33'])`).toBe('');
      session.clear();
      expect(
        session.state,
        `${what}, then session.clear(): want an empty ${strategy} table, got ${describeState(session.state)}`
      ).toEqual(emptyOf(strategy));
      expect(session.data, `${what}, then session.clear(): data`).toEqual([]);
      expectDrawnEmpty(drawing(), strategy, `${what}, then session.clear()`);
      session.dispose();
    }
  );
});

describe('New hash table keeps the strategy', () => {
  const RUNS = 20;

  it.each(STRATEGIES)(
    `session.generate() ${RUNS} times on a %s table gives v1's random table placed by that strategy`,
    (strategy) => {
      const start = withKeys(strategy);
      const session = attach(start, `a ${strategy} table`);
      for (let run = 1; run <= RUNS; run += 1) {
        session.generate();
        const { state } = session;
        const label = `attached to ${describeState(start)}, session.generate() run ${run} gave ${describeState(state)}`;
        const problems = generatedProblems(strategy, state);
        expect(problems, `${label}: problems ${show(problems)}`).toEqual([]);
        expect(
          [...session.data].sort((a, b) => a - b),
          `${label}: session.data should be the table's keys`
        ).toEqual(keysIn(state).sort((a, b) => a - b));
      }
      session.dispose();
    }
  );
});
