import { beforeAll, describe, expect, it } from 'vitest';
import linkedList from '../../../visualiser-src/linked-list-visualiser/c/linked_list.c?session';
import { compileSession } from './instrumenter';
import { NULL_DEREFERENCE_MESSAGE } from './run';
import { openSession, type OperationRun, type Session } from './session';
import { readVisualSection } from './visualSection';
import { CLANG_TIMEOUT } from './__tests__/recordingTestKit';

// openSession, readVisualSection and recorder support for `//@structs array(...)`
// and `data`/`size` parameters (step 8a in docs/structs-compiler.md).

const ARRAY_C = `#include <stdlib.h>
//@structs array(struct array, data: data, size: size)
//@structs start(create_array)
//@structs op(append, "Append", value: int, array: root)
//@structs op(swap_ends, "Swap ends", arr: data, arr_size: size)
//@structs op(read_pair, "Read pair", arr: data, arr_size: size, first: int, second: int)
//@structs op(set_at, "Set at", arr: data, arr_size: size, index: int, value: int)
//@structs op(mess, "Mess", arr: data, arr_size: size, how: int)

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

void append(int value, struct array *array) {
    if (array->size == array->capacity) {
        int next = array->capacity == 0 ? 4 : array->capacity * 2;
        int *buf = malloc((size_t)next * sizeof(int));
        for (int i = 0; i < array->size; i++) {
            buf[i] = array->data[i];
        }
        free(array->data);
        array->data = buf;
        array->capacity = next;
    }
    array->data[array->size] = value;
    array->size++;
}

void swap_ends(int arr[], int arr_size) {
    int keep = arr_size;
    int also_keep = keep + 1;
    if (arr_size >= 2) {
        int tmp = arr[0];
        arr[0] = arr[arr_size - 1];
        arr[arr_size - 1] = tmp;
    }
    (void)also_keep;
}

int read_pair(int arr[], int arr_size, int first, int second) {
    int dummy = arr_size;
    int ok = (arr[first] > 0) && (arr[second] > 0) && (arr[first] > 0);
    return dummy + ok;
}

void set_at(int arr[], int arr_size, int index, int value) {
    if (index >= 0 && index < arr_size) {
        arr[index] = value;
    }
}

void mess(int arr[], int arr_size, int how) {
    if (arr_size > 0) {
        arr[0] = 999;
    }
    if (how == 0) {
        int *p = NULL;
        *p = 1;
    } else if (how == 1) {
        int k = 0;
        while (1) {
            k++;
        }
    }
}
`;

let arrayWasm: Uint8Array<ArrayBuffer>;

const describeRun = (run: OperationRun) =>
  `${run.steps.map((s) => `${s.function}:${s.line}`).join(' ') || 'no steps'} → ${JSON.stringify(run.end)}`;

const compile = async (name: string, source: string) => {
  const result = await compileSession(name, source);
  if (!result.ok) throw new Error(`${name} didn't compile with compileSession: ${result.errors}`);
  return result.wasm;
};

const sessionWith = (values: number[], limits?: Parameters<typeof openSession>[1]) => {
  const session = openSession(arrayWasm, limits);
  values.forEach((value) => {
    const end = session.apply('append', value);
    expect(end, `session_array.c: apply append(${value}) while building [${values}]`).toEqual({
      returned: true,
    });
  });
  return session;
};

const afterwards = (session: Session) => ({
  values: session.array(),
  read: session.call('read_pair', 2, 0),
  swap: session.call('swap_ends'),
  afterSwap: session.array(),
});

let reference: ReturnType<typeof afterwards>;

beforeAll(async () => {
  arrayWasm = await compile('session_array.c', ARRAY_C);
  reference = afterwards(sessionWith([10, 20, 30]));
}, CLANG_TIMEOUT);

