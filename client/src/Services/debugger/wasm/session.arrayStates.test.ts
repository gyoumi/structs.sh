import { beforeAll, describe, expect, it } from 'vitest';
import {
  applyAll,
  compile,
  describeRun,
  lineWith,
  stepOn,
  tableProgram,
} from './__tests__/stateArrayTestKit';
import { CLANG_TIMEOUT } from './__tests__/recordingTestKit';
import { openSession, type OperationRun, type Session } from './session';
import { readVisualSection } from './visualSection';

// `step.array.states` and `run.arrayStates`, which the optional `state` part of `//@structs array(...)` adds
// (step 10a, section 27 of docs/structs-compiler.md). Each program is the same table of int keys and a second array
// of flags, whose element type differs.

/** How each program declares its flags, whether they can be below zero, and a flag that only fits that type. */
const KINDS = [
  {
    name: 'an enum, through a typedef of a typedef and volatile',
    element: 'volatile Flag',
    declares: 'typedef enum { OFF, ON, GONE } State; typedef State Flag;',
    flag: 2,
  },
  { name: 'an enum with no typedef', element: 'enum state', declares: 'enum state { OFF, ON };' },
  { name: 'char', element: 'char', flag: 100 },
  { name: 'bool', element: 'bool', declares: '#include <stdbool.h>' },
  { name: 'signed char, a quarter of a key’s size', element: 'signed char', flag: -100 },
  { name: 'unsigned char', element: 'unsigned char', flag: 200 },
  { name: 'short', element: 'short', flag: -30_000 },
  { name: 'long long, twice a key’s size', element: 'long long', flag: -5 },
].map((kind) => ({ flag: 1, ...kind }));

const ENUM = KINDS[0];
const CHAR = KINDS[4];

const programs = new Map<string, Uint8Array<ArrayBuffer>>();
let withoutState: Uint8Array<ArrayBuffer>;

const wasmOf = ({ name }: { name: string }) => {
  const wasm = programs.get(name);
  if (!wasm) throw new Error(`test setup: the program whose flags are ${name} isn't compiled`);
  return wasm;
};

/** Three buckets: keys 10, 20 and 30, and flags 1, 0 and `flag`. */
const fill = (session: Session, flag: number) => {
  applyAll(session, [
    ['allocate', 3],
    ['put', 0, 10, 1],
    ['put', 1, 20, 0],
    ['put', 2, 30, flag],
  ]);
  return session;
};
const filled = (kind: { name: string; flag: number }) => fill(openSession(wasmOf(kind)), kind.flag);

const SOURCE = tableProgram(ENUM);
const LINE = {
  beforeKey: lineWith(SOURCE, 'int before = at;'),
  key: lineWith(SOURCE, 't->keys[at] = key;'),
  between: lineWith(SOURCE, 'int between = before;'),
  flag: lineWith(SOURCE, 't->flags[at] = flag;'),
  afterFlag: lineWith(SOURCE, 'int after = between;'),
  readFlag: lineWith(SOURCE, 'int flag = t->flags[at] == 1;'),
  readKey: lineWith(SOURCE, 'int key = t->keys[at];'),
  readBoth: lineWith(SOURCE, 'int both ='),
};

beforeAll(async () => {
  const compiled = await Promise.all(
    KINDS.map((kind, i) => compile(`table_${i}.c`, tableProgram(kind)))
  );
  KINDS.forEach(({ name }, i) => programs.set(name, compiled[i]));
  withoutState = await compile('table_without.c', tableProgram({ ...ENUM, annotated: false }));
}, 2 * CLANG_TIMEOUT);

