import { expect, type Page } from '@playwright/test';
import { HashTablePage, type Box, type Narration, type Point } from './hash-table-page';
import type { FilledChains } from './hash-table-chains';
import { TransportControls } from './transport-controls';

/**
 * Reads a hash table drawn with separate chaining (11b in section 28 of docs/structs-compiler.md):
 * buckets keep v1's `[data-hash-slot]` groups with their `[data-hash-box]` and `[data-hash-index]`;
 * each chain node is a circle `[data-hash-chain-node="b"]` with key text `[data-hash-chain-key="b"]`;
 * node arrows are `[data-hash-chain-arrow="b"]` and the arrow from bucket b to its first node is
 * `[data-hash-bucket-arrow="b"]`; `curr` and `prev` are the linked list's `#current` and `#prev`.
 * Something counts as shown when its opacity is above 0. Only this file knows that markup.
 */

/** One drawn bucket. */
export interface ChainBucket {
  index: number;
  /** The bucket number's text. */
  label: string;
  box: Box | null;
  labelCentre: Point | null;
  /** The bucket rect's fill, and whether it is lit (fill and border one colour). */
  fill: string;
  lit: boolean;
}

/** One shown chain node: its key text and circle, with the circle's stroke and the key text's fill. */
export interface ChainNode {
  key: string;
  centre: Point;
  box: Box;
  stroke: string;
  textFill: string;
}

/** What a chained table shows at one moment. */
export interface ChainedTableSnapshot {
  buckets: ChainBucket[];
  /** Each bucket's shown nodes, left to right. */
  chains: ChainNode[][];
  /** Each bucket's shown node arrows, as points sampled along each path. */
  chainArrows: Point[][][];
  /** Whether each bucket's arrow to its first node is shown. */
  bucketArrows: boolean[];
  /** The curr and prev markers' boxes, or null when hidden. */
  curr: Box | null;
  prev: Box | null;
  /** The theme's ink: the stroke of an unlit bucket's box, or '' when every bucket is lit. */
  ink: string;
  codeLine: string | null;
  narration: Narration;
}

type Drawing = Omit<ChainedTableSnapshot, 'codeLine' | 'narration'>;

export class HashTableChainingPage {
  readonly transport: TransportControls;

  private readonly hashTable: HashTablePage;

  constructor(readonly page: Page) {
    this.transport = new TransportControls(page);
    this.hashTable = new HashTablePage(page);
  }

