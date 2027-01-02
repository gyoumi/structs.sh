import type { HeapOrder } from './heap-page';
import type { MotionCase } from './motion-cases';
import type { VisualiserOperation } from './visualiser-cases';

/**
 * The runs of the heap page that visualiser-motion.spec.ts reads part of the way through their steps. Between them they
 * reach every kind of step and every branch of the page's C: a key that settles at once, part way or at the root, a
 * parent with one child or two, equal keys, a last row that starts or goes, and a heap that is empty or full.
 * `switchToMin` and `switchToMax` are picked in the header's Heap order picker, not the Operations menu.
 */

type Run = Pick<MotionCase, 'name' | 'data' | 'operations'> & { order: HeapOrder };

const insert = (key: number): VisualiserOperation => ({ command: 'insert', args: [key] });
const POP: VisualiserOperation = { command: 'pop', args: [] };
const TO_MIN: VisualiserOperation = { command: 'switchToMin', args: [] };
const TO_MAX: VisualiserOperation = { command: 'switchToMax', args: [] };

const run = (name: string, order: HeapOrder, data: number[], ...operations: VisualiserOperation[]): Run => ({ name, order, data, operations });

const MAX_5 = [90, 70, 80, 20, 60];
const MAX_7 = [90, 80, 70, 60, 50, 40, 30];
const MAX_8 = [90, 70, 80, 60, 50, 40, 30, 20];
const MIN_7 = [10, 20, 30, 40, 50, 60, 70];
const MAX_14 = [99, 90, 80, 70, 60, 50, 40, 30, 20, 10, 9, 8, 7, 6];
const MIN_14 = MAX_14.map((key) => 99 - key);
const MAX_15 = [...MAX_14, 5];
const MIN_15 = [...MIN_14, 94];

const SINGLE: Run[] = [
  run('max-insert-into-empty', 'max', [], insert(42)),
  run('max-insert-settles-at-once', 'max', MAX_5, insert(10)),
  run('max-insert-sifts-to-the-root', 'max', MAX_5, insert(95)),
  run('max-insert-equal-to-its-parent', 'max', MAX_5, insert(80)),
  run('max-insert-starts-a-row', 'max', MAX_7, insert(85)),
  run('max-insert-fills-the-heap', 'max', MAX_14, insert(45)),
  run('max-insert-into-full', 'max', MAX_15, insert(50)),
  run('max-pop-empty', 'max', [], POP),
  run('max-pop-one-key', 'max', [42], POP),
  run('max-pop-two-keys', 'max', [50, 30], POP),
  run('max-pop-swaps-with-its-only-child', 'max', [50, 40, 30], POP),
  run('max-pop-stays-above-its-only-child', 'max', [50, 30, 40], POP),
  run('max-pop-right-then-left', 'max', [90, 70, 80, 60, 50, 75, 40, 30, 20, 10, 5, 65], POP),
  run('max-pop-tie-goes-left', 'max', [90, 50, 50, 10, 20], POP),
  run('max-pop-equal-to-its-children', 'max', [90, 50, 50, 50], POP),
  run('max-pop-ends-a-row', 'max', MAX_8, POP),
  run('max-switch-to-min', 'max', MAX_5, TO_MIN),
  run('max-switch-equal-keys', 'max', [50, 50, 20, 50, 20, 20], TO_MIN),
  run('max-switch-empty', 'max', [], TO_MIN),
  run('min-switch-one-key', 'min', [42], TO_MAX),
  run('min-switch-to-max', 'min', MIN_7, TO_MAX),
  run('min-insert-sifts-part-way', 'min', MIN_7, insert(15)),
  run('min-insert-sifts-to-the-root', 'min', MIN_7, insert(5)),
  run('min-pop-15-keys', 'min', MIN_15, POP),
  run('min-pop-tie-goes-left', 'min', [10, 20, 20, 40, 30], POP),
];

const SESSIONS: Run[] = [
  run('every-operation-in-turn', 'max', [70, 50, 60, 10, 40, 30, 20], insert(65), POP, TO_MIN, insert(5), POP, TO_MAX, insert(65)),
  run('down-to-empty-and-up-again', 'min', [20, 30], POP, POP, POP, TO_MAX, insert(7), insert(7), insert(9), POP),
  run('filled-then-switched', 'min', MIN_14, insert(0), insert(1), TO_MAX, POP, insert(99)),
];

/** A heap of more than 7 keys has a last row wider than a phone. */
const PHONE: Run[] = [
  run('max-insert-starts-a-row', 'max', MAX_7, insert(85)),
  run('min-pop-15-keys', 'min', MIN_15, POP),
  run('max-switch-to-min', 'max', MAX_8, TO_MIN),
];

const THEMES = ['light', 'dark'] as const;

export const HEAP_MOTION_CASES: MotionCase[] = [
  ...SINGLE.map((c): MotionCase => ({ topic: 'heaps', ...c, theme: 'light', screen: 'desktop' })),
  ...PHONE.map((c): MotionCase => ({ topic: 'heaps', ...c, name: `phone-${c.name}`, theme: 'light', screen: 'phone' })),
  ...SESSIONS.flatMap((c) => THEMES.map((theme): MotionCase => ({ topic: 'heaps', ...c, name: `session-${c.name}-${theme}`, theme, screen: 'desktop' }))),
];