describe('readVisualSection for an array session', () => {
  it('reads visual.array, op.params and op.rootAt', async () => {
    const section = readVisualSection(await WebAssembly.compile(arrayWasm));
    expect(section?.array, 'session_array.c: visual.array').toEqual({
      struct: 'struct array',
      data: 'data',
      size: 'size',
      state: null,
    });
    expect(
      section?.operations.map((op) => ({
        function: op.function,
        params: op.params,
        rootAt: op.rootAt,
        args: op.arguments.map((a) => a.name),
      })),
      'session_array.c: each operation’s params, rootAt (null when data/size-only) and user arguments'
    ).toEqual([
      { function: 'append', params: ['int', 'root'], rootAt: 1, args: ['value'] },
      { function: 'swap_ends', params: ['data', 'size'], rootAt: null, args: [] },
      {
        function: 'read_pair',
        params: ['data', 'size', 'int', 'int'],
        rootAt: null,
        args: ['first', 'second'],
      },
      {
        function: 'set_at',
        params: ['data', 'size', 'int', 'int'],
        rootAt: null,
        args: ['index', 'value'],
      },
      { function: 'mess', params: ['data', 'size', 'int'], rootAt: null, args: ['how'] },
    ]);
  });
});

describe('openSession with array: snapshots, values, reads and params', () => {
  it('leaves session.array(), run.array and step.array absent on a non-array session', () => {
    const session = openSession(linkedList);
    expect(session.array(), 'linked_list.c (no array annotation): session.array()').toBeNull();
    const run = session.call('append', 10);
    expect(run.array, 'linked_list.c append(10): run.array').toBeUndefined();
    expect(
      run.steps.every((step) => step.array === undefined),
      'linked_list.c append(10): no step has step.array'
    ).toBe(true);
  });

  it('starts empty, passes NULL and 0 for data/size, and grows via append', () => {
    const session = openSession(arrayWasm);
    expect(session.array(), 'session_array.c just opened: session.array()').toEqual([]);

    const onEmpty = session.call('swap_ends');
    expect(onEmpty.end, `swap_ends() on []: end (${describeRun(onEmpty)})`).toEqual({
      returned: true,
    });
    expect(onEmpty.array, 'swap_ends() on []: run.array').toEqual([]);
    expect(onEmpty.steps[0]?.variables.arr?.value, 'swap_ends() on []: arr parameter').toBe('0x0');
    expect(
      onEmpty.steps[0]?.variables.arr_size?.value,
      'swap_ends() on []: arr_size parameter'
    ).toBe(0);
    expect(onEmpty.steps[0]?.array, 'swap_ends() on []: step.array on first step').toEqual({
      addr: '0x0',
      values: [],
      reads: [],
    });

    const add10 = session.call('append', 10);
    expect(add10.array, 'append(10) on []: run.array after call').toEqual([10]);
    expect(session.array(), 'after append(10): session.array()').toEqual([10]);

    const add20 = session.call('append', 20);
    expect(add20.array, 'append(20) on [10]: run.array after call').toEqual([10, 20]);
    expect(session.array(), 'after append(20): session.array()').toEqual([10, 20]);
  });

  it('reuses step.array.values across unchanged steps and records distinct element reads per statement', () => {
    const session = sessionWith([10, 20, 30]);
    const swap = session.call('swap_ends');
    expect(swap.end, `swap_ends() on [10, 20, 30] (${describeRun(swap)})`).toEqual({
      returned: true,
    });
    expect(swap.array, 'swap_ends() on [10, 20, 30]: run.array').toEqual([30, 20, 10]);
    expect(
      swap.steps.every((step) => step.array !== undefined),
      'swap_ends() on [10, 20, 30]: every step has step.array'
    ).toBe(true);
    expect(
      swap.steps[0].array?.values,
      'swap_ends() step 1 (before any mutation): step.array.values'
    ).toEqual([10, 20, 30]);
    expect(
      swap.steps[1].array?.values,
      'swap_ends() step 2 (array unchanged): reuses the exact same values array reference as step 1'
    ).toBe(swap.steps[0].array?.values);
    expect(
      swap.steps.at(-1)?.array?.values,
      'swap_ends() final step (after writes): new array reference with updated values'
    ).not.toBe(swap.steps[0].array?.values);

    const read = session.call('read_pair', 2, 0);
    expect(read.end, `read_pair(2, 0) on [30, 20, 10] (${describeRun(read)})`).toEqual({
      returned: true,
    });
    const pairStep = read.steps.find((s) => (s.array?.reads.length ?? 0) > 0);
    expect(
      pairStep?.array?.reads,
      'read_pair(2, 0): statement `(arr[2] > 0) && (arr[0] > 0) && (arr[2] > 0)` records [2, 0] in order first read, deduplicated'
    ).toEqual([2, 0]);
    expect(
      pairStep?.reads,
      'read_pair(2, 0): step.reads still lists the data allocation start address only once'
    ).toEqual([pairStep?.array?.addr]);

    const write = session.call('set_at', 1, 77);
    const setAtWriteLine =
      ARRAY_C.split('\n').findIndex((line) => line.includes('arr[index] = value;')) + 1;
    const writeStep = write.steps.find((s) => s.line === setAtWriteLine);
    expect(
      writeStep?.array?.reads,
      `set_at(1, 77) on line ${setAtWriteLine} (\`arr[index] = value;\`): writing an element records no array reads`
    ).toEqual([]);
    expect(write.array, 'set_at(1, 77) on [30, 20, 10]: run.array').toEqual([30, 77, 10]);
  });
});

