// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { HeapOp, HeapOrder, HeapStep } from '@/Services/challenges/challenges';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { canvasMarkup, resetCanvases } from '@/test/hashTableVisualiser';
import {
  FIFTEEN,
  THEMES,
  setUpHeapWasmEnvironment,
  show,
  shownArrangementProblems,
  shownCells,
  shownNodes,
  wasmHeapLoad,
} from '@/test/heapVisualiser';
import GraphicalHeap from './data-structure/GraphicalHeap';
import { insertCodeSnippet, popCodeSnippet, rebuildCodeSnippet } from './util/codeSnippets';
import { INITIAL_HEAP_SIZE, generateHeapKeys } from './util/generateKeys';
import { isHeap, type HeapState } from './util/heapState';
import { lineForStep, snippetFor } from './util/stepLines';

/**
 * docs/heap.md step 2c: the C snippets and their step lines, the starting keys, and GraphicalHeap's
 * state API and static drawing. Operations played through VisualiserController are in
 * heapOperations.test.ts. Needs `pnpm run challenges` first.
 */

setUpHeapWasmEnvironment();

const lines = (code: string) => code.replace(/\n+$/, '').split('\n');

const INSERT_LINES = (cmp: string) => [
  'void insert(Heap *h, int key) {',
  '    if (h->size == CAPACITY) {',
  '        return;',
  '    }',
  '    int i = h->size++;',
  '    h->a[i] = key;',
  '    while (i > 0) {',
  '        int p = (i - 1) / 2;',
  `        if (h->a[i] ${cmp} h->a[p]) {`,
  '            swap(&h->a[i], &h->a[p]);',
  '            i = p;',
  '        } else {',
  '            break;',
  '        }',
  '    }',
  '}',
];

const POP_LINES = (cmp: string) => [
  'int pop(Heap *h) {',
  '    if (h->size == 0) {',
  '        return -1;',
  '    }',
  '    int root = h->a[0];',
  '    h->size--;',
  '    if (h->size == 0) {',
  '        return root;',
  '    }',
  '    h->a[0] = h->a[h->size];',
  '    int i = 0;',
  '    while (2 * i + 1 < h->size) {',
  '        int best = 2 * i + 1;',
  '        int right = best + 1;',
  `        if (right < h->size && h->a[right] ${cmp} h->a[best]) {`,
  '            best = right;',
  '        }',
  `        if (h->a[best] ${cmp} h->a[i]) {`,
  '            swap(&h->a[i], &h->a[best]);',
  '            i = best;',
  '        } else {',
  '            break;',
  '        }',
  '    }',
  '    return root;',
  '}',
];

const REBUILD_LINES = (cmp: string) => [
  'void rebuild(Heap *h) {',
  '    int n = h->size;',
  '    h->size = 0;',
  '    for (int k = 0; k < n; k++) {',
  '        int i = h->size++;',
  '        h->a[i] = old[k];',
  '        while (i > 0) {',
  '            int p = (i - 1) / 2;',
  `            if (h->a[i] ${cmp} h->a[p]) {`,
  '                swap(&h->a[i], &h->a[p]);',
  '                i = p;',
  '            } else {',
  '                break;',
  '            }',
  '        }',
  '    }',
  '}',
];

const ORDERS = [
  { order: 'max', cmp: '>' },
  { order: 'min', cmp: '<' },
] as const;

const SNIPPETS = ORDERS.flatMap(({ order, cmp }) =>
  [
    { kind: 'insert', name: 'insertCodeSnippet', code: insertCodeSnippet, want: INSERT_LINES(cmp) },
    { kind: 'pop', name: 'popCodeSnippet', code: popCodeSnippet, want: POP_LINES(cmp) },
    {
      kind: 'rebuild',
      name: 'rebuildCodeSnippet',
      code: rebuildCodeSnippet,
      want: REBUILD_LINES(cmp),
    },
  ].map((s) => ({ ...s, order, cmp, kind: s.kind as HeapOp['kind'] }))
);

