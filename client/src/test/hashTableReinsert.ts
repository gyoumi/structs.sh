import { expect } from 'vitest';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import { CURRENT, PREV } from '@/visualiser-src/linked-list-visualiser/util/constants';
import type { VisualiserSession } from '@/visualiser/session';
import type { HashSlot } from '@/visualiser-src/hash-table-visualiser/c/hashTableStep';
import { ROLES } from './hashTableLook';
import { chained, chains, describeChains, type Chains } from './chainedTables';
import { drawnChains, markerAt } from './hashChains';
import {
  CAPACITY,
  canvasElement,
  isShown,
  K,
  normaliseColour,
  paintOf,
  positionOf,
  resetCanvases,
  shiftOf,
  show,
  T,
  table,
} from './hashTableVisualiser';
import { attach, builtOf, freshEmptyLayout, type Strategy } from './hashTablePicker';

/**
 * Helpers for the tests of the animated switch (11c in section 28 of docs/structs-compiler.md): tables to switch, worked
 * by hand, which e2e/tests/hash-table-switch.spec.ts uses too, and a reader for what the canvas shows at each stop of a
 * run. A switch can leave the old strategy's buckets on the canvas faded out, so everything here reads only what is
 * shown (opacity 0.5 or more, as `isShown` decides).
 */

/** s211223xx34----------10: 21 in 0 (home 10, wrapped), 12 in 1, 23 in 2, DEL in 3, 34 in 4, 10 in 10. */
export const LINEAR = table({ 0: K(21), 1: K(12), 2: K(23), 3: T, 4: K(34), 10: K(10) });
/** c001122----------1021: 0 → 11 → 22 in bucket 0, 10 → 21 in bucket 10. */
export const CHAINED = chained(chains({ 0: [0, 11, 22], 10: [10, 21] }));
/** q0011--03xx--------33--: 0 in 0, 11 in 1, 3 in 3, DEL in 4, 33 in 9 (probed 0, 1, 4, 9). */
export const QUADRATIC = {
  strategy: 'quadratic',
  slots: table({ 0: K(0), 1: K(11), 3: K(3), 4: T, 9: K(33) }),
};
/** s00112233445566--------: 0, 11, 22, 33, 44, 55, 66 (all home 0) in buckets 0 to 6, under linear probing. */
export const PACKED = table({
  0: K(0),
  1: K(11),
  2: K(22),
  3: K(33),
  4: K(44),
  5: K(55),
  6: K(66),
});
/** c00112233-0112----051627-----985410: 12 keys, 0 → 11 → 22 → 33, 1 → 12, 5 → 16 → 27, 98 → 54 → 10. */
export const TWELVE = chained(
  chains({ 0: [0, 11, 22, 33], 1: [1, 12], 5: [5, 16, 27], 10: [98, 54, 10] })
);

export const NAME: Record<Strategy, string> = {
  linear: 'linear probing',
  quadratic: 'quadratic probing',
  double: 'double hashing',
  chaining: 'separate chaining',
};

export interface Switch {
  from: Strategy;
  link: string;
  start: unknown;
  /** The keys in bucket order (each chain from its start), DEL left out. */
  keys: number[];
  to: Strategy;
  /** The table after the switch, worked by hand. */
  after: unknown;
  why: string;
}

