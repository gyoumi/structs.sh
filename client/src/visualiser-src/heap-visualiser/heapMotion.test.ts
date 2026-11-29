// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { Runner } from '@svgdotjs/svg.js';
import type { HeapOp, HeapOrder, HeapStep } from '@/Services/challenges/challenges';
import AnimationProducer from '@/visualiser-src/common/AnimationProducer';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';
import { canvasElement, play, withFrameClock } from '@/test/hashTableVisualiser';
import {
  FIFTEEN,
  SEVEN,
  all,
  num,
  paint,
  round,
  setUpHeapWasmEnvironment,
  show,
  shownCells,
  shownIndexLabels,
  shownNodes,
  wasmHeapRun,
} from '@/test/heapVisualiser';
import GraphicalHeap from './data-structure/GraphicalHeap';
import { createHeapScene, type HeapScene } from './data-structure/HeapCanvas';
import {
  appendToHeap,
  clearForRebuild,
  moveLastToRoot,
  removeOnlyKey,
} from './data-structure/heapCanvasOps';
import * as layout from './util/layout';

/**
 * GraphicalHeap motion between stops and rewinding, played through VisualiserController with the
 * real challenges.wasm (docs/heap.md step 2c). Needs `pnpm run challenges` first.
 */

setUpHeapWasmEnvironment();

const ins = (key: number): HeapOp => ({ kind: 'insert', key });
const POP: HeapOp = { kind: 'pop' };
const REBUILD: HeapOp = { kind: 'rebuild' };
const MAX5 = [90, 70, 80, 20, 60];
const MAX8 = [80, 70, 60, 50, 40, 30, 20, 10];
/** The same keys for the other order: key k becomes 99 - k, so every comparison mirrors. */
const flip = (keys: readonly number[]) => keys.map((k) => 99 - k);

/** `op` on `start`, giving a heap of `order`; a rebuild starts from the other order. */
type Run = { order: HeapOrder; start: number[]; op: HeapOp };

const nameOf = ({ order, start, op }: Run) =>
  op.kind === 'rebuild'
    ? `switchTo${order === 'min' ? 'Min' : 'Max'}() on ${show(start)}`
    : `${order}-heap ${op.kind === 'insert' ? `insert(${op.key})` : 'pop()'} on ${show(start)}`;

/** Plays `run` through a paused VisualiserController at time 0, beside the wasm's answer. */
const playRun = ({ order, start, op }: Run) => {
  const heap = new GraphicalHeap();
  const from = op.kind === 'rebuild' ? (order === 'max' ? 'min' : 'max') : order;
  heap.loadState({ order: from, items: [...start] });
  const wasm = wasmHeapRun(order, start, op);
  const producer =
    op.kind === 'insert'
      ? heap.insert(op.key)
      : op.kind === 'pop'
        ? heap.pop()
        : order === 'min'
          ? heap.switchToMin()
          : heap.switchToMax();
  return { wasm, controller: play(producer) };
};

/** The keys in array order just before each step. */
const itemsBefore = (start: readonly number[], steps: readonly HeapStep[]) => {
  let items = [...start];
  return steps.map((step) => {
    const before = items;
    if (step.kind === 'append') items = [...items, step.key];
    if (step.kind === 'swap')
      items = items.map((k, i) =>
        i === step.parent ? items[step.child] : i === step.child ? items[step.parent] : k
      );
    if (step.kind === 'moveLastToRoot') items = [items[step.from], ...items.slice(1, step.from)];
    if (step.kind === 'poppedLast' || step.kind === 'startRebuild') items = [];
    return before;
  });
};

const SAMPLES = Array.from({ length: 49 }, (_, k) => (k + 1) / 50);

/** Seeks through stop `stop` at each fraction in SAMPLES and gathers `check()`'s problems. */
const duringStop = (controller: VisualiserController, stop: number, check: () => string[]) => {
  const from = stop === 0 ? 0 : controller.stepTimes[stop - 1];
  const to = controller.stepTimes[stop];
  return SAMPLES.flatMap((f) => {
    const t = from + f * (to - from);
    controller.seekTime(t);
    return check().map((p) => `${f} through stop ${stop} (t=${round(t)}): ${p}`);
  });
};

