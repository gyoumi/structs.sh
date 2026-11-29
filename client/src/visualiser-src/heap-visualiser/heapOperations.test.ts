// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HeapOp, HeapOrder, HeapStep } from '@/Services/challenges/challenges';
import type { DrawingBounds, RunnerInfo } from '@/visualiser-src/common/AnimationProducer';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import GraphicalDataStructureFactory from '@/visualiser-src/common/GraphicalDataStructureFactory';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';
import {
  play,
  resetCanvases,
  stepBothWaysProblems,
  validBox,
  withFrameClock,
} from '@/test/hashTableVisualiser';
import {
  FIFTEEN,
  SEVEN,
  fillsAtIndex,
  restingProblems,
  round,
  setUpHeapWasmEnvironment,
  show,
  shownArrangementProblems,
  shownCells,
  shownIndexLabels,
  shownNodes,
  wasmHeapRun,
} from '@/test/heapVisualiser';
import HeapAnimationProducer from './animation-producer/HeapAnimationProducer';
import GraphicalHeap from './data-structure/GraphicalHeap';
import { insertCodeSnippet, popCodeSnippet, rebuildCodeSnippet } from './util/codeSnippets';
import * as layout from './util/layout';

/**
 * GraphicalHeap operations played through VisualiserController with the real challenges.wasm
 * (docs/heap.md step 2c). Needs `pnpm run challenges` first.
 */

setUpHeapWasmEnvironment();

afterEach(() => vi.restoreAllMocks());

type Case = { label: string; order: HeapOrder; start: number[]; op: HeapOp; sig: string };

const ins = (key: number): HeapOp => ({ kind: 'insert', key });
const POP: HeapOp = { kind: 'pop' };
const REBUILD: HeapOp = { kind: 'rebuild' };
const MAX5 = [90, 70, 80, 20, 60];
const MAX8 = [80, 70, 60, 50, 40, 30, 20, 10];
const MAX7 = MAX8.slice(0, 7).map((k) => k + 10);
const MAX3 = [50, 40, 30];
const TIE = [90, 50, 50, 10, 20];
const REBUILD5 = 'B A I A P+ S I A P- I A P+ S P+ S I A P+ S P- I D';
const other = (order: HeapOrder): HeapOrder => (order === 'max' ? 'min' : 'max');

/** One letter per wasm step: A append, P± compareParent, S swap, T settled, R takeRoot, M moveLastToRoot, C1±/C2± compareChildren with one or two children, E empty, F heapFull, X poppedLast, B startRebuild, I reinserted, D rebuilt. */
const token = (step: HeapStep): string => {
  if (step.kind === 'compareParent') return step.swap ? 'P+' : 'P-';
  if (step.kind === 'compareChildren')
    return `C${step.right === null ? 1 : 2}${step.swap ? '+' : '-'}`;
  const letters: Record<string, string> = {
    append: 'A',
    swap: 'S',
    settled: 'T',
    takeRoot: 'R',
    moveLastToRoot: 'M',
    empty: 'E',
    heapFull: 'F',
    poppedLast: 'X',
    startRebuild: 'B',
    reinserted: 'I',
    rebuilt: 'D',
  };
  return letters[step.kind];
};
const sigOf = (steps: readonly HeapStep[]) => steps.map(token).join(' ');

