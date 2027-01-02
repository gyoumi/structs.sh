import { type FilledChains, keysOfChains } from './hash-table-chains';
import type { FilledBuckets, ProbingStrategy } from './hash-table-checks';
import type { Strategy } from './hash-table-strategy';
import type { MotionCase } from './motion-cases';
import type { VisualiserOperation } from './visualiser-cases';

/**
 * The runs of the hash table page that switch strategy with the header's picker, which visualiser-motion.spec.ts reads
 * part of the way through their steps. Between them a row stays a row, a row becomes a column and a column a row, DEL
 * marks go, a probe wraps round the end, an empty table changes at once, and an insert and a second switch start from what
 * a switch left on the canvas.
 *
 * They are recorded from this page. Before 11d they were of the page built from 25ee0c161, which this one had to match, and
 * nothing but the camera changed when they were made again, past the differences 11c allows (section 28 of
 * docs/structs-compiler.md). None of the sessions has a delete that stops at an empty bucket, for the reason hash-table-motion-cases.ts gives.
 */

type Run = Pick<MotionCase, 'name' | 'data' | 'table' | 'chains' | 'strategy' | 'operations'>;

const COMMANDS = { linear: 'switchToLinear', quadratic: 'switchToQuadratic', double: 'switchToDouble', chaining: 'switchToChaining' } as const satisfies Record<Strategy, string>;

const to = (strategy: Strategy): VisualiserOperation => ({ command: COMMANDS[strategy], args: [] });
const insert = (key: number): VisualiserOperation => ({ command: 'insert', args: [key] });
const search = (key: number): VisualiserOperation => ({ command: 'search', args: [key] });
const remove = (key: number): VisualiserOperation => ({ command: 'delete', args: [key] });

const row = (name: string, strategy: ProbingStrategy, table: FilledBuckets, ...operations: VisualiserOperation[]): Run => ({
  name,
  data: Object.values(table).filter((key) => key !== 'DEL'),
  table,
  ...(strategy === 'linear' ? {} : { strategy }),
  operations,
});

const column = (name: string, chains: FilledChains, ...operations: VisualiserOperation[]): Run => ({ name, data: keysOfChains(chains), chains, operations });

/** 21 went round the end from bucket 10, and a key was deleted from bucket 3. Quadratic probing takes 10 round the end. */
const LINEAR = { 0: 21, 1: 12, 2: 23, 3: 'DEL', 4: 34, 10: 10 } as const;
/** 33 looked at 0, 1 and 4 on its way to 9. */
const QUADRATIC = { 0: 0, 1: 11, 3: 3, 4: 'DEL', 9: 33 } as const;
/** 32 looked at 10 and 0 on its way to 3. Under linear probing 21 goes to 10, and 32 and then 10 go round the end. */
const QUADRATIC_ROUND_THE_END = { 0: 21, 2: 'DEL', 3: 32, 10: 10 } as const;
/** 11 is 3 buckets on from 0, and 22 is 6 on. */
const DOUBLE = { 0: 0, 3: 11, 6: 22, 7: 'DEL', 9: 20 } as const;
const CHAINED = { 0: [0, 11, 22], 10: [10, 21] };
/** 11 keys, which fill a row. */
const ELEVEN = { 0: [0, 11, 22], 1: [1, 12], 5: [5, 16, 27], 10: [98, 54, 10] };
const LONG_CHAIN = { 0: [99, 0, 11, 22, 33, 44], 10: [21] };

const SINGLE: Run[] = [
  row('linear-to-quadratic', 'linear', LINEAR, to('quadratic')),
  row('linear-to-double', 'linear', LINEAR, to('double')),
  row('linear-to-chaining', 'linear', LINEAR, to('chaining')),
  row('quadratic-to-linear', 'quadratic', QUADRATIC, to('linear')),
  row('quadratic-to-linear-round-the-end', 'quadratic', QUADRATIC_ROUND_THE_END, to('linear')),
  row('quadratic-to-double', 'quadratic', QUADRATIC, to('double')),
  row('double-to-quadratic', 'double', DOUBLE, to('quadratic')),
  row('double-to-chaining', 'double', DOUBLE, to('chaining')),
  row('one-key', 'linear', { 1: 'DEL', 5: 16 }, to('quadratic')),
  column('chaining-to-linear', CHAINED, to('linear')),
  column('chaining-to-quadratic', CHAINED, to('quadratic')),
  column('chaining-to-double', CHAINED, to('double')),
  column('chaining-to-a-full-row', ELEVEN, to('linear')),
  column('chaining-from-a-long-chain', LONG_CHAIN, to('double')),
  row('empty-linear-to-chaining', 'linear', {}, to('chaining')),
  row('only-tombstones-to-double', 'linear', { 2: 'DEL', 3: 'DEL' }, to('double')),
  column('empty-chaining-to-quadratic', {}, to('quadratic')),
  row('linear-to-quadratic-then-insert', 'linear', LINEAR, to('quadratic'), insert(45)),
  row('linear-to-chaining-then-insert', 'linear', LINEAR, to('chaining'), insert(45)),
  column('chaining-to-double-then-insert', CHAINED, to('double'), insert(33)),
  row('empty-to-chaining-then-insert', 'linear', {}, to('chaining'), insert(7), insert(18)),
];

const PHONE: Run[] = [
  row('linear-to-quadratic', 'linear', LINEAR, to('quadratic')),
  row('linear-to-chaining', 'linear', LINEAR, to('chaining')),
  column('chaining-to-linear', CHAINED, to('linear')),
];

const SESSION = row('every-strategy-in-turn', 'linear', LINEAR, to('quadratic'), insert(45), remove(12), to('chaining'), insert(56), remove(23), to('double'), search(45), insert(7), to('linear'), insert(18), to('chaining'));

const THEMES = ['light', 'dark'] as const;

export const HASH_SWITCH_MOTION_CASES: MotionCase[] = [
  ...SINGLE.map((c): MotionCase => ({ topic: 'hash-tables', ...c, name: `switch-${c.name}`, theme: 'light', screen: 'desktop' })),
  ...PHONE.map((c): MotionCase => ({ topic: 'hash-tables', ...c, name: `switch-phone-${c.name}`, theme: 'light', screen: 'phone' })),
  ...THEMES.map((theme): MotionCase => ({ topic: 'hash-tables', ...SESSION, name: `switch-session-${SESSION.name}-${theme}`, theme, screen: 'desktop' })),
];