type Box = [x: number, y: number, w: number, h: number];
const overlap = ([ax, ay, aw, ah]: Box, [bx, by, bw, bh]: Box) =>
  ax < bx + bw - 0.01 && bx < ax + aw - 0.01 && ay < by + bh - 0.01 && by < ay + ah - 0.01;
const { CELL_SIZE: CELL, INDEX_FONT_SIZE: FONT } = layout;
const cellBox = (c: { x: number; y: number }): Box => [c.x, c.y, CELL, CELL];
/** A two-digit index label: about 16 px wide and INDEX_FONT_SIZE tall around its centre. */
const labelBox = (l: { x: number; y: number }): Box => [l.x - 8, l.y - FONT / 2, 16, FONT];

/** Where key's moving node comes within 2 * NODE_RADIUS of a shown node, or its cell hits a shown cell or index label. */
const transitProblems = (key: number) => {
  const [node, ...extraNodes] = shownNodes().filter((n) => n.key === key);
  const [cell, ...extraCells] = shownCells().filter((n) => n.key === key);
  if (!node || !cell || extraNodes.length || extraCells.length)
    return [`moving key ${key} should have one shown node and one shown cell`];
  const clear = 2 * layout.NODE_RADIUS;
  return [
    ...shownNodes()
      .filter((n) => n.key !== key && Math.hypot(n.cx - node.cx, n.cy - node.cy) <= clear)
      .map((n) => `moving node ${show(node)} within ${clear} px of node ${show(n)}`),
    ...shownCells()
      .filter((s) => s.key !== key && overlap(cellBox(s), cellBox(cell)))
      .map((s) => `moving cell ${show(cell)} overlaps cell ${show(s)}`),
    ...shownIndexLabels()
      .filter((l) => overlap(labelBox(l), cellBox(cell)))
      .map((l) => `moving cell ${show(cell)} covers index label ${show(l)}`),
  ];
};

describe.each(['max', 'min'] as const)('%s-heap motion between stops', (order) => {
  const keys = (k: readonly number[]) => (order === 'max' ? [...k] : flip(k));

  it.each([
    { label: '15 keys', start: FIFTEEN },
    { label: 'level shrink', start: MAX8 },
  ])(
    'pop ($label): the last key travels to the root clear of every node, cell and index label',
    ({ start: raw }) => {
      const run: Run = { order, start: keys(raw), op: POP };
      const { wasm, controller } = playRun(run);
      const stop = wasm.steps.findIndex((s) => s.kind === 'moveLastToRoot');
      const moving = run.start[run.start.length - 1];
      expect(stop, `fixture check: ${nameOf(run)} has a moveLastToRoot step`).toBeGreaterThan(0);
      expect(
        duringStop(controller, stop, () => transitProblems(moving)),
        `${nameOf(run)}: during MoveLastToRoot of key ${moving} from index ${run.start.length - 1}, nodes stay more than 2 * NODE_RADIUS apart and the moving cell covers no stationary cell or index label`
      ).toEqual([]);
    }
  );

  it('insert into 7 keys: the array row moves from arrayTopY(7) to arrayTopY(8) as one row', () => {
    const run: Run = { order, start: keys(SEVEN), op: ins(order === 'max' ? 65 : 34) };
    const { wasm, controller } = playRun(run);
    expect(wasm.steps[0]?.kind, `fixture check: ${nameOf(run)} starts with append`).toBe('append');
    const [top7, top8] = [layout.arrayTopY(7), layout.arrayTopY(8)];
    const problems = duringStop(controller, 0, () => {
      const cells = shownCells();
      const rows = [...new Set(cells.map((s) => s.y))];
      return [
        rows.length === 1 ? '' : `shown cells sit on rows ${show(rows)}, want one row`,
        rows.every((y) => y >= top7 - 0.01 && y <= top8 + 0.01)
          ? ''
          : `row y ${show(rows)} should stay between arrayTopY(7) = ${top7} and arrayTopY(8) = ${top8}`,
        ...cells.flatMap((a, i) =>
          cells
            .slice(i + 1)
            .filter((b) => overlap(cellBox(a), cellBox(b)))
            .map((b) => `cell ${show(a)} overlaps cell ${show(b)}`)
        ),
      ].filter(Boolean);
    });
    expect(problems, `${nameOf(run)}: during the Append stop`).toEqual([]);
  });
});

