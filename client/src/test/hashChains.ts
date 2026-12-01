import {
  runHashChainingStepLog,
  type ChainRunResult,
  HashOp,
} from '@/Services/challenges/challenges';
import { actualNodeDiameter } from '@/visualiser-src/common/constants';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import type { ChainedTableState } from '@/visualiser-src/hash-table-visualiser/util/chainedState';
import {
  CURRENT,
  PREV,
  nodePathWidth,
} from '@/visualiser-src/linked-list-visualiser/util/constants';
import { boxOf, numbersIn, stubListLayout } from './listRow';
import {
  CAPACITY,
  boxGeometry,
  canvasElement,
  indexElement,
  normaliseColour,
  paintOf,
  setUpHashTableEnvironment,
  shiftOf,
  show,
  styleValue,
} from './hashTableVisualiser';

/**
 * Helpers for the separate chaining tests (docs/hash-table-v2.md, step 1c, "The plan"). They read
 * the drawing only through the markup the plan promises: per bucket v1's `[data-hash-slot="b"]`
 * group with its `[data-hash-box]` rect and `[data-hash-index]` number; per chain node a circle
 * `[data-hash-chain-node="b"]` and key text `[data-hash-chain-key="b"]`; node arrows
 * `[data-hash-chain-arrow="b"]`; the arrow from bucket b to its first node
 * `[data-hash-bucket-arrow="b"]`; and the linked list's `#current` and `#prev` markers. Anything
 * drawn counts as shown when its opacity (times its ancestors') is above 0.
 */

/** The hash table environment (real challenges.wasm), plus path and group boxes for the markers. */
export const setUpChainingEnvironment = () => {
  setUpHashTableEnvironment();
  stubListLayout();
};

export type Chains = number[][];

/** 11 chains, empty except for `filled` (bucket → keys from first node to last). */
export const chains = (filled: Record<number, number[]> = {}): Chains =>
  Array.from({ length: CAPACITY }, (_, b) => [...(filled[b] ?? [])]);

export const chained = (c: Chains): ChainedTableState => ({ strategy: 'chaining', chains: c });

/** Each bucket as a line: `1: 12 → 23`, or `0: (empty)`. */
export const describeChains = (c: Chains): string[] =>
  c.map((keys, b) => `${b}: ${keys.length === 0 ? '(empty)' : keys.join(' → ')}`);

/** Only the non-empty buckets, for short labels: `{1: [12, 23]}`. */
export const pictureOfChains = (c: Chains) =>
  `{${c.flatMap((keys, b) => (keys.length ? [`${b}: [${keys.join(', ')}]`] : [])).join(', ')}}`;

export const wasmChainRun = (c: Chains, op: HashOp): ChainRunResult =>
  runHashChainingStepLog({ capacity: CAPACITY, chains: c.map((keys) => [...keys]), op });

// ---------------------------------------------------------------------------------------------
// Reading the drawing

const ownOpacity = (el: Element) => {
  const style = el.getAttribute('style') ?? '';
  if (/display\s*:\s*none/.test(style) || el.getAttribute('display') === 'none') return 0;
  if (/visibility\s*:\s*hidden/.test(style) || el.getAttribute('visibility') === 'hidden') return 0;
  const attr = el.getAttribute('opacity');
  const fromStyle = styleValue(el, 'opacity');
  let opacity = 1;
  if (attr !== null && attr.trim() !== '') opacity *= Number(attr);
  if (fromStyle !== undefined && fromStyle.trim() !== '') opacity *= Number(fromStyle);
  return opacity;
};

/** `el`'s opacity times its ancestors' up to the canvas (0 when hidden), or null when it is not on the canvas. */
export const drawnOpacity = (el: Element | null | undefined): number | null => {
  const canvas = canvasElement();
  if (!el || !canvas.contains(el)) return null;
  let total = 1;
  for (let node: Element | null = el; node && node !== canvas; node = node.parentElement) {
    total *= ownOpacity(node);
  }
  return total;
};

/** Whether `el` is on the canvas with an opacity above 0, its ancestors' included. */
export const isDrawn = (el: Element | null | undefined): el is Element =>
  (drawnOpacity(el) ?? 0) > 0;

const drawnIn = (attribute: string, bucket: number) =>
  Array.from(canvasElement().querySelectorAll(`[${attribute}="${bucket}"]`)).filter(isDrawn);

const round = (n: number) => Math.round(n * 100) / 100;

export type Point = { x: number; y: number };

