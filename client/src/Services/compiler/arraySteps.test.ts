import { beforeAll, describe, expect, it } from 'vitest';
import linkedList from '../../visualiser-src/linked-list-visualiser/c/linked_list.c?session';
import { compileSession } from '../debugger/wasm/instrumenter';
import { openSession, type Session, type SessionSnapshot } from '../debugger/wasm/session';
import { CLANG_TIMEOUT } from '../debugger/wasm/__tests__/recordingTestKit';
import { arraySteps, type ArrayStep, type BarTone } from './arraySteps';

// General arraySteps(run, operation) rules on real compiled C programs
// (docs/structs-compiler.md, section 22).

const ARRAY_OPS_C = `#include <stdlib.h>
//@structs array(struct array, data: data, size: size)
//@structs start(create_array)
//@structs op(append, "Append", value: int, array: root)
//@structs op(swap_pair, "Swap pair", arr: data, n: size, i: int, j: int)
//@structs op(two_swaps, "Two swaps", arr: data, n: size)
//@structs op(overwrite_one, "Overwrite", arr: data, n: size, idx: int, val: int)
//@structs op(scan_compare, "Scan", arr: data, n: size)
//@structs op(crash_after_write, "Crash", arr: data, n: size)

struct array {
    int *data;
    int size;
    int capacity;
};

struct array *create_array(void) {
    struct array *a = malloc(sizeof(struct array));
    a->data = NULL;
    a->size = 0;
    a->capacity = 0;
    return a;
}

static void swap_ints(int *a, int *b) {
    int tmp = *a;
    *a = *b;
    *b = tmp;
}

void append(int value, struct array *array) {
    if (array->size == array->capacity) {
        int next = array->capacity == 0 ? 4 : array->capacity * 2;
        int *buf = malloc((size_t)next * sizeof(int));
        for (int i = 0; i < array->size; i++) buf[i] = array->data[i];
        free(array->data);
        array->data = buf;
        array->capacity = next;
    }
    array->data[array->size++] = value;
}

void swap_pair(int arr[], int n, int i, int j) {
    int unused = n;
    (void)unused;
    swap_ints(&arr[i], &arr[j]);
}

void two_swaps(int arr[], int n) {
    if (n >= 3) {
        swap_ints(&arr[0], &arr[1]);
        swap_ints(&arr[1], &arr[2]);
    }
}

void overwrite_one(int arr[], int n, int idx, int val) {
    if (idx >= 0 && idx < n) {
        arr[idx] = val;
    }
}

int scan_compare(int arr[], int n) {
    int hits = 0;
    for (int i = 0; i < n - 1; i++) {
        if (arr[i] > arr[i + 1]) {
            hits++;
        }
    }
    return hits;
}

void crash_after_write(int arr[], int n) {
    if (n > 0) {
        arr[0] = 99;
    }
    int *p = NULL;
    *p = 1;
}
`;

let session: Session;
let empty: SessionSnapshot;

const opOf = (name: string) => {
  const op = session.visual.operations.find((o) => o.function === name);
  if (!op) throw new Error(`array_ops.c has no operation ${name}`);
  return op;
};

const runSteps = (values: number[], fn: string, ...args: number[]) => {
  session.restore(empty);
  values.forEach((v) => {
    const end = session.apply('append', v);
    expect(end, `append(${v}) while building [${values}]`).toEqual({ returned: true });
  });
  const run = session.call(fn, ...args);
  return { run, steps: arraySteps(run, opOf(fn)) };
};

const bar = (id: number, value: number, slot: number, tone: BarTone = 'plain') => ({
  id,
  value,
  slot,
  tone,
});

const step = (line: number, bars: ArrayStep['bars']): ArrayStep => ({ line, bars });

beforeAll(async () => {
  const compiled = await compileSession('array_ops.c', ARRAY_OPS_C);
  if (!compiled.ok) throw new Error(`array_ops.c failed to compile: ${compiled.errors}`);
  session = openSession(compiled.wasm);
  empty = session.snapshot();
}, CLANG_TIMEOUT);