/** Each run swaps a bottom-level parent and child (`pair`) while that child's sibling stays put. */
const SWAP_RUNS = (
  [
    { order: 'max', start: [99, 90, 80, 70, 60, 50, 40, 30], op: ins(95), pair: [3, 8] },
    { order: 'min', start: [0, 10, 20, 30, 40, 50, 60, 70], op: ins(4), pair: [3, 8] },
    { order: 'max', start: FIFTEEN, op: POP, pair: [3, 7] },
    { order: 'min', start: flip(FIFTEEN), op: POP, pair: [3, 7] },
    { order: 'max', start: FIFTEEN.slice(0, 14), op: ins(98), pair: [6, 14] },
    { order: 'min', start: flip(FIFTEEN.slice(0, 14)), op: ins(1), pair: [6, 14] },
  ] satisfies (Run & { pair: number[] })[]
).map((r) => ({ ...r, name: nameOf(r) }));

describe('swaps in flight', () => {
  it.each(SWAP_RUNS)(
    '$name: every swap, including $pair.0 ↔ $pair.1, clears every node, cell and index label',
    (run) => {
      const { wasm, controller } = playRun(run);
      const [p, c] = run.pair;
      expect(
        wasm.steps.some((s) => s.kind === 'swap' && s.parent === p && s.child === c),
        `fixture check: ${run.name} swaps ${p} ↔ ${c}; wasm steps ${show(wasm.steps)}`
      ).toBe(true);
      const before = itemsBefore(run.start, wasm.steps);
      const problems = wasm.steps.flatMap((step, i) => {
        if (step.kind !== 'swap') return [];
        const moving = [before[i][step.parent], before[i][step.child]];
        return duringStop(controller, i, () => moving.flatMap(transitProblems)).map(
          (problem) => `swap ${step.parent} ↔ ${step.child} (keys ${show(moving)}) ${problem}`
        );
      });
      expect(
        problems,
        `${run.name}: during each swap stop, both moving nodes stay more than 2 * NODE_RADIUS from each other and every stationary node, and both moving cells cover no other cell or index label`
      ).toEqual([]);
    }
  );
});

/** How visible `el` is: its own and its ancestors' opacity multiplied, 0 under display none. */
const opacityOf = (el: Element) => {
  let opacity = 1;
  for (let node: Element | null = el; node && node !== canvasElement(); node = node.parentElement) {
    const style = node.getAttribute('style') ?? '';
    const own = /(?:^|;)\s*opacity\s*:\s*([\d.]+)/.exec(style)?.[1] ?? node.getAttribute('opacity');
    const hidden = /display\s*:\s*none/.test(style) || node.getAttribute('display') === 'none';
    opacity *= hidden ? 0 : Number(own ?? 1);
  }
  return round(opacity);
};

const PLACES = ['cx', 'cy', 'x', 'y', 'x1', 'y1', 'x2', 'y2'];

/** One drawn element or child: tag, data-heap-* attributes, place, paints and text. */
const partOf = (part: Element) =>
  [
    part.tagName,
    ...Array.from(part.attributes)
      .filter((a) => a.name.startsWith('data-heap'))
      .map((a) => `${a.name}=${a.value}`),
    ...PLACES.filter((p) => part.hasAttribute(p)).map((p) => `${p}=${round(num(part, p))}`),
    `fill=${paint(part, 'fill')}`,
    `stroke=${paint(part, 'stroke')}`,
    part.children.length ? '' : `"${part.textContent}"`,
  ]
    .filter(Boolean)
    .join(' ');

/** One drawn element, its children and how visible it is. */
const rowOf = (el: Element) =>
  `${[el, ...Array.from(el.children)].map(partOf).join(' / ')} at opacity ${opacityOf(el)}`;

/** All a user can see now: every node, cell, edge and index label drawn at any opacity, the code line and the counts. */
const frameOf = (controller: VisualiserController) => ({
  line: controller.currentLine,
  counts: controller.countersAt(controller.time),
  drawn: all('[data-heap-node], [data-heap-cell], [data-heap-edge], [data-heap-index]')
    .filter((el) => opacityOf(el) > 0)
    .map(rowOf)
    .sort(),
});
type Frame = ReturnType<typeof frameOf>;

