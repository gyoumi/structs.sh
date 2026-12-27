import type { PageSort } from './sortStage';

// Plain versions of the page's five sorts that only count what they do: how
// many steps section 25 of docs/structs-compiler.md gives each line, and the
// counts of section 24. Written from the algorithms, not from sorting.c's runs,
// so sorting.c's steps can be checked against them on any array.

export type SortTally = {
  /** How many steps are on each line that has any. */
  lines: Record<number, number>;
  counts: Record<string, number>;
};

const swap = (a: number[], i: number, j: number) => {
  [a[i], a[j]] = [a[j], a[i]];
};

const withoutZeros = (lines: Record<number, number>) =>
  Object.fromEntries(Object.entries(lines).filter(([, count]) => count > 0));

const bubble = (a: number[]): SortTally => {
  let [passes, swaps, compared] = [0, 0, 0];
  let isDone = false;
  while (!isDone && passes < a.length - 1) {
    const before = swaps;
    for (let j = 1; j < a.length - passes; j += 1) {
      compared += 1;
      if (a[j - 1] > a[j]) {
        swap(a, j - 1, j);
        swaps += 1;
      }
    }
    passes += 1;
    isDone = swaps === before;
  }
  // It ends at rest on the break, or on its last swap when the passes run out.
  return {
    lines: { 5: compared, 6: swaps + (isDone ? 0 : 1), 11: isDone ? 1 : 0 },
    counts: { passes, swaps },
  };
};

const insertion = (a: number[]): SortTally => {
  let [comparisons, swaps] = [0, 0];
  for (let i = 1; i < a.length; i += 1) {
    const passed = a.slice(0, i).filter((value) => value > a[i]).length;
    swaps += passed;
    // One more comparison finds the value it stops at, unless it reaches the front.
    comparisons += passed === i ? passed : passed + 1;
  }
  const placed = a.length - 1;
  return {
    lines: { 3: 1 + placed + 1, 4: placed, 6: comparisons, 7: comparisons - swaps, 8: swaps },
    counts: { comparisons },
  };
};

const selection = (a: number[]): SortTally => {
  let [smaller, swaps] = [0, 0];
  const rounds = a.length - 1;
  for (let i = 0; i < rounds; i += 1) {
    let least = i;
    for (let j = i + 1; j < a.length; j += 1) {
      if (a[j] < a[least]) {
        least = j;
        smaller += 1;
      }
    }
    if (least !== i) swaps += 1;
    swap(a, i, least);
  }
  return {
    lines: { 2: rounds + 1, 3: rounds, 5: (a.length * rounds) / 2, 6: smaller, 8: swaps },
    counts: {},
  };
};

const merge = (a: number[]): SortTally => {
  const lines: Record<number, number> = { 10: 0, 13: 0, 14: 0, 16: 0, 19: 0, 20: 0, 24: 0 };
  const sorted = (values: number[]): number[] => {
    if (values.length < 2) return values;
    const half = Math.ceil(values.length / 2);
    const [left, right] = [sorted(values.slice(0, half)), sorted(values.slice(half))];
    const merged: number[] = [];
    while (left.length > 0 && right.length > 0) {
      const isLeft = left[0] <= right[0];
      merged.push((isLeft ? left : right).shift()!);
      lines[isLeft ? 14 : 16] += 1;
      lines[13] += 1;
    }
    lines[19] += left.length;
    lines[20] += right.length;
    lines[10] += 1;
    lines[24] += values.length;
    return [...merged, ...left, ...right];
  };
  sorted(a);
  return { lines, counts: { comparisons: lines[13] } };
};

const quick = (a: number[]): SortTally => {
  const lines: Record<number, number> = { 14: 0, 15: 0, 17: 0, 20: 0 };
  let [partitions, comparisons] = [0, 0];
  const sort = (lo: number, hi: number) => {
    if (lo >= hi) return;
    partitions += 1;
    const pivot = a[lo];
    let [i, j] = [lo + 1, hi];
    let hasMet = false;
    while (!hasMet) {
      const [iWas, jWas] = [i, j];
      while (i < j && a[i] <= pivot) i += 1;
      while (i < j && a[j] > pivot) j -= 1;
      // Each scan compares every value it moves past, and the one it stops at.
      const [moved, back] = [i - iWas, jWas - j];
      comparisons += moved + 1 + back + 1;
      lines[14] += 2 * moved + 1;
      lines[15] += 2 * back + 1;
      hasMet = i === j;
      if (!hasMet) {
        swap(a, i, j);
        lines[17] += 1;
      }
    }
    const place = a[i] < pivot ? i : i - 1;
    if (place !== lo) lines[20] += 1;
    swap(a, lo, place);
    sort(lo, place - 1);
    sort(place + 1, hi);
  };
  sort(0, a.length - 1);
  // Line 19 has a comparison, and then j being set, for each partition.
  const each = Object.fromEntries([5, 6, 7, 11, 12, 16, 21].map((line) => [line, partitions]));
  return {
    lines: { ...lines, ...each, 4: 1, 19: 2 * partitions },
    counts: { comparisons: comparisons + partitions },
  };
};

const TALLIES: Record<PageSort, (values: number[]) => SortTally> = {
  bubble,
  insertion,
  selection,
  merge,
  quick,
};

/** What `sort` should do on `data`, which has at least two values. */
export const tallyOf = (sort: PageSort, data: number[]): SortTally => {
  const { lines, counts } = TALLIES[sort]([...data]);
  return { lines: withoutZeros(lines), counts };
};