/** Max-heap cases, rebuilds going max → min. Each signature was worked by hand from docs/heap.md 1a and matches the wasm. */
const MAX_CASES: Case[] = [
  { label: 'into an empty heap', order: 'max', start: [], op: ins(42), sig: 'A T' },
  { label: 'settles at once', order: 'max', start: MAX5, op: ins(10), sig: 'A P- T' },
  { label: 'sifts part way', order: 'max', start: MAX5, op: ins(85), sig: 'A P+ S P- T' },
  { label: 'sifts to the root', order: 'max', start: MAX5, op: ins(95), sig: 'A P+ S P+ S T' },
  { label: 'equal to its parent', order: 'max', start: MAX5, op: ins(80), sig: 'A P- T' },
  { label: 'level growth', order: 'max', start: SEVEN, op: ins(65), sig: 'A P+ S P+ S P- T' },
  { label: 'full heap', order: 'max', start: FIFTEEN, op: ins(1), sig: 'F' },
  { label: 'empty heap', order: 'max', start: [], op: POP, sig: 'E' },
  { label: 'one key', order: 'max', start: [42], op: POP, sig: 'R X' },
  { label: 'two-child sift down', order: 'max', start: MAX7, op: POP, sig: 'R M C2+ S C2+ S T' },
  { label: 'left-child-only sift down', order: 'max', start: MAX3, op: POP, sig: 'R M C1+ S T' },
  { label: 'tie picks left', order: 'max', start: TIE, op: POP, sig: 'R M C2+ S C1- T' },
  { label: '15 keys', order: 'max', start: FIFTEEN, op: POP, sig: 'R M C2+ S C2+ S C2+ S T' },
  { label: 'level shrink', order: 'max', start: MAX8, op: POP, sig: 'R M C2+ S C2+ S T' },
  { label: '5 keys', order: 'min', start: MAX5, op: REBUILD, sig: REBUILD5 },
  { label: 'empty heap', order: 'min', start: [], op: REBUILD, sig: 'B D' },
  { label: 'one key', order: 'min', start: [42], op: REBUILD, sig: 'B A I D' },
];

/** The same case in the other order: key k becomes 99 - k, so every comparison and step mirrors. */
const mirror = (c: Case): Case => ({
  ...c,
  order: other(c.order),
  start: c.start.map((k) => 99 - k),
  op: c.op.kind === 'insert' ? ins(99 - c.op.key) : c.op,
});

const CASES = MAX_CASES.flatMap((c) => [c, mirror(c)]).map((c) => ({
  ...c,
  fromOrder: c.op.kind === 'rebuild' ? other(c.order) : c.order,
  name:
    c.op.kind === 'rebuild'
      ? `rebuild ${other(c.order)} → ${c.order} on ${show(c.start)} (${c.label})`
      : `${c.order}-heap ${c.op.kind === 'insert' ? `insert ${c.op.key}` : 'pop'} on ${show(c.start)} (${c.label})`,
}));
type NamedCase = (typeof CASES)[number];

const caseFor = (order: HeapOrder, kind: HeapOp['kind'], label: string): NamedCase => {
  const found = CASES.find((c) => c.order === order && c.op.kind === kind && c.label === label);
  if (!found) throw new Error(`test setup: no ${order} ${kind} case "${label}"`);
  return found;
};

const runCase = (c: NamedCase) => {
  const heap = new GraphicalHeap();
  heap.loadState({ order: c.fromOrder, items: [...c.start] });
  const wasm = wasmHeapRun(c.order, c.start, c.op);
  expect(sigOf(wasm.steps), `fixture check: wasm step signature for ${c.name}`).toBe(c.sig);
  const producer =
    c.op.kind === 'insert'
      ? heap.insert(c.op.key)
      : c.op.kind === 'pop'
        ? heap.pop()
        : heap.rebuild(c.order);
  return { heap, wasm, producer };
};

const SNIPPET = { insert: insertCodeSnippet, pop: popCodeSnippet, rebuild: rebuildCodeSnippet };

const LINE: Record<HeapOp['kind'], Partial<Record<HeapStep['kind'], number>>> = {
  insert: { heapFull: 3, append: 6, compareParent: 9, swap: 10 },
  pop: {
    empty: 3,
    takeRoot: 5,
    poppedLast: 8,
    moveLastToRoot: 10,
    compareChildren: 18,
    swap: 19,
    settled: 25,
  },
  rebuild: { startRebuild: 3, append: 6, compareParent: 9, swap: 10, rebuilt: 17 },
};

/** The 1-indexed C line docs/heap.md 2c gives `step`: a sift-up stop is `break;` (13) only after a compare that didn't swap. */
const wantLine = (kind: HeapOp['kind'], step: HeapStep, lastSwap: boolean | null) =>
  kind !== 'pop' && (step.kind === 'settled' || step.kind === 'reinserted')
    ? lastSwap === false
      ? 13
      : 16
    : (LINE[kind][step.kind] ?? -1);