const frameDiff = (got: Frame, want: Frame) =>
  [
    got.line === want.line ? '' : `code line ${got.line}, want ${want.line}`,
    show(got.counts) === show(want.counts)
      ? ''
      : `counts ${show(got.counts)}, want ${show(want.counts)}`,
    got.drawn.length === want.drawn.length
      ? ''
      : `${got.drawn.length} things drawn, want ${want.drawn.length}`,
    ...got.drawn.filter((r) => !want.drawn.includes(r)).map((r) => `drawn, not wanted: ${r}`),
    ...want.drawn.filter((r) => !got.drawn.includes(r)).map((r) => `wanted, not drawn: ${r}`),
  ].filter(Boolean);

const FRAME_MS = 1000 / 60;

/** Presses stepForwards() and runs frames until it pauses at the next stop. Call inside withFrameClock. */
const pressForwards = (controller: VisualiserController) => {
  controller.stepForwards();
  for (let waited = 0; controller.stepping && waited < 60_000; waited += FRAME_MS)
    vi.advanceTimersByTime(FRAME_MS);
};

const SIFT_UP: HeapStep['kind'][] = ['append', 'compareParent', 'swap', 'settled'];
const SIFT_DOWN: HeapStep['kind'][] = ['takeRoot', 'moveLastToRoot', 'compareChildren', 'swap'];
const REBUILT: HeapStep['kind'][] = ['startRebuild', 'append', 'swap', 'reinserted', 'rebuilt'];
const REWIND_RUNS = (
  [
    { order: 'max', start: MAX5, op: ins(95), has: SIFT_UP },
    { order: 'min', start: flip(MAX5), op: ins(4), has: SIFT_UP },
    { order: 'max', start: FIFTEEN, op: POP, has: SIFT_DOWN },
    { order: 'min', start: flip(FIFTEEN), op: POP, has: SIFT_DOWN },
    { order: 'min', start: MAX5, op: REBUILD, has: REBUILT },
    { order: 'max', start: flip(MAX5), op: REBUILD, has: REBUILT },
  ] satisfies (Run & { has: HeapStep['kind'][] })[]
).map((r) => ({ ...r, name: nameOf(r) }));

describe('rewinding', () => {
  it.each(REWIND_RUNS)(
    '$name: stepping back from the end, and seeking back across each swap and startRebuild, shows exactly what stepping forward showed',
    (run) => {
      withFrameClock(() => {
        const { wasm, controller } = playRun(run);
        const kinds = wasm.steps.map((s) => s.kind);
        expect(
          run.has.filter((k) => !kinds.includes(k)),
          `fixture check: ${run.name} steps ${show(kinds)} should include ${show(run.has)}`
        ).toEqual([]);
        const { stepTimes } = controller;
        const at = (k: number) => (k === 0 ? 'the start' : `stop ${k - 1} (${kinds[k - 1]})`);
        controller.seekTime(0);
        const forward = [frameOf(controller)];
        const problems: string[] = [];
        stepTimes.forEach((t, i) => {
          pressForwards(controller);
          if (Math.abs(controller.time - t) > 1)
            problems.push(`stepForwards() press ${i + 1} stopped at ${controller.time}, want ${t}`);
          forward.push(frameOf(controller));
        });
        for (let k = stepTimes.length - 1; k >= 0; k -= 1) {
          controller.stepBackwards();
          const where = `stepBackwards() to ${at(k)}, t=${round(controller.time)}`;
          problems.push(...frameDiff(frameOf(controller), forward[k]).map((p) => `${where}: ${p}`));
        }
        kinds.forEach((kind, s) => {
          if (kind !== 'swap' && kind !== 'startRebuild') return;
          if (frameDiff(forward[s + 1], forward[s]).length === 0)
            problems.push(
              `fixture check: stepping forward over ${kind} ${s} changed nothing drawn`
            );
          controller.seekTime(controller.duration);
          controller.seekTime(stepTimes[s]);
          const back = `from the end, seekTime(stepTimes[${s}]) to ${at(s + 1)}`;
          problems.push(
            ...frameDiff(frameOf(controller), forward[s + 1]).map((p) => `${back}: ${p}`)
          );
          controller.stepBackwards();
          const across = `${back}, then stepBackwards() across the ${kind} to ${at(s)}`;
          problems.push(
            ...frameDiff(frameOf(controller), forward[s]).map((p) => `${across}: ${p}`)
          );
        });
        expect(
          problems,
          `${run.name} (${show(kinds)}): what is drawn, the code line and the counts at each stop reached going back, against the same stop reached by stepForwards() from 0`
        ).toEqual([]);
      });
    }
  );
});

