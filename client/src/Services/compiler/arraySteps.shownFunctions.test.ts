import { beforeAll, describe, expect, it } from 'vitest';
import { openSession, type Session, type SessionSnapshot } from '../debugger/wasm/session';
import { type ArrayStep, arraySteps, type BarTone } from './arraySteps';
import shownFunctions from './fixtures/shown_functions.c?session';

// arraySteps on operations whose `//@structs code(...)` shows other functions
// than their own (docs/structs-compiler.md, section 23): the stops are the
// shown lines, in whichever function and call they are. Each expected step was
// worked out by hand from ./fixtures/shown_functions.c.

let session: Session;
let empty: SessionSnapshot;

beforeAll(() => {
  session = openSession(shownFunctions);
  empty = session.snapshot();
});

const operationOf = (name: string) => {
  const found = session.visual.operations.find((operation) => operation.function === name);
  if (!found) throw new Error(`shown_functions.c has no operation ${name}`);
  return found;
};

const stepsOf = (name: string, values: number[]) => {
  session.restore(empty);
  values.forEach((value) => {
    expect(
      session.apply('append', value),
      `${name}: append(${value}) while building [${values}]`
    ).toEqual({ returned: true });
  });
  const run = session.call(name);
  expect(run.end, `${name}() on [${values}]: returned`).toEqual({ returned: true });
  return arraySteps(run, operationOf(name));
};

/** `line N: id=value ...`, a bar's tone after it unless it's plain. */
const formatStep = ({ line, bars }: ArrayStep) =>
  `line ${line}: ${bars
    .map(({ id, value, tone }) => `${id}=${value}${tone === 'plain' ? '' : `[${tone}]`}`)
    .join(' ')}`;

type Drawn = [id: number, value: number, tone?: BarTone][];

const step = (line: number, bars: Drawn): ArrayStep => ({
  line,
  bars: bars.map(([id, value, tone = 'plain'], slot) => ({ id, value, slot, tone })),
});

/** Both plays written out, for a failure's message. */
const comparison = (actual: ArrayStep[], expected: ArrayStep[]) =>
  [
    'lines of the code shown, and bars as id=value',
    'expected:',
    ...expected.map(formatStep),
    'actual:',
    ...actual.map(formatStep),
  ].join('\n');

describe('arraySteps with a code annotation', () => {
  it('gives steps for a recursive function and the helper it calls, both shown', () => {
    const steps = stepsOf('run_reverse', [1, 2, 3, 4]);
    // reverse is lines 1-5 and flip 6-10, though flip comes first in the source.
    const expected = [
      step(7, [
        [0, 1, 'compare'],
        [1, 2],
        [2, 3],
        [3, 4],
      ]),
      step(8, [
        [0, 4, 'accent'],
        [1, 2],
        [2, 3],
        [3, 4],
      ]),
      step(9, [
        [0, 4],
        [1, 2],
        [2, 3],
        [3, 1, 'accent'],
      ]),
      step(7, [
        [0, 4],
        [1, 2, 'compare'],
        [2, 3],
        [3, 1],
      ]),
      step(8, [
        [0, 4],
        [1, 3, 'accent'],
        [2, 3],
        [3, 1],
      ]),
      step(9, [
        [0, 4],
        [1, 3],
        [2, 2, 'accent'],
        [3, 1],
      ]),
      step(2, [
        [0, 4],
        [1, 3],
        [2, 2],
        [3, 1],
      ]),
    ];
    expect(
      steps,
      `run_reverse on [1, 2, 3, 4], showing reverse then flip: ${comparison(steps, expected)}`
    ).toEqual(expected);
  });

  it("gives no step for reads in the operation's own function when it isn't shown", () => {
    // run_reverse reads arr[0] before reverse and arr[n - 1] after it; reverse and flip read nothing here.
    const steps = stepsOf('run_reverse', [5]);
    expect(
      steps,
      `run_reverse on [5], where only run_reverse, not shown, reads the array: ${comparison(steps, [])}`
    ).toEqual([]);
  });

  it("puts a hidden helper's changes on the shown line that called it, in every call", () => {
    const steps = stepsOf('run_sink', [30, 20, 10]);
    const expected = [
      step(3, [
        [0, 30],
        [1, 20, 'compare'],
        [2, 10, 'compare'],
      ]),
      step(4, [
        [0, 30],
        [2, 10, 'accent'],
        [1, 20, 'accent'],
      ]),
      step(3, [
        [0, 30, 'compare'],
        [2, 10, 'compare'],
        [1, 20],
      ]),
      step(4, [
        [2, 10, 'accent'],
        [0, 30, 'accent'],
        [1, 20],
      ]),
      step(2, [
        [2, 10],
        [0, 30],
        [1, 20],
      ]),
    ];
    expect(
      steps,
      `run_sink on [30, 20, 10], showing sink and not exchange: ${comparison(steps, expected)}`
    ).toEqual(expected);
  });

  it("shows a helper's changes as one step when only its caller is shown", () => {
    const steps = stepsOf('run_reverse_only', [1, 2, 3]);
    const expected = [
      step(3, [
        [2, 3, 'accent'],
        [1, 2],
        [0, 1, 'accent'],
      ]),
      step(2, [
        [2, 3],
        [1, 2],
        [0, 1],
      ]),
    ];
    expect(
      steps,
      `run_reverse_only on [1, 2, 3], showing reverse and not flip: ${comparison(steps, expected)}`
    ).toEqual(expected);
  });

  it("gives steps for the operation's own function when it's shown after a helper", () => {
    const steps = stepsOf('run_count', [2, 3]);
    // count_over is lines 1-4 and run_count 5-8.
    const expected = [
      step(6, [
        [0, 2, 'compare'],
        [1, 3],
      ]),
      step(3, [
        [0, 2, 'compare'],
        [1, 3],
      ]),
      step(3, [
        [0, 2],
        [1, 3, 'compare'],
      ]),
      step(2, [
        [0, 2],
        [1, 3],
      ]),
    ];
    expect(
      steps,
      `run_count on [2, 3], showing count_over then run_count: ${comparison(steps, expected)}`
    ).toEqual(expected);
  });

  it("draws a hidden function's write on the shown stop before it, though a closing brace came between", () => {
    const steps = stepsOf('run_write_after', [1, 2]);
    const expected = [
      step(2, [
        [0, 1, 'compare'],
        [1, 2],
      ]),
      step(3, [
        [0, 1],
        [1, 9, 'accent'],
      ]),
      step(3, [
        [0, 1],
        [1, 9],
      ]),
    ];
    expect(
      steps,
      `run_write_after on [1, 2], writing 9 after is_set returned, showing only is_set: ${comparison(steps, expected)}`
    ).toEqual(expected);
  });

  it("draws a hidden function's write on the first shown stop when none came before it", () => {
    const steps = stepsOf('run_write_before', [1, 2]);
    const expected = [
      step(2, [
        [0, 1],
        [1, 9, 'accent'],
      ]),
      step(3, [
        [0, 1],
        [1, 9],
      ]),
    ];
    expect(
      steps,
      `run_write_before on [1, 2], writing 9 before is_set, showing only is_set: ${comparison(steps, expected)}`
    ).toEqual(expected);
  });
});