export const SWITCHES: Switch[] = [
  {
    from: 'linear',
    link: 's211223xx34----------10',
    start: LINEAR,
    keys: [21, 12, 23, 34, 10],
    to: 'quadratic',
    after: {
      strategy: 'quadratic',
      slots: table({ 0: K(10), 1: K(12), 2: K(23), 5: K(34), 10: K(21) }),
    },
    why: '21 → 10; 12 → 1; 23: 1 full, 1+1 → 2; 34: 1, 2 full, 1+4 → 5; 10: 10 full, 10+1 wraps to 0; the DEL in 3 is gone',
  },
  {
    from: 'linear',
    link: 's211223xx34----------10',
    start: LINEAR,
    keys: [21, 12, 23, 34, 10],
    to: 'chaining',
    after: chained(chains({ 1: [12, 23, 34], 10: [21, 10] })),
    why: '12, 23 and 34 appended to chain 1; 21 (from bucket 0) appended to chain 10 before 10 (from bucket 10)',
  },
  {
    from: 'chaining',
    link: 'c001122----------1021',
    start: CHAINED,
    keys: [0, 11, 22, 10, 21],
    to: 'double',
    after: {
      strategy: 'double',
      slots: table({ 0: K(0), 2: K(21), 3: K(11), 6: K(22), 10: K(10) }),
    },
    why: '0 → 0; 11 (h₂ 3): 0 full → 3; 22 (h₂ 6): 0 full → 6; 10 → 10; 21 (h₂ 7): 10 full, 6 full, 2',
  },
  {
    from: 'quadratic',
    link: 'q0011--03xx--------33--',
    start: QUADRATIC,
    keys: [0, 11, 3, 33],
    to: 'linear',
    after: table({ 0: K(0), 1: K(11), 2: K(33), 3: K(3) }),
    why: '0 → 0; 11: 0 full → 1; 3 → 3; 33: 0, 1 full → 2; the DEL in 4 is gone',
  },
];

export interface Refusal {
  from: Strategy;
  link: string;
  start: unknown;
  to: Strategy;
  key: number;
  why: string;
}

export const REFUSALS: Refusal[] = [
  {
    from: 'linear',
    link: 's00112233445566--------',
    start: PACKED,
    to: 'quadratic',
    key: 66,
    why: 'quadratic probing from bucket 0 reaches only 0, 1, 4, 9, 5, 3, so 66, the 7th key with home 0, has nowhere to go',
  },
  {
    from: 'chaining',
    link: 'c00112233-0112----051627-----985410',
    start: TWELVE,
    to: 'linear',
    key: 10,
    why: '11 buckets hold the first 11 keys in bucket order; the 12th, 10 (bucket 10’s last), does not fit',
  },
  {
    from: 'chaining',
    link: 'c00112233-0112----051627-----985410',
    start: TWELVE,
    to: 'double',
    key: 10,
    why: 'every h₂ reaches all 11 buckets, so the first 11 keys fit and the 12th, 10 (bucket 10’s last), does not',
  },
];

/** The message of a refused switch, word for word. */
export const refusalMessage = (key: number, to: Strategy, from: Strategy) =>
  `${key} doesn't fit under ${NAME[to]}, so the table stays on ${NAME[from]}.`;

// ---------------------------------------------------------------------------------------------
// Reading what the canvas shows.

const shownSlotsAt = (index: number) =>
  Array.from(canvasElement().querySelectorAll(`[data-hash-slot="${index}"]`)).filter((slot) =>
    isShown(slot.querySelector('[data-hash-box]'))
  );

/** Bucket `index`'s one shown `[data-hash-slot]`, or a note saying why there isn't exactly one. */
const shownSlot = (index: number): Element | string => {
  const shown = shownSlotsAt(index);
  if (shown.length === 1) return shown[0];
  return `<${shown.length} shown [data-hash-slot="${index}"] buckets>`;
};

const roleOf = (box: Element | null): string => {
  if (!box) return '<no [data-hash-box]>';
  const fill = paintOf(box, 'fill');
  const stroke = paintOf(box, 'stroke');
  if (fill === normaliseColour(canvasTheme.nodeFill) && stroke === normaliseColour(canvasTheme.ink))
    return 'idle';
  const role = ROLES.find(
    (name) =>
      fill === normaliseColour(canvasTheme[name]) && stroke === normaliseColour(canvasTheme[name])
  );
  return role ?? `unknown paint (fill ${fill}, stroke ${stroke})`;
};

/** Each shown bucket's shown key text (a key, DEL, or nothing), bucket 0 to 10. */
export const shownBucketValues = (): (string[] | string)[] =>
  Array.from({ length: CAPACITY }, (_, i) => {
    const slot = shownSlot(i);
    if (typeof slot === 'string') return slot;
    return Array.from(slot.querySelectorAll('[data-hash-value]'))
      .filter(isShown)
      .map((el) => (el.textContent ?? '').trim())
      .filter((text) => text !== '');
  });