/** The array once `step` has played. */
const itemsAfter = (items: readonly number[], step: HeapStep): number[] => {
  switch (step.kind) {
    case 'append':
      return [...items, step.key];
    case 'swap':
      return items.map((k, i) =>
        i === step.parent ? items[step.child] : i === step.child ? items[step.parent] : k
      );
    case 'moveLastToRoot':
      return [items[step.from], ...items.slice(1, step.from)];
    case 'poppedLast':
    case 'startRebuild':
      return [];
    default:
      return [...items];
  }
};

type Tone = 'accent' | 'compare' | 'pointer' | 'danger';
const toneColour = (tone: Tone) => canvasTheme[tone].toLowerCase();

/** Where the highlight colours at the end of `step` differ from docs/heap.md 2c (n keys shown). */
const colourProblems = (step: HeapStep, n: number): string[] => {
  const lit = (i: number, tone: Tone) => {
    const got = fillsAtIndex(i, n);
    const want = toneColour(tone);
    return got.node === want && got.cell === want
      ? []
      : [`index ${i} should be lit ${tone} ${want} in tree and array, got ${show(got)}`];
  };
  const compared = (a: number, b: number) => {
    const [fa, fb] = [fillsAtIndex(a, n), fillsAtIndex(b, n)];
    const got = [fa.node, fb.node].sort();
    const want = [toneColour('accent'), toneColour('compare')].sort();
    return [
      ...[fa, fb].flatMap((f, k) =>
        f.node === f.cell ? [] : [`index ${[a, b][k]}: tree fill ${f.node} ≠ array fill ${f.cell}`]
      ),
      ...(show(got) === show(want)
        ? []
        : [`compared indices ${a} and ${b} should be lit ${show(want)}, got ${show(got)}`]),
    ];
  };
  switch (step.kind) {
    case 'append':
      return lit(step.index, 'accent');
    case 'compareParent':
      return compared(step.index, step.parent);
    case 'compareChildren': {
      const sibling = step.right === null ? null : step.best === step.left ? step.right : step.left;
      return [
        ...compared(step.index, step.best),
        ...(sibling === null ? [] : lit(sibling, 'pointer')),
      ];
    }
    case 'takeRoot':
      return lit(0, 'danger');
    case 'swap':
    case 'moveLastToRoot':
    case 'startRebuild':
      return [];
    default:
      return restingProblems().map((p) => `should be resting: ${p}`);
  }
};

const sameCounts = (got: Record<string, number>, want: { comparisons: number; swaps: number }) =>
  show(Object.keys(got).sort()) === show(['comparisons', 'swaps']) &&
  got.comparisons === want.comparisons &&
  got.swaps === want.swaps;

/** At each controller.stepTimes[i], where the code panel, counts and drawing disagree with wasm step i. */
const stopProblems = (
  controller: VisualiserController,
  c: NamedCase,
  steps: readonly HeapStep[]
) => {
  const code = controller.code.split('\n');
  let items = [...c.start];
  let lastSwap: boolean | null = null;
  const counts = { comparisons: 0, swaps: 0 };
  return steps.flatMap((step, i) => {
    items = itemsAfter(items, step);
    if (step.kind === 'compareParent' || step.kind === 'compareChildren') {
      counts.comparisons += 1;
      lastSwap = step.swap;
    }
    if (step.kind === 'swap') counts.swaps += 1;
    const t = controller.stepTimes[i];
    controller.seekTime(t);
    const line = controller.currentLine;
    const want = wantLine(c.op.kind, step, lastSwap);
    const got = controller.countersAt(t);
    const issues = [
      line === want
        ? ''
        : `highlights line ${line} "${code[(line ?? 0) - 1]?.trim()}", want line ${want} "${code[want - 1]?.trim()}"`,
      sameCounts(got, counts) ? '' : `countersAt(${t}) is ${show(got)}, want ${show(counts)}`,
      controller.counterAt(t) === counts.comparisons
        ? ''
        : `counterAt(${t}) is ${controller.counterAt(t)}, want comparisons ${counts.comparisons}`,
      ...shownArrangementProblems(items),
      ...colourProblems(step, items.length),
    ].filter(Boolean);
    return issues.length
      ? [`stop ${i} ${show(step)} with ${show(items)}: ${issues.join('; ')}`]
      : [];
  });
};

