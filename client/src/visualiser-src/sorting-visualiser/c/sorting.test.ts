import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  openSession,
  type Session,
  type SessionSnapshot,
} from '../../../Services/debugger/wasm/session';
import sorting from './sorting.c?session';
import { openSorting, type SortingOperation } from './sortingProgram';

// The real sorting.c compiled via `?session` and run through openSorting()
// (step 8a in docs/structs-compiler.md).

const fixture = (path: string) => new URL(`../../../../../e2e/fixtures/${path}`, import.meta.url);

const PAGE_CODE: Record<string, { code: string[] }> = JSON.parse(
  readFileSync(fixture('visualiser-code/sorting-algorithms.json'), 'utf8')
).operations;

const SORTS: { fn: SortingOperation; pageKey: string }[] = [
  { fn: 'bubble_sort', pageKey: 'bubble' },
  { fn: 'insertionSort', pageKey: 'insertion' },
  { fn: 'selection_sort', pageKey: 'selection' },
];

const INPUTS: { name: string; data: number[] }[] = [
  { name: 'empty', data: [] },
  { name: 'single', data: [42] },
  { name: 'sorted', data: [10, 20, 30, 40] },
  { name: 'reversed', data: [50, 40, 30, 20, 10] },
  { name: 'repeats', data: [30, 10, 30, 20, 10, 20] },
  { name: 'zeros and 99', data: [99, 0, 50, 0, 99, 1] },
  { name: 'negative values', data: [-5, 10, -20, 0, -5, 3] },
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
    SORTS.forEach(({ fn }) => {
      const op = session.visual.operations.find((o) => o.function === fn);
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
});

describe('sorting.c iterative sorts', () => {
  const CASES = SORTS.flatMap(({ fn }) => INPUTS.map((input) => ({ fn, ...input })));

  it.each(CASES)(
    '$fn sorts $name and preserves bar ids as a permutation of 0..n-1',
    ({ fn, name, data }) => {
      const expected = [...data].sort((a, b) => a - b);
      const what = `sorting.c ${fn} on ${name} [${data}]`;

      session.restore(empty);
      data.forEach((value) => {
        expect(session.apply('append', value), `${what}: append(${value})`).toEqual({
          returned: true,
        });
      });
      const run = session.call(fn);
      expect(run.end, `${what}: call(${fn}) returned`).toEqual({ returned: true });
      expect(run.array, `${what}: run.array sorted`).toEqual(expected);
      expect(session.array(), `${what}: session.array() sorted`).toEqual(expected);

      const steps = openSorting().run(fn, data);
      const allIds = Array.from({ length: data.length }, (_, i) => i);
      steps.forEach((step, index) => {
        expect(
          step.bars.map((b) => b.slot),
          `${what}, step ${index + 1} (line ${step.line}): bar slots are 0..n-1`
        ).toEqual(allIds);
        expect(
          step.bars.map((b) => b.id).sort((a, b) => a - b),
          `${what}, step ${index + 1} (line ${step.line}): bar ids are a permutation of 0..n-1`
        ).toEqual(allIds);
        expect(
          step.bars.map((b) => data[b.id]),
          `${what}, step ${index + 1} (line ${step.line}): each bar id keeps its starting value`
        ).toEqual(step.bars.map((b) => b.value));
      });

      if (data.length > 0) {
        const last = steps.at(-1);
        expect(
          last?.bars.map((b) => b.value),
          `${what}: final step values are sorted`
        ).toEqual(expected);
        expect(
          last?.bars.map((b) => b.tone),
          `${what}: final step bars are all plain`
        ).toEqual(data.map(() => 'plain'));
      }
    }
  );
});