/** The shown buckets not painted idle, as { index: role } (a role is a canvasTheme token: compare, accent, …). */
export const shownLitRoles = (): Record<number, string> =>
  Object.fromEntries(
    Array.from({ length: CAPACITY }, (_, i) => {
      const slot = shownSlot(i);
      return [i, typeof slot === 'string' ? slot : roleOf(slot.querySelector('[data-hash-box]'))];
    }).filter(([, role]) => role !== 'idle')
  );

/** Each shown bucket's box position, rounded, as `i@(x,y)`: whether the buckets are a row or a column. */
export const shownLayout = (): string[] =>
  Array.from({ length: CAPACITY }, (_, i) => {
    const slot = shownSlot(i);
    if (typeof slot === 'string') return `${i}@${slot}`;
    const box = slot.querySelector('[data-hash-box]');
    if (!box) return `${i}@<no box>`;
    const { x, y } = positionOf(box);
    return `${i}@(${Math.round(x)},${Math.round(y)})`;
  });

/** Where the shown probe pointer (`[data-hash-pointer]`) points: `under i`, `hidden`, or where it is when under no bucket. */
export const shownPointer = (): string => {
  const shown = Array.from(canvasElement().querySelectorAll('[data-hash-pointer]')).filter(isShown);
  if (shown.length === 0) return 'hidden';
  if (shown.length > 1) return `<${shown.length} shown [data-hash-pointer] pointers>`;
  const [el] = shown;
  const numbers = (el.getAttribute('points') ?? '')
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
  const shift = shiftOf(el);
  const points = Array.from({ length: Math.floor(numbers.length / 2) }, (_, i) => ({
    x: numbers[2 * i] + shift.x,
    y: numbers[2 * i + 1] + shift.y,
  }));
  if (points.length === 0) return 'shown with no points';
  const tip = points.reduce((best, p) => (p.y < best.y ? p : best));
  const under = Array.from({ length: CAPACITY }, (_, i) => i).find((i) => {
    const slot = shownSlot(i);
    const box = typeof slot === 'string' ? null : slot.querySelector('[data-hash-box]');
    if (!box) return false;
    const { x } = positionOf(box);
    const width = Number(box.getAttribute('width'));
    return tip.x >= x - 0.5 && tip.x <= x + width + 0.5;
  });
  return under === undefined ? `under no bucket (tip x ${Math.round(tip.x)})` : `under ${under}`;
};

const pointerElements = () => Array.from(canvasElement().querySelectorAll('[data-hash-pointer]'));

/**
 * The tip x of each probe pointer (`[data-hash-pointer]`), rounded, whether or not it is shown: to read where it is
 * while it fades in.
 */
export const pointerTipXs = (): number[] =>
  pointerElements().map((el) => {
    const numbers = (el.getAttribute('points') ?? '')
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    const shift = shiftOf(el);
    const points = Array.from({ length: Math.floor(numbers.length / 2) }, (_, i) => ({
      x: numbers[2 * i] + shift.x,
      y: numbers[2 * i + 1] + shift.y,
    }));
    if (points.length === 0) return NaN;
    return Math.round(points.reduce((best, p) => (p.y < best.y ? p : best)).x * 100) / 100;
  });

const THEME_NAMES = ['compare', 'accent', 'danger', 'pointer', 'ink', 'nodeFill'] as const;

/** Each probe pointer's fill as a canvasTheme name (compare, accent, …), or the colour itself, shown or not. */
export const pointerFills = (): string[] =>
  pointerElements().map((el) => {
    const fill = paintOf(el, 'fill');
    return THEME_NAMES.find((name) => normaliseColour(canvasTheme[name]) === fill) ?? fill;
  });

/** The x of the centre of bucket `index`'s shown box, rounded, or NaN when there isn't exactly one shown. */
export const bucketCentreX = (index: number): number => {
  const slot = shownSlot(index);
  const box = typeof slot === 'string' ? null : slot.querySelector('[data-hash-box]');
  if (!box) return NaN;
  return Math.round((positionOf(box).x + Number(box.getAttribute('width')) / 2) * 100) / 100;
};

