import { readFileSync } from 'node:fs';
import { DataStructureType, type UserAnnotation } from '@/visualiser-debugger/Types/annotationType';
import type { Addr, HeapStruct, ProgramState } from '@/visualiser-debugger/Types/programState';
import { drawLists, type DrawnLists } from '../drawLists';
import type { Recorded } from '../../Trees/__tests__/treesTestKit';

// Helpers for drawLists' tests (docs/structs-compiler.md, section 17). Real C is
// recorded with the tree tests' kit (treesTestKit.ts): each step is the
// ProgramState the page gets, and the annotation is each recorded struct's
// defaultAnnotation, as the store has it.

export {
  defaultAnnotations,
  describeState,
  e2eProgram,
  recorded,
  type Recorded,
} from '../../Trees/__tests__/treesTestKit';

/** The steps on the line whose comment ends with `@marker`, in the order run. */
export const stepsAtMarker = ({ name, states }: Recorded, source: string, marker: string) => {
  const line = source.split('\n').findIndex((text) => text.trimEnd().endsWith(`@${marker}`)) + 1;
  const found = states.filter((each) => each.location.lineNumber === line);
  if (line === 0 || found.length === 0) {
    throw new Error(
      `${name} has no step on line ${line} (@${marker}); steps: ${states.map((s) => s.location.lineNumber).join(' ')}`
    );
  }
  return found;
};

/** The `nth` step (from 1) on the line marked `@marker`. */
export const stepAt = (program: Recorded, source: string, marker: string, nth = 1) => {
  const state = stepsAtMarker(program, source, marker)[nth - 1];
  if (!state) throw new Error(`${program.name} has no visit ${nth} to @${marker}`);
  return state;
};

const drawings = new WeakMap<Recorded, (DrawnLists | undefined)[]>();

/**
 * Every step of `program` drawn in order, each from the drawing of the step
 * before, as the page does (`previous`, section 17). The first has none.
 */
export const drawSteps = (program: Recorded) => {
  const known = drawings.get(program);
  if (known) return known;
  const drawn: (DrawnLists | undefined)[] = [];
  program.states.forEach((state, i) => {
    drawn.push(drawLists(state, program.annotation, i === 0 ? undefined : drawn[i - 1]));
  });
  drawings.set(program, drawn);
  return drawn;
};

/** The drawing of the `nth` step on the line marked `@marker`, drawn from every step before it. */
export const drawnAt = (program: Recorded, source: string, marker: string, nth = 1) => {
  const state = stepAt(program, source, marker, nth);
  return { state, lists: drawSteps(program)[program.states.indexOf(state)] };
};

/** A C file next to this one. */
export const listsProgram = (name: string) =>
  readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');

export type Spot = { x: number; y: number };
export type Curve = [Spot, Spot, Spot, Spot];
export type Lists = DrawnLists | undefined;

/** The node with `key`'s label, or `(undrawn key)`. */
export const labelOf = (lists: Lists, key: string) =>
  lists?.nodes.find((node) => node.key === key)?.label ?? `(undrawn ${key})`;

const round = (n: number) => Math.round(n * 100) / 100;

/** Each node as `label@x,y`, top row first and left to right in a row. */
export const showNodes = (lists: Lists) =>
  lists === undefined
    ? 'undefined'
    : [...lists.nodes]
        .sort((a, b) => a.y - b.y || a.x - b.x)
        .map(({ label, x, y }) => `${label}@${round(x)},${round(y)}`)
        .join(' ') || '(none)';

/** Each arrow as `from->to` by label, sorted. */
export const showArrows = (lists: Lists) =>
  lists === undefined
    ? 'undefined'
    : lists.arrows
        .map(({ from, to }) => `${labelOf(lists, from)}->${labelOf(lists, to)}`)
        .sort()
        .join(' ') || '(none)';

/** Each entry of `names` as `label: name name`, sorted. */
export const showNames = (lists: Lists) =>
  lists === undefined
    ? ['undefined']
    : lists.names.map(({ key, names }) => `${labelOf(lists, key)}: ${names.join(' ')}`).sort();