describe('openSession with array: snapshot, restore, apply and rollback', () => {
  it('restores snapshots and matches apply() identically', () => {
    const session = sessionWith([10, 20, 30]);
    const saved = session.snapshot();
    session.call('set_at', 0, 55);
    session.call('append', 40);
    expect(session.array(), 'after mutating [10, 20, 30] before restore').toEqual([55, 20, 30, 40]);

    session.restore(saved);
    expect(afterwards(session), 'after restoring snapshot of [10, 20, 30]').toEqual(reference);

    const viaCalls = openSession(arrayWasm);
    [10, 20, 30].forEach((v) => viaCalls.call('append', v));
    expect(
      afterwards(viaCalls),
      'session built by call(append) vs session built by apply(append)'
    ).toEqual(reference);
  });

  const STOPS = [
    { stop: 'NULL dereference', limits: {}, how: 0, end: { crashed: NULL_DEREFERENCE_MESSAGE } },
    {
      stop: 'statement limit',
      limits: { statementLimit: 300 },
      how: 1,
      end: { stepLimit: 300 },
    },
  ];
  it.each((['call', 'apply'] as const).flatMap((way) => STOPS.map((s) => ({ way, ...s }))))(
    'rolls back array state on $stop via $way',
    ({ way, stop, limits, how, end }) => {
      const what = `session_array.c [10, 20, 30], ${way}('mess', ${how}) hitting ${stop} after overwriting arr[0]`;
      const session = sessionWith([10, 20, 30], limits);
      const ended = way === 'call' ? session.call('mess', how).end : session.apply('mess', how);
      expect(ended, `${what}: how it ended`).toEqual(end);
      expect(session.array(), `${what}: session.array() restored`).toEqual([10, 20, 30]);
      expect(afterwards(session), `${what}: subsequent recordings match reference`).toEqual(
        reference
      );
    }
  );
});

describe('openSession with array: validation errors', () => {
  const programWith = (structBody: string, extraOp = '') => `#include <stdlib.h>
//@structs array(struct bad, data: data, size: size)
//@structs start(make_bad)
${extraOp}
struct bad { ${structBody} };
struct bad *make_bad(void) {
    struct bad *b = malloc(sizeof(struct bad));
    b->size = 0;
    return b;
}
void touch(int arr[], int n, int extra) { (void)arr; (void)n; (void)extra; }
`;

  it.each([
    {
      what: 'data is an int rather than a pointer',
      source: programWith('int data; int size;'),
      pattern: /data/i,
    },
    {
      what: 'data is a pointer to double rather than an integer type',
      source: programWith('double *data; int size;'),
      pattern: /data/i,
    },
    {
      what: 'size is a double rather than an integer type',
      source: programWith('int *data; double size;'),
      pattern: /size/i,
    },
    {
      what: 'an op export takes 3 parameters while its annotation declares data and size (2)',
      source: programWith(
        'int *data; int size;',
        '//@structs op(touch, "Touch", arr: data, n: size)'
      ),
      pattern: /touch/,
    },
  ])(
    'fails when $what',
    async ({ what, source, pattern }) => {
      const wasm = await compile('bad_array.c', source);
      expect(() => openSession(wasm), `bad_array.c where ${what}: openSession throws`).toThrow(
        pattern
      );
    },
    CLANG_TIMEOUT
  );
});