const encloses = (outer: DrawingBounds, inner: DrawingBounds) =>
  outer.x <= inner.x + 1e-6 &&
  outer.y <= inner.y + 1e-6 &&
  outer.x + outer.width >= inner.x + inner.width - 1e-6 &&
  outer.y + outer.height >= inner.y + inner.height - 1e-6;

describe.each(CASES)('$name', (c) => {
  it('updates order and data to the wasm result and plays one timed stop per wasm step', () => {
    const { heap, wasm, producer } = runCase(c);
    expect(producer instanceof HeapAnimationProducer, `${c.name}: HeapAnimationProducer`).toBe(
      true
    );
    expect(heap.order, `${c.name}: heap.order after the call`).toBe(c.order);
    expect(heap.data, `${c.name}: heap.data after the call should be the wasm's items`).toEqual(
      wasm.items
    );
    expect(
      producer.code,
      `${c.name}: producer.code should be the ${c.op.kind} snippet for ${c.order}`
    ).toBe(SNIPPET[c.op.kind](c.order));
    const controller = play(producer);
    expect(
      controller.stepTimes.length,
      `${c.name}: one stepTimes stop per wasm step ${c.sig}; stepTimes ${show(controller.stepTimes)}`
    ).toBe(wasm.steps.length);
    const start = controller.countersAt(0);
    expect(
      { comparisons: start.comparisons ?? 0, swaps: start.swaps ?? 0 },
      `${c.name}: countersAt(0) before any step, got ${show(start)}`
    ).toEqual({ comparisons: 0, swaps: 0 });
    const end = controller.countersAt(controller.duration);
    expect(sameCounts(end, wasm), `${c.name}: countersAt(duration) = ${show(end)}`).toBe(true);
    expect(controller.counterAt(controller.duration), `${c.name}: counterAt(duration)`).toBe(
      wasm.comparisons
    );
    const timed = producer.allRunners.filter((r: RunnerInfo) => r.isTimestamped && r.runners[0]);
    let items = [...c.start];
    const framing = wasm.steps.flatMap((step, i) => {
      items = itemsAfter(items, step);
      const box = timed[i]?.bounds;
      const want = layout.stepBounds(items.length);
      return !want || (validBox(box) && encloses(box as DrawingBounds, want))
        ? []
        : [
            `step ${i} ${step.kind}: bounds ${show(box)} should enclose stepBounds(${items.length})`,
          ];
    });
    expect(framing, `${c.name}: each step's bounds frame the heap it leaves`).toEqual([]);
  });

  it('each stop: its C line, running counts, tree and array in step, and highlight colours', () => {
    const { wasm, producer } = runCase(c);
    const controller = play(producer);
    expect(
      stopProblems(controller, c, wasm.steps),
      `${c.name} (${c.sig}): at each controller.stepTimes[i], what is shown for wasm.steps[i]`
    ).toEqual([]);
  });

  it('stepForwards() stops at each next stop and stepBackwards() returns to the one before', () => {
    withFrameClock(() => {
      const { wasm, producer } = runCase(c);
      const controller = play(producer);
      const presses = Math.min(3, wasm.steps.length);
      expect(
        stepBothWaysProblems(controller, presses),
        `${c.name}: from 0, ${presses} stepForwards() presses then as many stepBackwards(); stepTimes ${show(controller.stepTimes)}`
      ).toEqual([]);
    });
  });

  it('finish() shows the result at rest, and seekTime(0) shows the start at rest again', () => {
    const { wasm, producer } = runCase(c);
    const controller = play(producer);
    controller.finish();
    expect(
      shownArrangementProblems(wasm.items),
      `${c.name}: after finish() the drawing should show ${show(wasm.items)}`
    ).toEqual([]);
    expect(restingProblems(), `${c.name}: after finish() every shown key is resting`).toEqual([]);
    controller.seekTime(0);
    expect(
      shownArrangementProblems(c.start),
      `${c.name}: after finish() then seekTime(0) the drawing should show the start ${show(c.start)}`
    ).toEqual([]);
    expect(restingProblems(), `${c.name}: at seekTime(0) every key rests`).toEqual([]);
  });
});