  private async drawing(): Promise<Drawing> {
    const canvas = this.page.locator('#visualiser-canvas');
    if ((await canvas.count()) === 0)
      return { buckets: [], chains: [], chainArrows: [], bucketArrows: [], curr: null, prev: null, ink: '' };
    return canvas.evaluate((svg): Drawing => {
      const round = (n: number) => Math.round(n * 100) / 100;
      const shown = (el: Element | null) => {
        if (!el) return false;
        let total = 1;
        for (let node: Element | null = el; node; node = node.parentElement) {
          const style = getComputedStyle(node);
          if (style.display === 'none' || style.visibility === 'hidden') return false;
          total *= Number(style.opacity);
          if (node === svg) break;
        }
        return total > 0;
      };
      /** The matrix from the element's own coordinates to the canvas SVG's user space. */
      const matrixOf = (el: Element) => {
        let m = new DOMMatrix();
        for (let node: Element | null = el; node && node !== svg; node = node.parentElement) {
          const list = (node as SVGGraphicsElement).transform?.baseVal;
          if (!list) continue;
          let own = new DOMMatrix();
          for (let i = 0; i < list.numberOfItems; i += 1) {
            const t = list.getItem(i).matrix;
            own = own.multiply(new DOMMatrix([t.a, t.b, t.c, t.d, t.e, t.f]));
          }
          m = own.multiply(m);
        }
        return m;
      };
      const boxOf = (el: Element | null) => {
        if (!el) return null;
        const b = (el as SVGGraphicsElement).getBBox();
        const m = matrixOf(el);
        const p1 = new DOMPoint(b.x, b.y).matrixTransform(m);
        const p2 = new DOMPoint(b.x + b.width, b.y + b.height).matrixTransform(m);
        return {
          x: round(Math.min(p1.x, p2.x)),
          y: round(Math.min(p1.y, p2.y)),
          width: round(Math.abs(p2.x - p1.x)),
          height: round(Math.abs(p2.y - p1.y)),
        };
      };
      const centreOf = (box: { x: number; y: number; width: number; height: number }) => ({
        x: round(box.x + box.width / 2),
        y: round(box.y + box.height / 2),
      });
      const samples = (el: Element) => {
        const path = el as SVGPathElement;
        const length = path.getTotalLength();
        const m = matrixOf(el);
        return Array.from({ length: 41 }, (_, i) => {
          const p = path.getPointAtLength((length * i) / 40);
          const q = new DOMPoint(p.x, p.y).matrixTransform(m);
          return { x: round(q.x), y: round(q.y) };
        });
      };
      // A switch fades the old table out and leaves it on the canvas.
      const groups = Array.from(svg.querySelectorAll('[data-hash-slot]')).filter(shown);
      const buckets = groups
        .map((group) => {
          const rect = group.querySelector('[data-hash-box]');
          const style = rect ? getComputedStyle(rect) : null;
          const label = group.querySelector('[data-hash-index]');
          const box = boxOf(rect);
          const labelBox = boxOf(label);
          return {
            index: Number(group.getAttribute('data-hash-slot')),
            label: (label?.textContent ?? '').trim(),
            box,
            labelCentre: labelBox ? centreOf(labelBox) : null,
            fill: style?.fill ?? '',
            lit: !!style && style.fill !== '' && style.fill === style.stroke,
          };
        })
        .sort((a, b) => a.index - b.index);
      const inBucket = (attribute: string, b: number) =>
        Array.from(svg.querySelectorAll(`[${attribute}="${b}"]`)).filter(shown);
      const chains = buckets.map(({ index }) => {
        const keys = inBucket('data-hash-chain-key', index).map((el) => ({
          text: (el.textContent ?? '').trim(),
          centre: centreOf(boxOf(el)!),
          fill: getComputedStyle(el).fill,
        }));
        return inBucket('data-hash-chain-node', index)
          .map((el) => {
            const box = boxOf(el)!;
            const centre = centreOf(box);
            const near = keys
              .map((key) => ({ key, d: Math.hypot(key.centre.x - centre.x, key.centre.y - centre.y) }))
              .filter(({ d }) => d <= box.width / 2)
              .sort((a, b) => a.d - b.d)[0];
            return {
              key: near?.key.text ?? '<no key text on it>',
              centre,
              box,
              stroke: getComputedStyle(el).stroke,
              textFill: near?.key.fill ?? '<no key text on it>',
            };
          })
          .sort((a, b) => a.centre.x - b.centre.x);
      });
      const chainArrows = buckets.map(({ index }) => inBucket('data-hash-chain-arrow', index).map(samples));
      const bucketArrows = buckets.map(({ index }) => inBucket('data-hash-bucket-arrow', index).length > 0);
      const marker = (id: string) => {
        const el = svg.querySelector(id);
        return el && shown(el) ? boxOf(el) : null;
      };
      const idle = groups.map((group) => group.querySelector('[data-hash-box]')).find((rect) => {
        const style = rect ? getComputedStyle(rect) : null;
        return !!style && style.fill !== style.stroke;
      });
      const ink = idle ? getComputedStyle(idle).stroke : '';
      return { buckets, chains, chainArrows, bucketArrows, curr: marker('#current'), prev: marker('#prev'), ink };
    });
  }

  async state(): Promise<ChainedTableSnapshot> {
    return {
      ...(await this.drawing()),
      codeLine: await this.hashTable.codeLine(),
      narration: await this.hashTable.narration(),
    };
  }