/** Bucket b's `[data-hash-box]` centre on the canvas, or null when it has none. */
export const drawnBucketCentre = (bucket: number): Point | null => {
  const box = boxGeometry(bucket);
  return box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : null;
};

/** Where node `position` of bucket b's chain should be centred: (p + 1) · nodePathWidth right of the bucket's centre, level with it. */
export const expectedNodeCentre = (bucket: number, position: number): Point | null => {
  const centre = drawnBucketCentre(bucket);
  return centre ? { x: centre.x + (position + 1) * nodePathWidth, y: centre.y } : null;
};

export type DrawnNode = { key: string; cx: number; cy: number; stroke: string; textFill: string };

/** Bucket b's shown node circles, left to right, each with the shown key text nearest it and that text's fill. */
export const drawnNodes = (bucket: number): DrawnNode[] => {
  const keys = drawnIn('data-hash-chain-key', bucket).map((el) => {
    const shift = shiftOf(el);
    return {
      text: (el.textContent ?? '').trim(),
      x: Number(el.getAttribute('x')) + shift.x,
      y: Number(el.getAttribute('y')) + shift.y,
      fill: paintOf(el, 'fill'),
    };
  });
  return drawnIn('data-hash-chain-node', bucket)
    .map((el) => {
      const shift = shiftOf(el);
      const cx = Number(el.getAttribute('cx')) + shift.x;
      const cy = Number(el.getAttribute('cy')) + shift.y;
      const nearest = keys
        .filter((k) => Math.hypot(k.x - cx, k.y - cy) <= actualNodeDiameter / 2)
        .sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))[0];
      return {
        key: nearest?.text ?? '<no key text on it>',
        cx,
        cy,
        stroke: paintOf(el, 'stroke'),
        textFill: nearest?.fill ?? '<no key text on it>',
      };
    })
    .sort((a, b) => a.cx - b.cx);
};

/** Bucket b's shown key texts, left to right. */
const drawnKeyTexts = (bucket: number) =>
  drawnIn('data-hash-chain-key', bucket)
    .map((el) => ({
      text: (el.textContent ?? '').trim(),
      x: Number(el.getAttribute('x')) + shiftOf(el).x,
    }))
    .sort((a, b) => a.x - b.x)
    .map((k) => k.text);

/** What the canvas shows, as describeChains writes it: each bucket's shown keys in order by x. */
export const drawnChains = (): string[] =>
  Array.from({ length: CAPACITY }, (_, b) => {
    const keys = drawnKeyTexts(b);
    return `${b}: ${keys.length === 0 ? '(empty)' : keys.join(' → ')}`;
  });

/** The numbers of a shown path's `d`, as [x, y] pairs. */
const pathPoints = (el: Element): Point[] => {
  const n = numbersIn(el.getAttribute('d') ?? '');
  const shift = shiftOf(el);
  return Array.from({ length: Math.floor(n.length / 2) }, (_, i) => ({
    x: n[2 * i] + shift.x,
    y: n[2 * i + 1] + shift.y,
  }));
};

export const drawnChainArrows = (bucket: number) =>
  drawnIn('data-hash-chain-arrow', bucket).map(pathPoints);

export const bucketArrowShown = (bucket: number) =>
  drawnIn('data-hash-bucket-arrow', bucket).length > 0;

/** The first point (the `M x,y`) of bucket b's shown bucket arrow, transforms included, or null when none is shown. */
export const drawnBucketArrowStart = (bucket: number): Point | null => {
  const [arrow] = drawnIn('data-hash-bucket-arrow', bucket).map(pathPoints);
  return arrow?.[0] ?? null;
};

const fmt = (p: Point | null | undefined) => (p ? `(${round(p.x)}, ${round(p.y)})` : 'none');

/**
 * Where bucket b's drawn chain disagrees with the plan's layout, or [] when it agrees: as many
 * shown circles as key texts, node p centred (p + 1) · nodePathWidth right of the bucket's centre
 * and level with it, each key text centred on its circle, one shown arrow between each pair of
 * nodes (start and end between them, level with the row), and the bucket arrow shown exactly when
 * the chain has nodes, leaving the bucket's right edge and ending before node 0.
 */