/** Seeks the session's paused run to `fraction` of the way through stop `stop` (0-based) and reads `read` there. */
export const readPartWay = <T>(
  session: VisualiserSession,
  stop: number,
  fraction: number,
  read: () => T
): T => {
  const { stepTimes } = session.getSnapshot();
  const start = stop === 0 ? 0 : stepTimes[stop - 1];
  session.seekToTime(start + fraction * (stepTimes[stop] - start));
  return read();
};

const wrapShownAnywhere = () =>
  Array.from(canvasElement().querySelectorAll('[data-hash-wrap]')).some(isShown);

/** What a user sees on the canvas now: bucket keys, chains, lit buckets, the probe pointer, curr, prev and the wrap arc. */
export const canvasView = () => ({
  buckets: shownBucketValues(),
  chains: drawnChains(),
  lit: shownLitRoles(),
  pointer: shownPointer(),
  curr: markerAt(CURRENT),
  prev: markerAt(PREV),
  wrap: wrapShownAnywhere(),
});

export type CanvasView = ReturnType<typeof canvasView>;

/** A canvas view at rest showing `state`: its keys, no lit bucket, no pointer, no markers, no wrap arc. */
export const restingViewOf = (state: unknown): CanvasView => {
  const isChained =
    typeof state === 'object' && state !== null && 'chains' in state && !Array.isArray(state);
  const slots: HashSlot[] = isChained
    ? table()
    : Array.isArray(state)
      ? (state as HashSlot[])
      : (state as { slots: HashSlot[] }).slots;
  const c: Chains = isChained ? (state as { chains: Chains }).chains : chains();
  return {
    buckets: slots.map((slot) =>
      slot.kind === 'empty' ? [] : slot.kind === 'tombstone' ? ['DEL'] : [String(slot.key)]
    ),
    chains: describeChains(c),
    lit: {},
    pointer: 'hidden',
    curr: 'hidden',
    prev: 'hidden',
    wrap: false,
  };
};

/** One stop of a run: the C line the code panel lights (the snapshot's `line`) and the canvas there. */
export interface Stop {
  line: number | null;
  view: CanvasView;
}

/** Seeks to each stop of the session's run in turn, from the first to the last, and reads it. */
export const readStops = (session: VisualiserSession): Stop[] => {
  const { stepCount } = session.getSnapshot();
  return Array.from({ length: stepCount }, (_, i) => {
    session.seekToStep(i + 1);
    return { line: session.getSnapshot().line, view: canvasView() };
  });
};

/** A short description of a stop, for failure messages. */
export const describeStop = (stop: Stop, i: number) =>
  `stop ${i + 1}: line ${stop.line}, buckets ${show(stop.view.buckets)}, lit ${show(stop.view.lit)}, pointer ${stop.view.pointer}, curr ${stop.view.curr}, prev ${stop.view.prev}, chains [${stop.view.chains.filter((c) => !c.endsWith('(empty)')).join('; ')}]`;

/** The oracle: what an Insert of each key plays on the table built so far under `to`, from an empty `to` table. */
export interface Oracle {
  /** Each key's insert run: its stops, from a fresh session on the table built so far. */
  inserts: { key: number; stops: Stop[] }[];
  /** The code panel's lines for an Insert under `to`. */
  code: string[];
  /** The bucket layout of a fresh empty `to` table. */
  layout: string[];
}

export const oracleFor = (to: Strategy, keys: number[]): Oracle => {
  const inserts = keys.map((key, i) => {
    resetCanvases();
    const before = builtOf(to, keys.slice(0, i));
    const what = `oracle: an empty ${to} table with ${show(keys.slice(0, i))} inserted, then insert(${key})`;
    const session = attach(before, `${what}, before the insert`);
    expect(session.run('insert', [String(key)], false), `${what}: run()`).toBe('');
    const stops = readStops(session);
    const { code } = session.getSnapshot();
    session.dispose();
    return { key, stops, code };
  });
  const code = inserts[0]?.code ?? [];
  const layout = freshEmptyLayout(to);
  resetCanvases();
  return { inserts: inserts.map(({ key, stops }) => ({ key, stops })), code, layout };
};
