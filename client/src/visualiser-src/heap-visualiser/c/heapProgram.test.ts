import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HeapOrder } from '@/Services/crumbs/crumbs';
import { openSession } from '@/Services/debugger/wasm/session';
import { FIFTEEN } from '@/test/heapScene';
import { describeHeapSteps } from '@/test/heapSteps';
import { insertCodeSnippet, popCodeSnippet, rebuildCodeSnippet } from '../util/codeSnippets';
import { type HeapOperation, openHeap } from './heapProgram';
import maxHeap from './max_heap.c?session';
import minHeap from './min_heap.c?session';

// c/heapProgram.ts and the two C files (step 9a, docs/structs-compiler.md, section 26): a program for each order,
// opened once, the code each operation shows, and runs that start from exactly the array they are given.

const ORDERS = ['max', 'min'] as const;
const SHOWN: [HeapOperation, (order: HeapOrder) => string][] = [
  ['insert', insertCodeSnippet],
  ['pop', popCodeSnippet],
  ['rebuild', rebuildCodeSnippet],
];

const linesOf = (file: string) =>
  readFileSync(new URL(`./${file}`, import.meta.url), 'utf8').split('\n');

describe('max_heap.c and min_heap.c', () => {
  it('differ only in the sign of their four comparisons', () => {
    const [max, min] = [linesOf('max_heap.c'), linesOf('min_heap.c')];
    const count = Math.max(max.length, min.length);
    const different = Array.from({ length: count }, (_, i) => i).filter((i) => max[i] !== min[i]);
    const pairs = different.map((i) => ({ max: max[i]?.trim(), min: min[i]?.trim() }));
    const comparisons = [
      'if (h->a[i] > h->a[p]) {',
      'if (right < h->size && h->a[right] > h->a[best]) {',
      'if (h->a[best] > h->a[i]) {',
      'if (h->a[i] > h->a[p]) {',
    ];
    expect(
      pairs,
      `the lines of max_heap.c (${max.length} lines) and min_heap.c (${min.length} lines) that differ, at ${different.map((i) => i + 1).join(', ')}: insert's comparison, pop's two and rebuild's, with > in one and < in the other`
    ).toEqual(comparisons.map((line) => ({ max: line, min: line.replace(' > ', ' < ') })));
  });

  it.each([
    { file: 'max_heap.c', wasm: maxHeap },
    { file: 'min_heap.c', wasm: minHeap },
  ])('$file offers append, insert, pop and rebuild on a heap’s array', ({ file, wasm }) => {
    const { visual } = openSession(wasm);
    expect(visual.array, `${file}: its array annotation`).toEqual({
      struct: 'struct heap',
      data: 'a',
      size: 'size',
    });
    expect(visual.start, `${file}: the function that makes an empty heap`).toBe('create_heap');
    expect(
      visual.operations.map(({ function: name, params, arguments: given }) => ({
        name,
        params,
        given: given.map((argument) => argument.name),
      })),
      `${file}: its operations, their C parameters and what the user gives`
    ).toEqual([
      { name: 'append', params: ['root', 'int'], given: ['key'] },
      { name: 'insert', params: ['root', 'int'], given: ['key'] },
      { name: 'pop', params: ['root'], given: [] },
      { name: 'rebuild', params: ['root'], given: [] },
    ]);
  });
});

describe.each(ORDERS)("openHeap('%s')", (order) => {
  it.each(SHOWN)('shows today’s code for %s', (operation, snippet) => {
    expect(
      openHeap(order).code(operation),
      `openHeap('${order}').code('${operation}'): the text the page shows today (util/codeSnippets.ts)`
    ).toBe(snippet(order));
  });

  it('starts from the array it is given, even one that isn’t a heap', () => {
    const start = order === 'max' ? [10, 20, 30, 40] : [40, 30, 20, 10];
    const settling = order === 'max' ? 5 : 45;
    const inserted = openHeap(order).run('insert', start, settling);
    expect(
      inserted.map(({ kind, keys }) => ({ kind, keys })),
      `openHeap('${order}').run('insert', [${start}], ${settling}): the keys stay in the order given, as the new one settles at once.\nActual:\n${describeHeapSteps(inserted)}`
    ).toEqual(
      ['append', 'compareParent', 'settled'].map((kind) => ({ kind, keys: [...start, settling] }))
    );
    const [first] = openHeap(order).run('pop', start);
    expect(
      first,
      `openHeap('${order}').run('pop', [${start}]): its first step, with every key still where it was given`
    ).toEqual({ line: 5, kind: 'takeRoot', keys: start });
  });

  it('leaves the array it is given as it was', () => {
    const given = [...FIFTEEN];
    openHeap(order).run('rebuild', given);
    openHeap(order).run('pop', given);
    expect(given, `the array given to openHeap('${order}').run, after a rebuild and a pop`).toEqual(
      FIFTEEN
    );
  });

  it('gives a run the same steps whatever ran before it, in either order', () => {
    const start = [50, 30, 40, 10];
    const run = () => openHeap(order).run('pop', start);
    const first = run();
    const before = JSON.stringify(first);
    ORDERS.forEach((ran) => {
      openHeap(ran).run('rebuild', FIFTEEN);
      openHeap(ran).run('insert', FIFTEEN, 1);
      openHeap(ran).run('pop', []);
      openHeap(ran).run('append', [1, 2], 3);
    });
    const again = run();
    expect(
      describeHeapSteps(again),
      `openHeap('${order}').run('pop', [${start}]) after a rebuild, an insert, a pop and an append on other arrays in both orders: the same steps as the first time`
    ).toBe(describeHeapSteps(first));
    expect(
      JSON.stringify(first),
      `the steps openHeap('${order}').run('pop', [${start}]) gave first, once those runs are done: unchanged`
    ).toBe(before);
  });
});

it.each(['max', 'min'] as const)('%s_heap.c refuses an array longer than a heap', (order) => {
  const tooLong = Array.from({ length: 16 }, (_, i) => i);
  expect(
    () => openHeap(order).run('pop', tooLong),
    `openHeap('${order}').run('pop', 16 keys): a heap has room for 15`
  ).toThrow('A heap holds at most 15 keys, got 16');
  expect(
    openHeap(order).run('pop', tooLong.slice(0, 15)).at(0)?.keys,
    `openHeap('${order}').run('pop', 15 keys) right after: takes the root with all 15 still there`
  ).toEqual(tooLong.slice(0, 15));
});

describe('opening the programs', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('opens each order the first time it is asked for, and once', async () => {
    vi.resetModules();
    const { openHeap: open } = await import('./heapProgram');
    const { Module } = WebAssembly;
    const compile = vi.spyOn(WebAssembly, 'Module').mockImplementation(function compiled(
      bytes: BufferSource
    ) {
      return new Module(bytes);
    } as unknown as typeof WebAssembly.Module);
    const compiledBy = (order: HeapOrder) => {
      const program = open(order);
      return { program, compiled: compile.mock.calls.length };
    };
    const max = compiledBy('max');
    const min = compiledBy('min');
    const again = [compiledBy('max'), compiledBy('min')];
    expect(
      [max, min, ...again].map(({ compiled }) => compiled),
      "C files compiled in all after openHeap('max'), 'min', 'max' and 'min': one for each order, when it is first asked for"
    ).toEqual([1, 2, 2, 2]);
    expect(
      [
        again[0].program === max.program,
        again[1].program === min.program,
        max.program === min.program,
      ],
      "whether openHeap('max') again is the same object, openHeap('min') again is, and the two orders share one"
    ).toEqual([true, true, false]);
  });
});