export const chainLayoutProblems = (bucket: number): string[] => {
  const box = boxGeometry(bucket);
  const centre = drawnBucketCentre(bucket);
  if (!box || !centre)
    return [`bucket ${bucket}: no [data-hash-box] in [data-hash-slot="${bucket}"]`];
  const issues: string[] = [];
  const nodes = drawnNodes(bucket);
  const keyCount = drawnKeyTexts(bucket).length;
  if (keyCount !== nodes.length)
    issues.push(
      `bucket ${bucket}: ${nodes.length} shown [data-hash-chain-node] circles but ${keyCount} shown [data-hash-chain-key] texts`
    );
  nodes.forEach((node, p) => {
    const want = { x: centre.x + (p + 1) * nodePathWidth, y: centre.y };
    if (Math.abs(node.cx - want.x) > 1 || Math.abs(node.cy - want.y) > 1)
      issues.push(
        `bucket ${bucket} node ${p} (key ${node.key}): centre ${fmt({ x: node.cx, y: node.cy })}, want ${fmt(want)} = bucket centre ${fmt(centre)} + (${p} + 1) · nodePathWidth ${nodePathWidth} right, level with the bucket`
      );
  });
  const arrows = drawnChainArrows(bucket);
  const wantArrows = Math.max(0, nodes.length - 1);
  if (arrows.length !== wantArrows)
    issues.push(
      `bucket ${bucket}: ${arrows.length} shown [data-hash-chain-arrow] paths, want ${wantArrows} (one between each pair of its ${nodes.length} nodes; the last node's arrow hidden)`
    );
  arrows
    .map((points) => ({ start: points[0], end: points[points.length - 1], points }))
    .sort((a, b) => (a.start?.x ?? 0) - (b.start?.x ?? 0))
    .forEach(({ start, end, points }, p) => {
      const from = nodes[p];
      const to = nodes[p + 1];
      if (!from || !to || !start || !end) return;
      const between = (x: number) => x > from.cx && x < to.cx;
      const level = points.every((pt) => Math.abs(pt.y - centre.y) <= 2);
      if (!between(start.x) || !between(end.x) || !(start.x < end.x) || !level)
        issues.push(
          `bucket ${bucket} arrow ${p}: from ${fmt(start)} to ${fmt(end)} (points ${show(points.map((pt) => [round(pt.x), round(pt.y)]))}), want a straight arrow level with the row (y ${round(centre.y)}) from node ${p} (x ${round(from.cx)}) to node ${p + 1} (x ${round(to.cx)})`
        );
    });
  const bucketArrows = drawnIn('data-hash-bucket-arrow', bucket).map(pathPoints);
  if (bucketArrows.length !== (nodes.length > 0 ? 1 : 0))
    issues.push(
      `bucket ${bucket}: ${bucketArrows.length} shown [data-hash-bucket-arrow], want ${nodes.length > 0 ? '1 (the chain has nodes)' : '0 (the chain is empty)'}`
    );
  const [arrow] = bucketArrows;
  if (arrow && nodes[0]) {
    const start = arrow[0];
    const end = arrow[arrow.length - 1];
    const right = box.x + box.width;
    const level = arrow.every((pt) => Math.abs(pt.y - centre.y) <= 2);
    if (
      !start ||
      !end ||
      Math.abs(start.x - right) > 3 ||
      !(end.x > right && end.x < nodes[0].cx) ||
      !level
    )
      issues.push(
        `bucket ${bucket} bucket arrow: from ${fmt(start)} to ${fmt(end)}, want it to leave the bucket's right edge (x ${round(right)}), level with its centre (y ${round(centre.y)}), and end before node 0 (x ${round(nodes[0].cx)})`
      );
  }
  return issues;
};

/** chainLayoutProblems for every bucket. */
export const allChainLayoutProblems = () =>
  Array.from({ length: CAPACITY }, (_, b) => chainLayoutProblems(b)).flat();

// ---------------------------------------------------------------------------------------------
// The curr and prev markers

export type Box = { x: number; y: number; width: number; height: number };

/** A marker's box on the canvas (its arrow and label), or null when it is missing or hidden. */
export const markerBox = (id: typeof CURRENT | typeof PREV): Box | null => {
  const marker = canvasElement().querySelector(id);
  if (!isDrawn(marker)) return null;
  const box = boxOf(marker);
  const shift = shiftOf(marker);
  return { ...box, x: box.x + shift.x, y: box.y + shift.y };
};

/**
 * Where a marker is: 'hidden', `b#p` when it sits under node p of bucket b's chain (its centre
 * within a node radius of the node's centre, its top below the node's centre and less than a node
 * diameter below it), or where it is when it is under no node.
 */