  /** Waits for 11 buckets and for the drawing, code panel and playback to stop changing, then returns them. */
  async settled(context: string): Promise<ChainedTableSnapshot> {
    await expect
      .poll(async () => (await this.drawing()).buckets.length, {
        message: `${context}: the hash table should draw 11 buckets ([data-hash-slot] groups in #visualiser-canvas)`,
      })
      .toBe(11);
    let previous = '';
    let state: ChainedTableSnapshot | undefined;
    await expect
      .poll(
        async () => {
          state = await this.state();
          const now = JSON.stringify({ state, progress: await this.transport.progress(context) });
          const still = now === previous;
          previous = now;
          return still;
        },
        { intervals: [200], message: `${context}: the chained table, code panel and Animation progress should stop changing` },
      )
      .toBe(true);
    return state!;
  }

  /** Presses Next step, waits for it to finish, and returns what the table shows. */
  async nextStep(context: string): Promise<ChainedTableSnapshot> {
    const before = await this.transport.progress(context);
    await this.transport.stepForward();
    await expect
      .poll(() => this.transport.progress(context), { message: `${context}: Next step from progress ${before} should move Animation progress` })
      .not.toBe(before);
    return this.settled(`${context}, after Next step`);
  }

  /** Waits for the table to stop moving on screen, then returns where it sits against the stage. */
  async screenGeometry(context: string): Promise<ScreenGeometry> {
    return settledScreenGeometry(this.page, context);
  }

  /** From a run already played, goes Back to the start and presses Next step to the end, returning what each step showed. */
  async stepThrough(context: string): Promise<ChainedTableSnapshot[]> {
    await this.transport.rewind();
    const steps: ChainedTableSnapshot[] = [];
    while ((await this.transport.roundedProgress(context)) < 100) {
      if (steps.length > 40) throw new Error(`${context}: more than 40 Next step presses without reaching the end`);
      steps.push(await this.nextStep(`${context}, Next step ${steps.length + 1} from Back to the start`));
    }
    return steps;
  }
}

// ---------------------------------------------------------------- checks on a read state

const show = (value: unknown) => JSON.stringify(value);

/** Each bucket as a line: `1: 12 → 23`, or `0: (empty)`. */
export const describeChains = (state: ChainedTableSnapshot): string[] =>
  state.chains.map((nodes, b) => `${b}: ${nodes.length === 0 ? '(empty)' : nodes.map((n) => n.key).join(' → ')}`);

/** The same lines for chains written out: `chainLines({ 1: [12, 23] })`. */
export const chainLines = (filled: FilledChains): string[] =>
  Array.from({ length: 11 }, (_, b) => `${b}: ${(filled[b] ?? []).length === 0 ? '(empty)' : filled[b].join(' → ')}`);

/** What is wrong with a table New made: 5 or 6 different keys from 0 to 99, each in its own bucket, two of them sharing one. */
export const generatedChainProblems = (state: ChainedTableSnapshot): string[] => {
  const keys = state.chains.flatMap((nodes, bucket) => nodes.map((node) => ({ key: Number(node.key), bucket })));
  return [
    ...(keys.length === 5 || keys.length === 6 ? [] : [`${keys.length} keys`]),
    ...(new Set(keys.map(({ key }) => key)).size === keys.length ? [] : ['a key twice']),
    ...(state.chains.some((nodes) => nodes.length > 1) ? [] : ['no two keys that share a bucket']),
    ...keys.filter(({ key, bucket }) => !(key >= 0 && key <= 99 && key % 11 === bucket)).map(({ key, bucket }) => `${key} in bucket ${bucket}`),
  ];
};