describe('arraySteps: general rules', () => {
  it('swaps two elements, preserves bar ids, highlights accent, and rests plain on the last emitted line', () => {
    const { run, steps } = runSteps([10, 20, 30], 'swap_pair', 0, 2);
    expect(run.end, 'swap_pair(0, 2) on [10, 20, 30]: returned').toEqual({ returned: true });
    expect(
      steps,
      'swap_pair(0, 2) on [10, 20, 30]: skips non-array lines 2-3, swaps bar ids 0 and 2 on line 4 in accent, then rests plain on line 4 (no return line)'
    ).toEqual([
      step(4, [bar(2, 30, 0, 'accent'), bar(1, 20, 1, 'plain'), bar(0, 10, 2, 'accent')]),
      step(4, [bar(2, 30, 0, 'plain'), bar(1, 20, 1, 'plain'), bar(0, 10, 2, 'plain')]),
    ]);
  });

  it('tracks bar ids across consecutive swaps', () => {
    const { steps } = runSteps([10, 20, 30], 'two_swaps');
    expect(
      steps,
      'two_swaps() on [10, 20, 30]: swaps (0,1) on line 3 then (1,2) on line 4, moving id 0 from slot 0 -> 1 -> 2'
    ).toEqual([
      step(3, [bar(1, 20, 0, 'accent'), bar(0, 10, 1, 'accent'), bar(2, 30, 2, 'plain')]),
      step(4, [bar(1, 20, 0, 'plain'), bar(2, 30, 1, 'accent'), bar(0, 10, 2, 'accent')]),
      step(4, [bar(1, 20, 0, 'plain'), bar(2, 30, 1, 'plain'), bar(0, 10, 2, 'plain')]),
    ]);
  });

  it('handles a non-swap overwrite by updating value, keeping bar ids, and highlighting accent', () => {
    const { steps } = runSteps([10, 20, 30], 'overwrite_one', 1, 99);
    expect(
      steps,
      'overwrite_one(1, 99) on [10, 20, 30]: updates slot 1 to 99 keeping id 1, highlights slot 1 accent on line 3, then rests plain on line 3'
    ).toEqual([
      step(3, [bar(0, 10, 0, 'plain'), bar(1, 99, 1, 'accent'), bar(2, 30, 2, 'plain')]),
      step(3, [bar(0, 10, 0, 'plain'), bar(1, 99, 1, 'plain'), bar(2, 30, 2, 'plain')]),
    ]);
  });

  it('highlights read-only comparisons in compare, skips non-reading lines, and rests on the return line', () => {
    const { steps } = runSteps([30, 10, 20], 'scan_compare');
    expect(
      steps,
      'scan_compare() on [30, 10, 20]: emits compare on line 4 for (0,1) and (1,2), skips lines 2/3/5, and puts final resting plain step on line 8 (`return hits;`)'
    ).toEqual([
      step(4, [bar(0, 30, 0, 'compare'), bar(1, 10, 1, 'compare'), bar(2, 20, 2, 'plain')]),
      step(4, [bar(0, 30, 0, 'plain'), bar(1, 10, 1, 'compare'), bar(2, 20, 2, 'compare')]),
      step(8, [bar(0, 30, 0, 'plain'), bar(1, 10, 1, 'plain'), bar(2, 20, 2, 'plain')]),
    ]);
  });

  it('returns [] for an empty array, a crashed run, or a non-array session', () => {
    expect(
      runSteps([], 'scan_compare').steps,
      'scan_compare() on []: arraySteps returns []'
    ).toEqual([]);

    const crashed = runSteps([10, 20], 'crash_after_write');
    expect('crashed' in crashed.run.end, 'crash_after_write() on [10, 20]: crashed').toBe(true);
    expect(crashed.steps, 'crash_after_write() on [10, 20]: arraySteps returns []').toEqual([]);

    const listSession = openSession(linkedList);
    listSession.apply('append', 10);
    const listRun = listSession.call('search', 10);
    const listOp = listSession.visual.operations.find((o) => o.function === 'search')!;
    expect(
      arraySteps(listRun, listOp),
      'linked_list.c search(10) (no step.array): arraySteps returns []'
    ).toEqual([]);
  });
});