/** The arrow from the node labelled `from` to the one labelled `to`. */
export const arrowBetween = (lists: Lists, from: string, to: string) =>
  lists?.arrows.find((a) => labelOf(lists, a.from) === from && labelOf(lists, a.to) === to);

export const showCurve = (curve: Curve | undefined) =>
  curve === undefined
    ? 'no such arrow'
    : curve.map(({ x, y }) => `(${x.toFixed(3)}, ${y.toFixed(3)})`).join(' ');

/** The largest distance between matching points of two curves. */
export const curveDistance = (a: Curve, b: Curve) =>
  Math.max(...a.map((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y)));

// ---- The spec's arithmetic, done separately here (section 17, "Arrows") ----

const RAD = Math.PI / 180;
export const RADIUS = 26;
export const ARROW_END = 33.5;
const lerp = (a: Spot, b: Spot, t: number): Spot => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

/** Along a row: from 26 right of `from`'s centre to 33.5 left of `to`'s, controls at a third and two thirds. */
export const straightCurve = (from: Spot, to: Spot): Curve => {
  const start = { x: from.x + RADIUS, y: from.y };
  const end = { x: to.x - ARROW_END, y: to.y };
  return [start, lerp(start, end, 1 / 3), lerp(start, end, 2 / 3), end];
};

/** The `i`th of `k` arrows from below, from the node at `from` to the one at `to`. */
export const belowCurve = (from: Spot, to: Spot, i: number, k: number): Curve => {
  const lane = 40 + (34 * i) / (k + 1);
  const a = (180 - i * Math.min(45, 65 / k)) * RAD;
  const r = (102 - lane) / -Math.cos(a);
  return [
    { x: from.x + RADIUS, y: from.y },
    { x: from.x + lane + 14, y: from.y },
    { x: to.x + r * Math.cos(a), y: to.y + r * Math.sin(a) },
    { x: to.x + ARROW_END * Math.cos(a), y: to.y + ARROW_END * Math.sin(a) },
  ];
};

/** How high the back arrow's control point is over a circle `n` columns across. */
export const backControlHeight = (n: number) => Math.max(105, 22 + 10 * n);

/** Back to the start of a circle (or a node to itself): up-left of `from` at 45°, to up-right of `to`. */
export const backCurve = (from: Spot, to: Spot): Curve => {
  const c = Math.cos(45 * RAD);
  const n = Math.round((from.x - to.x) / 102);
  const start = { x: from.x - RADIUS * c, y: from.y - RADIUS * c };
  const control = { x: (from.x + to.x) / 2, y: from.y - backControlHeight(n) };
  const end = { x: to.x + ARROW_END * c, y: to.y - ARROW_END * c };
  return [start, lerp(start, control, 2 / 3), lerp(end, control, 2 / 3), end];
};

/** The room above a straight row whose arrow back is `n` columns across: 63 + (H - 105) / 2, for its control point H above. */
export const backArrowRoom = (n: number) => 63 + (backControlHeight(n) - 105) / 2;

/** Arrival angle in degrees from the target's centre, 0 to 360, with 90 straight down. */
export const arrivalAngle = (curve: Curve, to: Spot) => {
  const end = curve[3];
  const degrees = Math.atan2(end.y - to.y, end.x - to.x) / RAD;
  return (degrees + 360) % 360;
};

// ---- Sampling curves ----

const pointAt = ([p0, p1, p2, p3]: Curve, t: number): Spot => {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
};

/** The curve as a polyline of pieces no longer than about 2 units. */
export const sample = (curve: Curve): Spot[] => {
  const hull = curve
    .slice(1)
    .reduce((sum, p, i) => sum + Math.hypot(p.x - curve[i].x, p.y - curve[i].y), 0);
  const pieces = Math.max(16, Math.ceil(hull / 2));
  return Array.from({ length: pieces + 1 }, (_, i) => pointAt(curve, i / pieces));
};

const cross = (o: Spot, a: Spot, b: Spot) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

/** Whether two pieces cross, not counting ones that only touch. */
const piecesCross = (a: Spot, b: Spot, c: Spot, d: Spot) => {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return d1 * d2 < 0 && d3 * d4 < 0;
};