/** The node a marker points at from below, centred on it to 1 unit, as `b#p` (bucket b, position p); 'hidden', or where it is. */
export const markerUnder = (state: ChainedTableSnapshot, marker: 'curr' | 'prev'): string => {
  const box = state[marker];
  if (!box) return 'hidden';
  const mid = box.x + box.width / 2;
  for (const [b, nodes] of state.chains.entries()) {
    const p = nodes.findIndex(
      (node) => Math.abs(node.centre.x - mid) <= 1 && box.y >= node.centre.y && box.y <= node.centre.y + node.box.height,
    );
    if (p >= 0) return `${b}#${p}`;
  }
  return `under no node, at ${show(box)}`;
};

/**
 * The shown nodes drawn in anything but ink (circle stroke or key text fill), as
 * `b#p (key): stroke …, text …`, with ink read from an unlit bucket's box. [] when every node is ink.
 */
export const litNodes = (state: ChainedTableSnapshot): string[] =>
  state.chains.flatMap((nodes, b) =>
    nodes.flatMap((node, p) =>
      node.stroke === state.ink && node.textFill === state.ink
        ? []
        : [`${b}#${p} (${node.key}): stroke ${node.stroke}, text ${node.textFill}, ink ${state.ink || '<no unlit bucket to read it from>'}`],
    ),
  );

const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * Where the drawing is not laid out as specified, or [] when it agrees: buckets in one column
 * (same x, each below the one before), each number left of its box and level with its centre,
 * each chain's nodes level with its bucket and right of it, evenly spaced (closed up, the first as
 * far from the bucket as each next node from the one before), one shown arrow between each pair
 * of nodes, and the bucket arrow shown exactly when the chain has nodes.
 */
export const layoutProblems = (state: ChainedTableSnapshot): string[] => {
  const issues: string[] = [];
  const first = state.buckets[0]?.box;
  state.buckets.forEach((bucket, b) => {
    const box = bucket.box;
    if (!box) {
      issues.push(`bucket ${b}: no [data-hash-box] drawn`);
      return;
    }
    const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    if (first && Math.abs(box.x - first.x) > 1) issues.push(`bucket ${b}: box x ${box.x}, want bucket 0's x ${first.x} (one column)`);
    const above = state.buckets[b - 1]?.box;
    if (above && box.y < above.y + above.height) issues.push(`bucket ${b}: box top ${box.y} should be below bucket ${b - 1}'s bottom ${above.y + above.height}`);
    const label = bucket.labelCentre;
    if (bucket.label !== String(b) || !label || label.x >= box.x || Math.abs(label.y - centre.y) > 2)
      issues.push(`bucket ${b}: number "${bucket.label}" centred at ${show(label)}, want "${b}" left of the box (x < ${box.x}) and level with its centre (y ${centre.y})`);
    const nodes = state.chains[b] ?? [];
    const xs = [centre.x, ...nodes.map((n) => n.centre.x)];
    const gaps = xs.slice(1).map((x, i) => Math.round(x - xs[i]));
    if (nodes.some((n) => Math.abs(n.centre.y - centre.y) > 2))
      issues.push(`bucket ${b}: node centres ${show(nodes.map((n) => n.centre))} should be level with the bucket's centre y ${centre.y}`);
    if (gaps.some((gap) => gap <= box.width / 2 || Math.abs(gap - gaps[0]) > 2))
      issues.push(`bucket ${b}: gaps from the bucket's centre to each node and between nodes ${show(gaps)}, want all equal and positive (the chain runs right, closed up)`);
    const arrows = state.chainArrows[b] ?? [];
    if (arrows.length !== Math.max(0, nodes.length - 1))
      issues.push(`bucket ${b}: ${arrows.length} shown node arrows, want ${Math.max(0, nodes.length - 1)} for its ${nodes.length} nodes (the last node's arrow hidden)`);
    if (state.bucketArrows[b] !== nodes.length > 0)
      issues.push(`bucket ${b}: its arrow to the first node is ${state.bucketArrows[b] ? 'shown' : 'hidden'}, want ${nodes.length > 0 ? 'shown' : 'hidden (empty chain)'}`);
  });
  return issues;
};