describe('C snippets', () => {
  it.each(SNIPPETS)(
    "$name('$order') is the $want.length-line 0-indexed C function from docs/heap.md, comparing with $cmp",
    ({ name, code, order, want }) => {
      const got = lines(code(order));
      expect(got.length, `${name}('${order}') line count; got ${show(got)}`).toBe(want.length);
      expect(got, `${name}('${order}') line by line, against docs/heap.md step 2c`).toEqual(want);
    }
  );

  it.each(SNIPPETS)(
    "snippetFor('$kind', '$order') is $name('$order')",
    ({ kind, name, code, order }) => {
      expect(
        snippetFor(kind, order),
        `snippetFor('${kind}', '${order}') vs ${name}('${order}')`
      ).toBe(code(order));
    }
  );
});

const STEP: { [K in HeapStep['kind']]: Extract<HeapStep, { kind: K }> } = {
  append: { kind: 'append', key: 5, index: 3 },
  compareParent: { kind: 'compareParent', index: 3, parent: 1, swap: true },
  takeRoot: { kind: 'takeRoot', key: 9 },
  moveLastToRoot: { kind: 'moveLastToRoot', key: 3, from: 4 },
  compareChildren: { kind: 'compareChildren', index: 0, left: 1, right: 2, best: 1, swap: true },
  swap: { kind: 'swap', parent: 1, child: 3 },
  startRebuild: { kind: 'startRebuild', order: 'min' },
  reinserted: { kind: 'reinserted', key: 5, index: 0 },
  settled: { kind: 'settled', key: 5, index: 1 },
  poppedLast: { kind: 'poppedLast', key: 9 },
  empty: { kind: 'empty' },
  heapFull: { kind: 'heapFull', key: 5 },
  rebuilt: { kind: 'rebuilt', order: 'min' },
};

const LINE_CASES: {
  op: HeapOp['kind'];
  step: HeapStep['kind'];
  swapped: boolean | null;
  line: number;
}[] = [
  { op: 'insert', step: 'heapFull', swapped: null, line: 3 },
  { op: 'insert', step: 'append', swapped: null, line: 6 },
  { op: 'insert', step: 'compareParent', swapped: null, line: 9 },
  { op: 'insert', step: 'swap', swapped: true, line: 10 },
  { op: 'insert', step: 'settled', swapped: false, line: 13 },
  { op: 'insert', step: 'settled', swapped: true, line: 16 },
  { op: 'insert', step: 'settled', swapped: null, line: 16 },
  { op: 'pop', step: 'empty', swapped: null, line: 3 },
  { op: 'pop', step: 'takeRoot', swapped: null, line: 5 },
  { op: 'pop', step: 'poppedLast', swapped: null, line: 8 },
  { op: 'pop', step: 'moveLastToRoot', swapped: null, line: 10 },
  { op: 'pop', step: 'compareChildren', swapped: null, line: 18 },
  { op: 'pop', step: 'swap', swapped: true, line: 19 },
  { op: 'pop', step: 'settled', swapped: false, line: 25 },
  { op: 'pop', step: 'settled', swapped: true, line: 25 },
  { op: 'rebuild', step: 'startRebuild', swapped: null, line: 3 },
  { op: 'rebuild', step: 'append', swapped: null, line: 6 },
  { op: 'rebuild', step: 'compareParent', swapped: true, line: 9 },
  { op: 'rebuild', step: 'swap', swapped: true, line: 10 },
  { op: 'rebuild', step: 'reinserted', swapped: false, line: 13 },
  { op: 'rebuild', step: 'reinserted', swapped: true, line: 16 },
  { op: 'rebuild', step: 'reinserted', swapped: null, line: 16 },
  { op: 'rebuild', step: 'rebuilt', swapped: true, line: 17 },
];