const finalLine = (c: NamedCase) => {
  resetCanvases();
  return runCase(c).producer.allRunners.at(-1)?.line;
};

it.each(['max', 'min'] as const)('%s-heap: different outcomes end on different lines', (order) => {
  const inserts = ['settles at once', 'sifts to the root', 'full heap'].map((l) =>
    finalLine(caseFor(order, 'insert', l))
  );
  const pops = ['empty heap', 'one key', 'two-child sift down'].map((l) =>
    finalLine(caseFor(order, 'pop', l))
  );
  expect(
    inserts,
    `${order} insert: last line for settling after a compare that didn't swap (break;), after swapping to the root, and into a full heap (return;)`
  ).toEqual([13, 16, 3]);
  expect(
    pops,
    `${order} pop: last line for an empty heap (return -1;), the only key (return root; in the size check), and a sift down (return root;)`
  ).toEqual([3, 8, 25]);
});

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
  it.each(['15 keys', 'level shrink'])(
    'pop (%s): the last key travels to the root clear of every node, cell and index label',
    (label) => {
      const c = caseFor(order, 'pop', label);
      const { wasm, producer } = runCase(c);
      const controller = play(producer);
      const stop = wasm.steps.findIndex((s) => s.kind === 'moveLastToRoot');
      const moving = c.start[c.start.length - 1];
      expect(
        duringStop(controller, stop, () => transitProblems(moving)),
        `${c.name}: during MoveLastToRoot of key ${moving} from index ${c.start.length - 1}, nodes stay more than 2 * NODE_RADIUS apart and the moving cell covers no stationary cell or index label`
      ).toEqual([]);
    }
  );

  it('insert into 7 keys: the array row moves from arrayTopY(7) to arrayTopY(8) as one row', () => {
    const c = caseFor(order, 'insert', 'level growth');
    const { producer } = runCase(c);
    const controller = play(producer);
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
    expect(problems, `${c.name}: during the Append stop`).toEqual([]);
  });
});

it.each([
  { command: 'switchToMin', from: 'max', to: 'min', start: MAX5 },
  { command: 'switchToMax', from: 'min', to: 'max', start: MAX5.map((k) => 99 - k) },
] as const)(
  'controller.doOperation($command) rebuilds a $from-heap into a $to-heap',
  ({ command, from, to, start }) => {
    const made: GraphicalHeap[] = [];
    vi.spyOn(GraphicalDataStructureFactory, 'create').mockImplementation(() => {
      made.push(new GraphicalHeap());
      return made[made.length - 1];
    });
    const controller = new VisualiserController('Heaps');
    const heap = made[made.length - 1];
    heap.loadState({ order: from, items: [...start] });
    const wasm = wasmHeapRun(to, start, REBUILD);
    const what = `doOperation('${command}') on the ${from}-heap ${show(start)}`;
    expect(
      controller.doOperation(command, () => {}),
      `${what} succeeds`
    ).toBe('');
    controller.pause();
    expect(heap.order, `${what}: heap.order`).toBe(to);
    expect(heap.data, `${what}: heap.data should be the wasm rebuild`).toEqual(wasm.items);
    expect(controller.code, `${what}: code panel shows the ${to} rebuild snippet`).toBe(
      rebuildCodeSnippet(to)
    );
    expect(controller.stepTimes.length, `${what}: one stop per wasm step`).toBe(wasm.steps.length);
    controller.finish();
    expect(shownArrangementProblems(wasm.items), `${what}: after finish()`).toEqual([]);
    controller.seekTime(0);
    expect(shownArrangementProblems(start), `${what}: after seekTime(0)`).toEqual([]);
  }
);