/** The boxes of every bucket and node not in `bucket`. */
const otherRows = (state: ChainedTableSnapshot, bucket: number) =>
  state.buckets.flatMap((bucketEntry, b) => {
    if (b === bucket) return [];
    const parts = bucketEntry.box ? [{ label: `bucket ${b}'s box`, box: bucketEntry.box }] : [];
    return [...parts, ...(state.chains[b] ?? []).map((node, p) => ({ label: `bucket ${b} node ${p} (${node.key})`, box: node.box }))];
  });

/** What bucket `bucket`'s shown curr and prev markers and node arrows (a delete's arc included) overlap in other rows. */
export const overlapProblems = (state: ChainedTableSnapshot, bucket: number): string[] => {
  const parts = otherRows(state, bucket);
  const markers = (['curr', 'prev'] as const).flatMap((name) => {
    const box = state[name];
    return box ? parts.filter((part) => overlaps(box, part.box)).map((part) => `${name} marker ${show(box)} overlaps ${part.label} ${show(part.box)}`) : [];
  });
  const arrows = (state.chainArrows[bucket] ?? []).flatMap((points, i) =>
    parts
      .filter((part) => points.some((pt) => overlaps({ ...pt, width: 0.01, height: 0.01 }, part.box)))
      .map((part) => `bucket ${bucket} arrow ${i} passes through ${part.label} ${show(part.box)}`),
  );
  return [...markers, ...arrows];
};

// ---------------------------------------------------------------- on screen

/** A rectangle on screen, in CSS pixels from the page's top-left. */
export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Where the chained table sits on screen at one moment. */
export interface ScreenGeometry {
  /** The stage's visible area: the drawing's box less the top inset (data actions) and right inset (zoom buttons). */
  visible: ScreenRect;
  /** Each shown chain node's circle, left to right in each bucket: its bucket, key, on-screen width and rect. */
  nodes: { bucket: number; key: string; width: number; box: ScreenRect }[];
  /** The shown curr marker's rect, or null when hidden. */
  curr: ScreenRect | null;
  /** Bucket 0's box. */
  bucket0: ScreenRect | null;
  /** Every drawn bucket's box, by bucket number (`[data-hash-slot="b"] [data-hash-box]`), as a row or a column. */
  buckets: { bucket: number; box: ScreenRect }[];
}

export const within = (inner: ScreenRect, outer: ScreenRect) =>
  inner.left >= outer.left - 1 && inner.right <= outer.right + 1 && inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1;

/** Reads the stage (role="application") and the chained table's on-screen boxes. */
export const readScreenGeometry = (page: Page): Promise<ScreenGeometry> =>
  page.getByRole('application').first().evaluate((app): ScreenGeometry => {
    const round = (n: number) => Math.round(n * 10) / 10;
    const rect = (el: Element): ScreenRect => {
      const b = el.getBoundingClientRect();
      return { left: round(b.left), top: round(b.top), right: round(b.right), bottom: round(b.bottom) };
    };
    const shown = (el: Element | null) => {
      if (!el) return false;
      for (let node: Element | null = el; node && node !== app; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
      }
      return true;
    };
    const inset = (side: 'top' | 'right') => parseFloat(getComputedStyle(app).getPropertyValue(`--fit-inset-${side}`)) || 0;
    const box = rect(app);
    const visible = { ...box, top: round(box.top + inset('top')), right: round(box.right - inset('right')) };
    const svg = app.querySelector('#visualiser-canvas') ?? app.querySelector('svg');
    const keys = Array.from(svg?.querySelectorAll('[data-hash-chain-key]') ?? []).filter(shown);
    const nodes = Array.from(svg?.querySelectorAll('[data-hash-chain-node]') ?? [])
      .filter(shown)
      .map((circle) => {
        const r = circle.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const key = keys.find((text) => {
          const t = text.getBoundingClientRect();
          return Math.hypot(t.left + t.width / 2 - cx, t.top + t.height / 2 - cy) <= r.width / 2;
        });
        return { bucket: Number(circle.getAttribute('data-hash-chain-node')), key: (key?.textContent ?? '?').trim(), width: round(r.width), box: rect(circle) };
      })
      .sort((a, b) => a.bucket - b.bucket || a.box.left - b.box.left);
    const curr = svg?.querySelector('#current') ?? null;
    const buckets = Array.from(svg?.querySelectorAll('[data-hash-slot]') ?? [])
      .filter(shown)
      .flatMap((slot) => {
        const boxEl = slot.querySelector('[data-hash-box]');
        return boxEl ? [{ bucket: Number(slot.getAttribute('data-hash-slot')), box: rect(boxEl) }] : [];
      })
      .sort((a, b) => a.bucket - b.bucket);
    return { visible, nodes, curr: curr && shown(curr) ? rect(curr) : null, bucket0: buckets.find(({ bucket }) => bucket === 0)?.box ?? null, buckets };
  });