describe('lineForStep', () => {
  it.each(LINE_CASES)(
    '$op: $step with lastCompareSwapped $swapped is line $line',
    ({ op, step, swapped, line }) => {
      const code = lines(snippetFor(op, 'max'));
      const got = lineForStep(op, STEP[step], swapped);
      expect(
        got,
        `lineForStep('${op}', ${show(STEP[step])}, ${swapped}) should be line ${line} "${code[line - 1]?.trim()}", got line ${got} "${code[got - 1]?.trim()}"`
      ).toBe(line);
    }
  );
});

const keyProblems = (keys: unknown, n: number) => {
  const list = Array.isArray(keys) ? (keys as unknown[]) : [];
  return [
    Array.isArray(keys) ? '' : `not an array: ${show(keys)}`,
    list.length === n ? '' : `length ${list.length}, want ${n}`,
    new Set(list).size === list.length ? '' : 'keys repeat',
    list.every((k) => Number.isInteger(k) && (k as number) >= 0 && (k as number) <= 99)
      ? ''
      : 'a key is not an integer in 0..99',
  ].filter(Boolean);
};

describe('generateKeys', () => {
  it('INITIAL_HEAP_SIZE is 7, a full three-level tree', () => {
    expect(INITIAL_HEAP_SIZE, 'INITIAL_HEAP_SIZE').toBe(7);
  });

  it('generateHeapKeys() gives 7 distinct integers in 0..99, not the same every time (30 runs)', () => {
    const runs = Array.from({ length: 30 }, () => generateHeapKeys());
    runs.forEach((keys, run) =>
      expect(keyProblems(keys, 7), `generateHeapKeys() run ${run + 1} gave ${show(keys)}`).toEqual(
        []
      )
    );
    expect(
      new Set(runs.map((keys) => show(keys))).size > 1,
      `30 runs of generateHeapKeys() should not all be the same; first was ${show(runs[0])}`
    ).toBe(true);
  });

  it.each([1, 3, 15])('generateHeapKeys(%i) gives that many distinct integers in 0..99', (n) => {
    const keys = generateHeapKeys(n);
    expect(keyProblems(keys, n), `generateHeapKeys(${n}) gave ${show(keys)}`).toEqual([]);
  });
});

const MAX_HEAP: HeapState = { order: 'max', items: [9, 4, 7, 1, 3] };
const MIN_HEAP: HeapState = { order: 'min', items: [1, 3, 7, 4, 9] };

const stateOf = (heap: GraphicalHeap): HeapState => ({ order: heap.order, items: heap.data });

const expectDrawn = (keys: readonly number[], label: string) => {
  expect(shownArrangementProblems(keys), `${label}: the drawing should show ${show(keys)}`).toEqual(
    []
  );
};