type Box = { left: number; right: number; top: number; bottom: number };
const boxOf = (points: Spot[]): Box => ({
  left: Math.min(...points.map((p) => p.x)),
  right: Math.max(...points.map((p) => p.x)),
  top: Math.min(...points.map((p) => p.y)),
  bottom: Math.max(...points.map((p) => p.y)),
});
const boxesMeet = (a: Box, b: Box) =>
  a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;

/** A point where two sampled curves cross, or null. */
export const crossing = (a: Spot[], b: Spot[]): Spot | null => {
  if (!boxesMeet(boxOf(a), boxOf(b))) return null;
  for (let i = 1; i < a.length; i += 1) {
    const pieceBox = boxOf([a[i - 1], a[i]]);
    for (let j = 1; j < b.length; j += 1) {
      const meet = boxesMeet(pieceBox, boxOf([b[j - 1], b[j]]));
      if (meet && piecesCross(a[i - 1], a[i], b[j - 1], b[j])) return a[i];
    }
  }
  return null;
};

/** The least distance from `point` to the polyline. */
export const distanceTo = (points: Spot[], point: Spot) => {
  let least = Infinity;
  for (let i = 1; i < points.length; i += 1) {
    const [a, b] = [points[i - 1], points[i]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const t = Math.max(
      0,
      Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1))
    );
    least = Math.min(least, Math.hypot(a.x + t * dx - point.x, a.y + t * dy - point.y));
  }
  return least;
};

// ---- Hand-made states ----

/** A list node made by hand: its address, its value (null: never set), and what its next holds. */
export type MadeNode = { at: string; value: number | null; next: string };

export const NODE_ANNOTATION: UserAnnotation = {
  typeAnnotation: {
    'struct node': {
      typeName: 'struct node',
      type: DataStructureType.LinkedList,
      value: { name: 'value', typeName: 'int' },
      next: { name: 'next', typeName: 'struct node *' },
    },
  },
  stackAnnotation: {},
};

/**
 * A step of `main` with `struct node { int value; struct node *next; }` nodes on
 * the heap in the order given, and pointer variables in the order given.
 */
export const madeState = (
  nodes: MadeNode[],
  variables: [string, string][] = [],
  others: HeapStruct[] = []
): ProgramState => ({
  location: { fileName: 'made.c', lineText: '', lineNumber: 1, function: 'main' },
  variables: Object.fromEntries(
    variables.map(([name, at]) => [name, { addr: '0x7f00', typeName: 'struct node *', value: at }])
  ),
  heap: Object.fromEntries([
    ...nodes.map(({ at, value, next }): [Addr, HeapStruct] => [
      at as Addr,
      {
        addr: at,
        typeName: 'struct node',
        value: {
          value:
            value === null
              ? { typeName: 'int', value: 0, unset: true }
              : { typeName: 'int', value },
          next: { typeName: 'struct node *', value: next },
        },
      },
    ]),
    ...others.map((entry): [Addr, HeapStruct] => [entry.addr as Addr, entry]),
  ]),
});

/** A made state in words: `1@0x10->2@0x20 2@0x20->NULL`. */
export const describeMade = (nodes: MadeNode[], variables: [string, string][] = []) => {
  const name = (at: string) => {
    const node = nodes.find((n) => n.at === at);
    return node ? `${node.value ?? '??'}@${at}` : at === '0x0' ? 'NULL' : `${at} (not on the heap)`;
  };
  const vars = variables.map(([v, at]) => `${v}=${name(at)}`).join(' ');
  return `heap [${nodes.map((n) => `${name(n.at)}->${name(n.next)}`).join(' ')}]${vars ? `, variables ${vars}` : ''}`;
};

/** Seeded random numbers from 0 to 1 (Park and Miller's minimal standard generator). */
export const seeded = (seed: number) => {
  let state = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  const next = () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
  // A small seed's first numbers are tiny (1000 gives 0.008 first), so throw a few away.
  Array.from({ length: 8 }).forEach(next);
  return next;
};

/** `items` shuffled by `random`. */
export const shuffled = <T>(items: T[], random: () => number) => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};