class Ops extends AnimationProducer {}
/** VisualiserController starts a step's runners this many ms after the step begins. */
const LEAD = 25;
const nodeAndCell = (key: number) => [
  `[data-heap-node][data-heap-key="${key}"]`,
  `[data-heap-cell][data-heap-key="${key}"]`,
];
/** smoothstep(0.25) = 0.15625 and smoothstep(0.75) = 0.84375, where a linear fade gives 0.25 and 0.75. */
const FADE_OUT: [number, number][] = [
  [0.25, 0.84375],
  [0.5, 0.5],
  [0.75, 0.15625],
];
type Fade = {
  name: string;
  start: number[];
  run: (scene: HeapScene) => Runner[];
  ms: number;
  targets: string[];
  want: [pos: number, opacity: number][];
};
const FADES: Fade[] = [
  {
    name: 'appendToHeap(scene of SEVEN, 65): node and cell 65, edge 7 and index label 7 fade in as smoothstep((pos - 0.5) / 0.5)',
    start: SEVEN,
    run: (scene) => appendToHeap(scene, 65),
    ms: layout.FADE_MS,
    targets: [...nodeAndCell(65), '[data-heap-edge="7"]', '[data-heap-index="7"]'],
    want: [
      [0.25, 0],
      [0.625, 0.15625],
      [0.75, 0.5],
      [0.875, 0.84375],
    ],
  },
  {
    name: 'removeOnlyKey(scene of [42]): node and cell 42 and index label 0 fade out as 1 - smoothstep(pos)',
    start: [42],
    run: (scene) => removeOnlyKey(scene),
    ms: layout.FADE_MS,
    targets: [...nodeAndCell(42), '[data-heap-index="0"]'],
    want: FADE_OUT,
  },
  {
    name: 'moveLastToRoot(scene of SEVEN, 6): old root node and cell 70 fade out as 1 - smoothstep(pos / 0.25)',
    start: SEVEN,
    run: (scene) => moveLastToRoot(scene, 6),
    ms: layout.SWAP_MS,
    targets: nodeAndCell(70),
    want: [
      [0.0625, 0.84375],
      [0.125, 0.5],
      [0.1875, 0.15625],
      [0.3, 0],
    ],
  },
  {
    name: 'moveLastToRoot(scene of SEVEN, 6): edge 6 and index label 6 fade out as 1 - smoothstep(pos)',
    start: SEVEN,
    run: (scene) => moveLastToRoot(scene, 6),
    ms: layout.SWAP_MS,
    targets: ['[data-heap-edge="6"]', '[data-heap-index="6"]'],
    want: FADE_OUT,
  },
  {
    name: 'clearForRebuild(scene of SEVEN): every old node, cell, edge and index label fades out as 1 - smoothstep(pos)',
    start: SEVEN,
    run: (scene) => clearForRebuild(scene),
    ms: layout.FADE_MS,
    targets: ['[data-heap-node]', '[data-heap-cell]', '[data-heap-edge]', '[data-heap-index]'],
    want: FADE_OUT,
  },
];

describe('heapCanvasOps fades ease with smoothstep', () => {
  it.each(FADES)('$name', ({ name, start, run, ms, targets, want }) => {
    withFrameClock(() => {
      const producer = new Ops();
      run(createHeapScene(start)).forEach((runner) => producer.addSequenceAnimation(runner));
      producer.finishSequence();
      const controller = play(producer);
      const fading = targets.flatMap(all);
      expect(
        targets.filter((s) => all(s).length === 0),
        `fixture check: ${name}: selectors with nothing drawn`
      ).toEqual([]);
      const problems = want.flatMap(([pos, opacity]) => {
        controller.seekTime(LEAD + pos * ms);
        return fading
          .filter((el) => Math.abs(opacityOf(el) - opacity) > 0.01)
          .map((el) => `pos ${pos} (t=${LEAD + pos * ms}): ${rowOf(el)}, want opacity ${opacity}`);
      });
      expect(problems, `${name}: opacity at each sampled pos`).toEqual([]);
    });
  });
});
