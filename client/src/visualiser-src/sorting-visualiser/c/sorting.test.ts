import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { barProblems } from '@/test/sortStepNotation';
import {
  openSession,
  type Session,
  type SessionSnapshot,
} from '../../../Services/debugger/wasm/session';
import sorting from './sorting.c?session';
import { openSorting, type SortingOperation } from './sortingProgram';
import { sortSteps } from './sortSteps';

// The real sorting.c compiled via `?session` and run through openSorting()
// (steps 8a and 8b in docs/structs-compiler.md).

const fixture = (path: string) => new URL(`../../../../../e2e/fixtures/${path}`, import.meta.url);

const PAGE_CODE: Record<string, { code: string[] }> = JSON.parse(
  readFileSync(fixture('visualiser-code/sorting-algorithms.json'), 'utf8')
).operations;

const SORTS: { fn: SortingOperation; label: string }[] = [
  { fn: 'bubble_sort', label: 'Bubble sort' },
  { fn: 'insertionSort', label: 'Insertion sort' },
  { fn: 'selection_sort', label: 'Selection sort' },
  { fn: 'run_merge_sort', label: 'Merge sort' },
  { fn: 'run_quicksort', label: 'Quick sort' },
];

const INPUTS: { name: string; data: number[] }[] = [
  { name: 'empty', data: [] },
  { name: 'single', data: [42] },
  { name: 'sorted', data: [10, 20, 30, 40] },
  { name: 'reversed', data: [50, 40, 30, 20, 10] },
  { name: 'repeats', data: [30, 10, 30, 20, 10, 20] },
  { name: 'zeros and 99', data: [99, 0, 50, 0, 99, 1] },
  { name: 'negative values', data: [-5, 10, -20, 0, -5, 3] },
  { name: 'all the same', data: [7, 7, 7, 7, 7] },
  { name: 'two out of order', data: [2, 1] },
  { name: 'the largest and smallest ints', data: [2147483647, 0, -2147483648, 2147483647, -1] },
];

let session: Session;
let empty: SessionSnapshot;

beforeAll(() => {
  session = openSession(sorting);
  empty = session.snapshot();
});

const trimmedLines = (code: string) => code.split('\n').map((line) => line.trim());

describe('sorting.c metadata and displayed code', () => {
  it('declares its array, start and sort operations', () => {
    expect(session.visual.array, 'sorting.c: visual.array').toEqual({
      struct: 'struct array',
      data: 'data',
      size: 'size',
    });
    expect(session.visual.start, 'sorting.c: visual.start').toBe('create_array');
    SORTS.forEach(({ fn, label }) => {
      const op = session.visual.operations.find((o) => o.function === fn);
      expect(op?.label, `sorting.c ${fn}: label`).toBe(label);
      expect(op?.params, `sorting.c ${fn}: params`).toEqual(['data', 'size']);
      expect(op?.rootAt, `sorting.c ${fn}: rootAt`).toBeNull();
      expect(op?.arguments, `sorting.c ${fn}: user arguments`).toEqual([]);
    });
  });

  it('matches the page code for bubble_sort and selection_sort line for line', () => {
    const program = openSorting();
    expect(
      trimmedLines(program.code('bubble_sort')),
      'sorting.c bubble_sort code (trimmed) against e2e/fixtures/visualiser-code/sorting-algorithms.json'
    ).toEqual(PAGE_CODE.bubble.code);
    expect(
      trimmedLines(program.code('selection_sort')),
      'sorting.c selection_sort code (trimmed) against e2e/fixtures/visualiser-code/sorting-algorithms.json'
    ).toEqual(PAGE_CODE.selection.code);
  });

  it('matches insertionSort lines 1-11 with the two documented valid-C fixes and drops blank line 12', () => {
    const program = openSorting();
    const expected = PAGE_CODE.insertion.code
      .slice(0, 11)
      .map((line, index) =>
        index === 5 ? 'if (val >= a[j-1])' : index === 7 ? 'swap(&a[j], &a[j-1]);' : line
      );
    expect(
      trimmedLines(program.code('insertionSort')),
      'sorting.c insertionSort code (trimmed) against lines 1-11 of sorting-algorithms.json with line 6 & line 8 C fixes'
    ).toEqual(expected);
  });

  it.each<{ fn: SortingOperation; pageKey: string; shows: string; fixes: Record<number, string> }>([
    {
      fn: 'run_merge_sort',
      pageKey: 'merge',
      shows: 'merge_sort',
      fixes: { 13: 'if (arr[left] <= arr[right])' },
    },
    {
      fn: 'run_quicksort',
      pageKey: 'quick',
      shows: 'quicksort, then partition',
      fixes: { 17: 'swap(&a[i], &a[j]);', 20: 'swap(&a[lo], &a[j]);' },
    },
  ])(
    "shows the page's code for $fn, $shows, except the documented lines",
    ({ fn, pageKey, shows, fixes }) => {
      const expected = PAGE_CODE[pageKey].code.map((line, index) => fixes[index + 1] ?? line);
      expect(
        trimmedLines(openSorting().code(fn)),
        `sorting.c ${fn} should show ${shows}: its code (trimmed) against '${pageKey}' in sorting-algorithms.json, with lines ${Object.keys(fixes)} as the spec gives them`
      ).toEqual(expected);
    }
  );

  it('gives each shown line of the two recursive sorts its own source line', () => {
    const source = readFileSync(new URL('./sorting.c', import.meta.url), 'utf8').split(/\r?\n/);
    ['run_merge_sort', 'run_quicksort'].forEach((fn) => {
      const op = session.visual.operations.find((o) => o.function === fn);
      expect(
        op?.lines.map((line) => source[line - 1]),
        `sorting.c ${fn}: the source text at each of its lines [${op?.lines}] should be its code`
      ).toEqual(op?.code.split('\n'));
    });
  });
});