/** Waits for the stage's camera and the drawing to stop moving on screen, then returns where things are. */
export const settledScreenGeometry = async (page: Page, context: string): Promise<ScreenGeometry> => {
  let previous = '';
  let now: ScreenGeometry | undefined;
  await expect
    .poll(
      async () => {
        now = await readScreenGeometry(page);
        const text = JSON.stringify(now);
        const still = text === previous;
        previous = text;
        return still;
      },
      { intervals: [250], message: `${context}: the chained table should stop moving on screen` },
    )
    .toBe(true);
  return now!;
};

/** What a moment looks like on screen, as text: the narrowest node and where curr is against the stage's visible area. */
export const describeScreenGeometry = (shot: ScreenGeometry, minWidth: number): string => {
  const narrow = shot.nodes.filter((n) => n.width < minWidth);
  const nodes =
    shot.nodes.length === 0
      ? 'no nodes shown'
      : narrow.length === 0
        ? `nodes at least ${minWidth}px wide`
        : `${narrow.length} of ${shot.nodes.length} nodes narrower than ${minWidth}px (narrowest: ${[...narrow]
            .sort((a, b) => a.width - b.width)
            .slice(0, 1)
            .map((n) => `${n.key} in bucket ${n.bucket}, ${n.width}px`)
            .join('')})`;
  const curr = !shot.curr
    ? 'curr hidden'
    : within(shot.curr, shot.visible)
      ? 'curr inside the stage'
      : `curr outside the stage: curr ${JSON.stringify(shot.curr)}, visible area ${JSON.stringify(shot.visible)}`;
  return `${nodes}; ${curr}`;
};

/** Whether bucket 0's box is inside the stage's visible area, as text. */
export const describeBucket0 = (shot: ScreenGeometry): string =>
  !shot.bucket0
    ? 'bucket 0 not drawn'
    : within(shot.bucket0, shot.visible)
      ? 'bucket 0 in view'
      : `bucket 0 out of view: box ${JSON.stringify(shot.bucket0)}, visible area ${JSON.stringify(shot.visible)}`;

/**
 * What of the part a step works on is outside the stage's visible area, or [] when it is all in view: the bucket when
 * `at` is `b` (a bucket's number), or the node when it is `b#p` (bucket b, position p); and curr when it is shown.
 */
export const workOutOfView = (shot: ScreenGeometry, at: string): string[] => {
  const [bucket, position] = at.split('#').map(Number);
  const worked = position === undefined ? shot.buckets.find((b) => b.bucket === bucket)?.box : shot.nodes.filter((node) => node.bucket === bucket)[position]?.box;
  const parts = [{ name: position === undefined ? `bucket ${at}` : `node ${at}`, box: worked }, ...(shot.curr ? [{ name: 'curr', box: shot.curr }] : [])];
  return parts.flatMap(({ name, box }) => {
    if (!box) return [`${name} is not drawn`];
    return within(box, shot.visible) ? [] : [`${name} out of view: ${show(box)}, visible area ${show(shot.visible)}`];
  });
};