export const markerAt = (id: typeof CURRENT | typeof PREV): string => {
  const box = markerBox(id);
  if (!box) return 'hidden';
  const midX = box.x + box.width / 2;
  for (let b = 0; b < CAPACITY; b += 1) {
    const p = drawnNodes(b).findIndex(
      (node) =>
        Math.abs(node.cx - midX) <= actualNodeDiameter / 2 &&
        box.y >= node.cy &&
        box.y <= node.cy + actualNodeDiameter
    );
    if (p >= 0) return `${b}#${p}`;
  }
  return `shown under no node: box ${show({ x: round(box.x), y: round(box.y), width: round(box.width), height: round(box.height) })}`;
};

/** A marker's opacity on the canvas, its ancestors' included (0 when hidden), or a note when it is missing. */
export const markerOpacity = (id: typeof CURRENT | typeof PREV): number | string =>
  drawnOpacity(canvasElement().querySelector(id)) ?? `<no ${id} on the canvas>`;

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** The bucket boxes and node circles' boxes of every bucket but `bucket`, labelled. */
export const otherRowParts = (bucket: number) =>
  Array.from({ length: CAPACITY }, (_, b) => b)
    .filter((b) => b !== bucket)
    .flatMap((b) => {
      const box = boxGeometry(b);
      const parts: { label: string; box: Box }[] = box
        ? [
            {
              label: `bucket ${b}'s box`,
              box: { x: box.x, y: box.y, width: box.width, height: box.height },
            },
          ]
        : [];
      drawnNodes(b).forEach((node, p) =>
        parts.push({
          label: `bucket ${b} node ${p} (key ${node.key})`,
          box: {
            x: node.cx - actualNodeDiameter / 2,
            y: node.cy - actualNodeDiameter / 2,
            width: actualNodeDiameter,
            height: actualNodeDiameter,
          },
        })
      );
      return parts;
    });

/** What the shown curr and prev markers overlap among other rows' buckets and nodes. */
export const markerOverlaps = (bucket: number): string[] =>
  (
    [
      ['curr', CURRENT],
      ['prev', PREV],
    ] as const
  ).flatMap(([name, id]) => {
    const box = markerBox(id);
    if (!box) return [];
    return otherRowParts(bucket)
      .filter((part) => overlaps(box, part.box))
      .map((part) => `${name} marker ${show(box)} overlaps ${part.label} ${show(part.box)}`);
  });

/** Points along a shown path `M x,y Q cx,cy x,y` (or a straight line), sampled 21 times. */
export const samplePath = (points: Point[]): Point[] => {
  if (points.length < 2) return points;
  const [p0] = points;
  const p2 = points[points.length - 1];
  const p1 = points.length >= 3 ? points[1] : { x: (p0.x + p2.x) / 2, y: (p0.y + p2.y) / 2 };
  return Array.from({ length: 21 }, (_, i) => {
    const t = i / 20;
    const u = 1 - t;
    return {
      x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
      y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
    };
  });
};

/** Which other rows' buckets and nodes the shown arrows of `bucket` (an arc included) pass through. */
export const arrowOverlaps = (bucket: number): string[] => {
  const parts = otherRowParts(bucket);
  return drawnChainArrows(bucket).flatMap((points, i) => {
    const curve = samplePath(points);
    return parts
      .filter((part) =>
        curve.some((pt) => overlaps({ ...pt, width: 0.01, height: 0.01 }, part.box))
      )
      .map(
        (part) =>
          `bucket ${bucket} arrow ${i} (points ${show(points.map((pt) => [round(pt.x), round(pt.y)]))}) passes through ${part.label} ${show(part.box)}`
      );
  });
};

// ---------------------------------------------------------------------------------------------
// Colours

/** A colour as a canvasTheme name: ink, accent or danger, or the colour itself. */
export const themeColourName = (colour: string): string => {
  const names = ['ink', 'accent', 'danger', 'compare'] as const;
  return names.find((name) => normaliseColour(canvasTheme[name]) === colour) ?? colour;
};

/** Bucket b's shown nodes, left to right, as `key: stroke <name>, text <name>` in canvasTheme names. */
export const chainColours = (bucket: number): string[] =>
  drawnNodes(bucket).map(
    (node) =>
      `${node.key}: stroke ${themeColourName(node.stroke)}, text ${themeColourName(node.textFill)}`
  );

/** What chainColours shows for `keys` when every node is back to ink. */
export const allInk = (keys: number[]): string[] =>
  keys.map((key) => `${key}: stroke ink, text ink`);

/** Where bucket b's number is: its text's x/y (centred text) plus transforms. */
export const indexCentre = (bucket: number): Point | null => {
  const el = indexElement(bucket);
  if (!el) return null;
  const shift = shiftOf(el);
  return { x: Number(el.getAttribute('x')) + shift.x, y: Number(el.getAttribute('y')) + shift.y };
};