describe('sorting.c sorts', () => {
  const CASES = SORTS.flatMap(({ fn }) => INPUTS.map((input) => ({ fn, ...input })));

  const build = (data: number[], what: string) => {
    session.restore(empty);
    data.forEach((value) => {
      expect(session.apply('append', value), `${what}: append(${value})`).toEqual({
        returned: true,
      });
    });
  };

  it.each(CASES)('$fn sorts $name, and every bar keeps its id and value', ({ fn, name, data }) => {
    const expected = [...data].sort((a, b) => a - b);
    const what = `sorting.c ${fn} on ${name} [${data}]`;

    build(data, what);
    const run = session.call(fn);
    expect(run.end, `${what}: call(${fn}) returned`).toEqual({ returned: true });
    expect(run.array, `${what}: run.array sorted`).toEqual(expected);
    expect(session.array(), `${what}: session.array() sorted`).toEqual(expected);

    const steps = openSorting().run(fn, data);
    steps.forEach(({ line, bars }, index) => {
      expect(
        barProblems(bars, data),
        `${what}, step ${index + 1} (line ${line}): problems with the bars`
      ).toEqual([]);
    });

    const isUndrawn = data.length === 0 || (fn === 'run_merge_sort' && data.length < 2);
    if (!isUndrawn) {
      expect(
        steps
          .at(-1)
          ?.bars.map(({ value, row, tone, label, faded }) => ({ value, row, tone, label, faded })),
        `${what}: the last step shows the sorted values, plain, in the top row`
      ).toEqual(
        expected.map((value) => ({
          value,
          row: 'top',
          tone: 'plain',
          label: 'plain',
          faded: false,
        }))
      );
    }
  });

  it.each(CASES)('$fn leaves nothing allocated on $name', ({ fn, name, data }) => {
    const what = `sorting.c ${fn} on ${name} [${data}]`;
    build(data, what);
    const before = session.snapshot().allocations;
    expect(session.apply(fn), `${what}: apply(${fn}) returned`).toEqual({ returned: true });
    expect(
      session.snapshot().allocations,
      `${what}: the live allocations [address, size] after the sort should be those before it`
    ).toEqual(before);
  });
});

describe('sorting.c on arrays as long as the longest the page is recorded with', () => {
  const LENGTH = 30;
  const LONG: { name: string; data: number[] }[] = [
    { name: 'sorted', data: Array.from({ length: LENGTH }, (_, i) => i) },
    { name: 'reversed', data: Array.from({ length: LENGTH }, (_, i) => LENGTH - i) },
    { name: 'all the same', data: Array.from({ length: LENGTH }, () => 5) },
  ];
  const CASES = (['run_merge_sort', 'run_quicksort'] as const).flatMap((fn) =>
    LONG.map((input) => ({ fn, ...input }))
  );

  it.each(CASES)(`$fn records ${LENGTH} values, $name`, ({ fn, name, data }) => {
    const what = `sorting.c ${fn} on ${LENGTH} values, ${name}`;
    expect(openSorting().isTooLong(fn, data), `${what}: too long to record`).toBe(false);
    expect(
      openSorting()
        .run(fn, data)
        .at(-1)
        ?.bars.map((bar) => bar.value),
      `${what}: values in the last step`
    ).toEqual([...data].sort((a, b) => a - b));
  });
});

describe('a stop without a variable it should have', () => {
  it.each<{ fn: SortingOperation; variable: string }>([
    { fn: 'selection_sort', variable: 'i' },
    { fn: 'run_merge_sort', variable: 'high' },
    { fn: 'run_quicksort', variable: 'hi' },
  ])('$fn without $variable throws, naming it', ({ fn, variable }) => {
    session.restore(empty);
    [20, 10, 30].forEach((value) => session.apply('append', value));
    const run = session.call(fn);
    const operation = session.visual.operations.find((o) => o.function === fn)!;
    const steps = run.steps.map((step) => ({
      ...step,
      variables: Object.fromEntries(
        Object.entries(step.variables).filter(([name]) => name !== variable)
      ),
    }));
    expect(
      () => sortSteps({ ...run, steps }, operation),
      `sortSteps on ${fn}'s run on [20, 10, 30] with ${variable} taken out of every step should throw an error naming ${variable}`
    ).toThrow(new RegExp(`\\b${variable}\\b`));
  });
});