describe('an array with a state', () => {
  it('has the state’s field in visual.array', async () => {
    const section = readVisualSection(await WebAssembly.compile(wasmOf(ENUM)));
    expect(
      section?.array,
      'array(struct table, state: flags, data: keys, size: size): visual.array'
    ).toEqual({ struct: 'struct table', data: 'keys', size: 'size', state: 'flags' });
  });

  it.each(KINDS)('reads flags that are $name', (kind) => {
    const run = filled(kind).call('look', 1);
    const what = `flags that are ${kind.name}, look(1) on keys [10, 20, 30] and flags [1, 0, ${kind.flag}]`;
    expect(
      run.steps.map(({ array }) => ({ values: array?.values, states: array?.states })),
      `${what}: the values and states of every step\n${describeRun(run)}`
    ).toEqual(run.steps.map(() => ({ values: [10, 20, 30], states: [1, 0, kind.flag] })));
    expect(run.steps.length, `${what}: steps`).toBeGreaterThan(2);
    expect(run.arrayStates, `${what}: run.arrayStates`).toEqual([1, 0, kind.flag]);
    expect(run.array, `${what}: run.array`).toEqual([10, 20, 30]);
  });

  it.each([ENUM, CHAR])('has the states at the start of each statement, with $name', (kind) => {
    const run = filled(kind).call('put', 1, 77, 1);
    const at = (line: number) => {
      const { array } = stepOn(run, line);
      return { values: array?.values, states: array?.states };
    };
    const [old, half, all] = [
      { values: [10, 20, 30], states: [1, 0, kind.flag] },
      { values: [10, 77, 30], states: [1, 0, kind.flag] },
      { values: [10, 77, 30], states: [1, 1, kind.flag] },
    ];
    expect(
      [LINE.key, LINE.between, LINE.flag, LINE.afterFlag].map(at),
      `put(1, 77, 1): the array on the line that sets the key, the next, the one that sets the flag and the next\n${describeRun(run)}`
    ).toEqual([old, half, half, all]);
    expect(
      { values: run.array, states: run.arrayStates },
      'put(1, 77, 1): run.array and run.arrayStates, after the call'
    ).toEqual(all);
  });

  it('restores the states with a snapshot', () => {
    const session = filled(ENUM);
    const saved = session.snapshot();
    applyAll(session, [['put', 0, 10, 2]]);
    session.restore(saved);
    expect(
      session.call('look', 0).arrayStates,
      'flags [1, 0, 2], saved, flag 0 set to 2, restored, look(0): run.arrayStates'
    ).toEqual([1, 0, 2]);
  });
});

describe('sharing states between steps', () => {
  it('gives the same arrays on every step of a call that changes neither', () => {
    const run = filled(ENUM).call('look', 1);
    const [first] = run.steps;
    expect(
      run.steps.map(({ array }) => [
        array?.values === first.array?.values,
        array?.states !== undefined && array.states === first.array?.states,
      ]),
      `look(1), which writes nothing: whether each step's values and states are the first step's own arrays\n${describeRun(run)}`
    ).toEqual(run.steps.map(() => [true, true]));
  });

  it('shares each on its own: a new key keeps the states, and a new flag keeps the values', () => {
    const run = filled(ENUM).call('put', 1, 77, 1);
    const same = (from: number, to: number) => {
      const [a, b] = [stepOn(run, from).array, stepOn(run, to).array];
      return { values: a?.values === b?.values, states: a?.states === b?.states };
    };
    expect(
      {
        nothingChanged: same(LINE.beforeKey, LINE.key),
        keyChanged: same(LINE.key, LINE.between),
        flagChanged: same(LINE.flag, LINE.afterFlag),
      },
      `put(1, 77, 1): whether values and states are the same objects before and after a line\n${describeRun(run)}`
    ).toEqual({
      nothingChanged: { values: true, states: true },
      keyChanged: { values: false, states: true },
      flagChanged: { values: true, states: false },
    });
  });
});

describe('reads with a state', () => {
  it.each([ENUM, CHAR])('has only the keys a statement read, with flags that are $name', (kind) => {
    const run = filled({ ...kind, flag: 1 }).call('look', 2);
    const reads = (line: number) => stepOn(run, line).array?.reads;
    expect(
      { flag: reads(LINE.readFlag), key: reads(LINE.readKey), both: reads(LINE.readBoth) },
      `look(2) on flags [1, 0, 1]: array.reads of flags[2], of keys[2], and of flags[0], keys[2], flags[2] and keys[0] in that order\n${describeRun(run)}`
    ).toEqual({ flag: [], key: [2], both: [2, 0] });
  });

  it.each([ENUM, CHAR])(
    'leaves out flags in the same block, right after the keys, with $name',
    (kind) => {
      const session = openSession(wasmOf(kind));
      applyAll(session, [
        ['allocate', 3],
        ['join'],
        ['put', 0, 10, 1],
        ['put', 1, 20, 0],
        ['put', 2, 30, 1],
      ]);
      const run = session.call('look', 0);
      expect(
        stepOn(run, LINE.readFlag).array,
        `keys and flags in one block, look(0): the step that reads flags[0], the first byte after keys[2]\n${describeRun(run)}`
      ).toMatchObject({ values: [10, 20, 30], states: [1, 0, 1], reads: [] });
      expect(
        stepOn(run, LINE.readKey).array?.reads,
        `keys and flags in one block, look(0): array.reads of the step that reads keys[0]\n${describeRun(run)}`
      ).toEqual([0]);
    }
  );
});