describe('GraphicalHeap state API', () => {
  it('documentation: insert takes a value; pop, switchToMin and switchToMax take none and the switches stay out of the menu', () => {
    const { documentation } = new GraphicalHeap();
    const want: Record<string, { args: string[]; hidden: boolean }> = {
      insert: { args: ['value'], hidden: false },
      pop: { args: [], hidden: false },
      switchToMin: { args: [], hidden: true },
      switchToMax: { args: [], hidden: true },
    };
    const ids = Object.entries(want).map(([command, { args, hidden }]) => {
      const usage = documentation[command];
      expect(
        usage,
        `documentation.${command}; commands were ${show(Object.keys(documentation))}`
      ).toBeDefined();
      expect(usage.args, `documentation.${command}.args`).toEqual(args);
      expect(
        usage.description.trim().length > 0,
        `documentation.${command}.description should be non-empty, got ${show(usage.description)}`
      ).toBe(true);
      expect(
        usage.menu === 'hidden',
        `documentation.${command}.menu should ${hidden ? '' : 'not '}be 'hidden', got ${show(usage.menu)}`
      ).toBe(hidden);
      expect(typeof usage.id, `documentation.${command}.id should be a number from injectIds`).toBe(
        'number'
      );
      return usage.id;
    });
    expect(new Set(ids).size, `the four command ids should differ, got ${show(ids)}`).toBe(4);
  });

  it('a new heap is an empty max-heap with nothing drawn', () => {
    const heap = new GraphicalHeap();
    expect(heap.order, 'new GraphicalHeap().order').toBe('max');
    expect(heap.data, 'new GraphicalHeap().data').toEqual([]);
    expect(heap.snapshotState(), 'new GraphicalHeap().snapshotState()').toEqual({
      order: 'max',
      items: [],
    });
    expect(
      { nodes: shownNodes(), cells: shownCells() },
      'new GraphicalHeap(): shown drawing'
    ).toEqual({
      nodes: [],
      cells: [],
    });
  });

  it.each([{ values: [30, 10, 50, 20, 40] }, { values: [5, 5, 5, 9] }, { values: [] as number[] }])(
    'load($values) inserts in order into an empty max-heap and draws it',
    ({ values }) => {
      const heap = new GraphicalHeap();
      heap.loadState(MIN_HEAP);
      heap.load(values);
      const want = wasmHeapLoad('max', values);
      expect(stateOf(heap), `loadState(min-heap) then load(${show(values)})`).toEqual({
        order: 'max',
        items: want,
      });
      expectDrawn(want, `load(${show(values)})`);
    }
  );

  it.each(['max', 'min'] as const)(
    'loadKeys(%s, keys) inserts in order into an empty heap of that order',
    (order) => {
      const keys = [30, 10, 50, 20, 40, 10];
      const heap = new GraphicalHeap();
      heap.loadKeys(order, keys);
      const want = wasmHeapLoad(order, keys);
      expect(stateOf(heap), `loadKeys('${order}', ${show(keys)})`).toEqual({ order, items: want });
      expectDrawn(want, `loadKeys('${order}', ${show(keys)})`);
    }
  );

  it.each([
    { state: MAX_HEAP },
    { state: MIN_HEAP },
    { state: { order: 'min', items: [] } as HeapState },
    { state: { order: 'max', items: FIFTEEN } as HeapState },
  ])('loadState($state) keeps the order and items exactly and draws them', ({ state }) => {
    const heap = new GraphicalHeap();
    const input = { order: state.order, items: [...state.items] };
    heap.loadState(input);
    input.items.push(0);
    expect(stateOf(heap), `loadState(${show(state)}), then editing the input array`).toEqual(state);
    expectDrawn(state.items, `loadState(${show(state)})`);
  });

  it.each([
    { state: { order: 'max', items: [1, 5] }, why: '5 is better than its parent 1 in a max-heap' },
    { state: { order: 'up', items: [] }, why: 'unknown order' },
    { state: { order: 'max', items: [100] }, why: 'key above 99' },
    { state: { order: 'max', items: [1.5] }, why: 'non-integer key' },
    {
      state: { order: 'max', items: Array.from({ length: 16 }, (_, i) => 99 - i) },
      why: '16 keys',
    },
    { state: [9, 4, 7], why: 'a plain key list, not a HeapState' },
    { state: null, why: 'null' },
  ])('loadState throws and keeps the heap for an invalid state ($why)', ({ state, why }) => {
    const heap = new GraphicalHeap();
    heap.loadState(MAX_HEAP);
    expect(
      () => heap.loadState(state as HeapState),
      `loadState(${show(state)}) should throw: ${why}`
    ).toThrow();
    expect(
      stateOf(heap),
      `after the failed loadState(${show(state)}) the heap is unchanged`
    ).toEqual(MAX_HEAP);
  });

  it('generate() fills a max-heap of 7 distinct keys in 0..99 and draws it (20 runs)', () => {
    for (let run = 1; run <= 20; run += 1) {
      resetCanvases();
      const heap = new GraphicalHeap();
      heap.loadState(MIN_HEAP);
      heap.generate();
      const label = `loadState(min-heap) then generate() run ${run} gave ${show(stateOf(heap))}`;
      expect(heap.order, `${label}: order`).toBe('max');
      expect(keyProblems(heap.data, 7), `${label}: keys`).toEqual([]);
      expect(isHeap('max', heap.data), `${label}: a valid max-heap`).toBe(true);
      expectDrawn(heap.data, label);
    }
  });

  it('data and snapshotState() return fresh copies callers cannot use to change the heap', () => {
    const heap = new GraphicalHeap();
    heap.loadState(MIN_HEAP);
    const { data } = heap;
    data.push(99);
    data[0] = 50;
    expect(heap.data, 'after editing the array from .data, the heap is unchanged').toEqual(
      MIN_HEAP.items
    );
    const snapshot = heap.snapshotState();
    expect(snapshot, `snapshotState() of ${show(MIN_HEAP)}`).toEqual(MIN_HEAP);
    snapshot.items.push(98);
    snapshot.order = 'max';
    expect(
      heap.snapshotState(),
      'after editing the snapshotState() result, the heap is unchanged'
    ).toEqual(MIN_HEAP);
  });

  it('restoreState(snapshot) keeps a min-heap, and later operations leave the snapshot alone', () => {
    const source = new GraphicalHeap();
    source.loadState(MIN_HEAP);
    const snapshot = source.snapshotState();
    resetCanvases();
    const restored = new GraphicalHeap();
    restored.restoreState(snapshot);
    expect(stateOf(restored), `restoreState(${show(snapshot)})`).toEqual(MIN_HEAP);
    expectDrawn(MIN_HEAP.items, 'restoreState(min-heap snapshot)');
    restored.insert(0);
    expect(snapshot, 'insert(0) after restoreState(snapshot) must not change the snapshot').toEqual(
      MIN_HEAP
    );
  });

  it('restoreState(number[]) loads the keys into a max-heap like load()', () => {
    const heap = new GraphicalHeap();
    heap.loadState(MIN_HEAP);
    heap.restoreState([1, 12, 5]);
    const want = wasmHeapLoad('max', [1, 12, 5]);
    expect(stateOf(heap), 'restoreState([1, 12, 5])').toEqual({ order: 'max', items: want });
    expectDrawn(want, 'restoreState([1, 12, 5])');
  });

  it.each([{ state: MAX_HEAP }, { state: MIN_HEAP }])(
    'rebuild($state.order) on a heap already in that order is an empty producer and changes nothing',
    ({ state }) => {
      const heap = new GraphicalHeap();
      heap.loadState(state);
      const producer = heap.rebuild(state.order as HeapOrder);
      expect(
        producer.allRunners.length,
        `rebuild('${state.order}') on ${show(state)}: runner steps`
      ).toBe(0);
      expect(stateOf(heap), `rebuild('${state.order}') on ${show(state)}: heap after`).toEqual(
        state
      );
      expectDrawn(state.items, `rebuild('${state.order}') on ${show(state)}`);
    }
  );

  it.each(THEMES)('draws in the %s canvas theme colours only', (name) => {
    const other = name === 'light' ? 'dark' : 'light';
    setCanvasTheme(canvasThemes[name]);
    new GraphicalHeap().loadState(MAX_HEAP);
    const markup = canvasMarkup();
    const { ink, nodeFill } = canvasThemes[name];
    [ink, nodeFill].forEach((colour) =>
      expect(
        markup.includes(String(colour).toLowerCase()),
        `${name}: ${colour} should be used`
      ).toBe(true)
    );
    [canvasThemes[other].ink, canvasThemes[other].nodeFill].forEach((colour) =>
      expect(
        markup.includes(String(colour).toLowerCase()),
        `${name}: ${other} colour ${colour} must not appear`
      ).toBe(false)
    );
  });
});