describe('states that can’t be read', () => {
  /** The array on the operation's last step, which has changed it by then, and after the call. */
  const arraysOn = (session: Session, operation: string, ...args: number[]) => {
    const run = session.call(operation, ...args);
    const array = run.steps.at(-1)?.array;
    return {
      what: `${operation}(${args.join(', ')})\n${describeRun(run)}`,
      step: { values: array?.values, states: array?.states },
      after: { values: run.array, states: run.arrayStates },
    };
  };

  it('are [] before anything is allocated', () => {
    const run = openSession(wasmOf(ENUM)).call('allocate', 2);
    expect(
      { values: run.steps[0].array?.values, states: run.steps[0].array?.states },
      `allocate(2) on a new table, whose keys and flags are NULL: its first step\n${describeRun(run)}`
    ).toEqual({ values: [], states: [] });
    expect(
      { values: run.array, states: run.arrayStates },
      'allocate(2) on a new table: run.array and run.arrayStates, once both are allocated'
    ).toEqual({ values: [0, 0], states: [0, 0] });
  });

  it('are [] when they are NULL and the keys aren’t', () => {
    const { what, step, after } = arraysOn(filled(ENUM), 'drop', 1);
    expect(step, `${what}: the step once flags is NULL`).toEqual({
      values: [10, 20, 30],
      states: [],
    });
    expect(after, `${what}: after the call`).toEqual({ values: [10, 20, 30], states: [] });
  });

  it('are still read when the keys are NULL', () => {
    const { what, step, after } = arraysOn(filled(ENUM), 'drop', 0);
    expect(step, `${what}: the step once keys is NULL`).toEqual({ values: [], states: [1, 0, 2] });
    expect(after, `${what}: after the call`).toEqual({ values: [], states: [1, 0, 2] });
  });

  it.each([ENUM, CHAR])('are [] when one is missing for the last key, with $name', (kind) => {
    const { what, step, after } = arraysOn(filled(kind), 'shorten', 2);
    expect(step, `${what}: the step with room for 2 flags and 3 keys`).toEqual({
      values: [10, 20, 30],
      states: [],
    });
    expect(after, `${what}: after the call`).toEqual({ values: [10, 20, 30], states: [] });
  });

  it.each([ENUM, CHAR])('are read when there is just room for them, with $name', (kind) => {
    const { what, step, after } = arraysOn(filled(kind), 'shorten', 3);
    expect(
      [step.values, step.states?.length, after.values, after.states?.length],
      `${what}: keys and the number of flags, with room for exactly 3 of each`
    ).toEqual([[10, 20, 30], 3, [10, 20, 30], 3]);
  });
});

describe('an array without a state', () => {
  it('has neither property, and is otherwise recorded the same', () => {
    const calls: [string, ...number[]][] = [
      ['put', 1, 77, 1],
      ['look', 1],
      ['shorten', 2],
      ['drop', 0],
    ];
    const recorded = (wasm: Uint8Array<ArrayBuffer>) => {
      const session = fill(openSession(wasm), 2);
      return calls.map(([operation, ...args]) => session.call(operation, ...args));
    };
    const [bare, stated] = [recorded(withoutState), recorded(wasmOf(ENUM))];
    expect(
      bare.map((run) => [
        'arrayStates' in run,
        run.steps.filter(({ array }) => array === undefined || 'states' in array).length,
      ]),
      'put, look, shorten and drop, annotated with no state: whether run has arrayStates, and its steps with no array or with states'
    ).toEqual(calls.map(() => [false, 0]));
    const lessStates = (run: OperationRun) => {
      const copy = structuredClone(run);
      delete copy.arrayStates;
      copy.steps.forEach(({ array }) => delete array?.states);
      return copy;
    };
    expect(
      bare,
      'put, look, shorten and drop, annotated with no state: everything recorded, against the same program’s with a state, less the states'
    ).toEqual(stated.map(lessStates));
  });
});
