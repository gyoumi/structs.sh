import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  barProblems,
  describeDrawn,
  firstDifference,
  formatSortStep,
  stopsOf,
} from '@/test/sortStepNotation';
import {
  openSession,
  type Session,
  type SessionSnapshot,
} from '../../../Services/debugger/wasm/session';
import sorting from './sorting.c?session';
import { openSorting, type SortingOperation } from './sortingProgram';

// Replays all 65 recordings of the page's five sorts in
// e2e/fixtures/visualiser-steps/sorting-algorithms/ (41 Bubble, Insertion and
// Selection, 24 Merge and Quick) through sorting.c / openSorting() and
// verifies the line and drawing of every step "Next step" stops at verbatim:
// those that pause, and the last one. Every step of short arrays is in
// sortSteps.test.ts.

const RECORDINGS_DIR = 'visualiser-steps/sorting-algorithms';
const ITERATIVE = { files: /^(bubble|insertion|selection)-.*\.json$/, count: 41 };
const RECURSIVE = { files: /^(merge|quick)-.*\.json$/, count: 24 };

const fixtureUrl = (path: string) =>
  new URL(`../../../../../e2e/fixtures/${path}`, import.meta.url);

type PageCommand = { command: string; args: (number | string)[] };

type SortingRecording = {
  name: string;
  case: {
    data: number[];
    before: PageCommand[];
    operation: PageCommand;
  };
  played: {
    steps: {
      line: number | null;
      drawing: { top: string; below: string; pointers: string };
    }[];
  };
};

const SORT_COMMANDS: Record<string, SortingOperation> = {
  bubble: 'bubble_sort',
  insertion: 'insertionSort',
  selection: 'selection_sort',
  merge: 'run_merge_sort',
  quick: 'run_quicksort',
};

const recordingsIn = (files: RegExp): SortingRecording[] =>
  readdirSync(fixtureUrl(RECORDINGS_DIR))
    .filter((file) => files.test(file))
    .sort()
    .map((file) => ({
      name: file.replace(/\.json$/, ''),
      ...JSON.parse(readFileSync(fixtureUrl(`${RECORDINGS_DIR}/${file}`), 'utf8')),
    }));

const ITERATIVE_RECORDINGS = recordingsIn(ITERATIVE.files);
const RECURSIVE_RECORDINGS = recordingsIn(RECURSIVE.files);

const parseAppendArgs = (args: (number | string)[]): number[] =>
  args.flatMap((arg) =>
    typeof arg === 'number'
      ? [arg]
      : arg
          .split(/[\s,]+/)
          .filter(Boolean)
          .map(Number)
  );

let session: Session;
let empty: SessionSnapshot;

beforeAll(() => {
  session = openSession(sorting);
  empty = session.snapshot();
});

const valuesAfterBefore = (recording: SortingRecording): number[] => {
  const { name } = recording;
  const { data, before } = recording.case;
  session.restore(empty);
  data.forEach((value) => {
    expect(session.apply('append', value), `${name}: append(${value}) building [${data}]`).toEqual({
      returned: true,
    });
  });
  before.forEach(({ command, args }) => {
    if (command === 'append') {
      parseAppendArgs(args).forEach((value) => {
        expect(session.apply('append', value), `${name}: before append(${value})`).toEqual({
          returned: true,
        });
      });
      return;
    }
    const fn = SORT_COMMANDS[command];
    expect(fn, `${name}: supported before command ${command}`).toBeDefined();
    expect(session.apply(fn), `${name}: before ${fn}()`).toEqual({ returned: true });
  });
  return session.array()!;
};

/** Runs the recording's sort on sorting.c and compares each step's line and drawing with the page's. */
const replay = (recording: SortingRecording) => {
  const fn = SORT_COMMANDS[recording.case.operation.command];
  const data = valuesAfterBefore(recording);
  const steps = stopsOf(openSorting().run(fn, data));
  const expected = recording.played.steps.map(({ line, drawing }) => ({ line, drawing }));
  const actual = steps.map(formatSortStep);
  return {
    what: `${recording.name}: ${fn} on [${data}]`,
    data,
    steps,
    expected,
    actual,
    difference: firstDifference(expected.map(describeDrawn), actual.map(describeDrawn)),
  };
};

describe('sorting recordings coverage', () => {
  it.each([
    { sorts: 'bubble, insertion and selection', ...ITERATIVE, found: ITERATIVE_RECORDINGS },
    { sorts: 'merge and quick', ...RECURSIVE, found: RECURSIVE_RECORDINGS },
  ])('loads all $count $sorts fixtures', ({ files, count, found }) => {
    expect(
      found.length,
      `files matching ${files} in e2e/fixtures/${RECORDINGS_DIR}: ${found.map((r) => r.name)}`
    ).toBe(count);
    found.forEach(({ name, case: { operation } }) => {
      expect(
        SORT_COMMANDS[operation.command],
        `${name}: operation ${operation.command} maps to a sorting.c function`
      ).toBeDefined();
    });
  });
});

describe('sortSteps against all 41 iterative sorting page recordings', () => {
  it.each(ITERATIVE_RECORDINGS)('matches the page recording verbatim for $name', (recording) => {
    const { what, data, steps, expected, actual, difference } = replay(recording);
    expect(
      actual,
      `${what}: line and { top, below, pointers } of every step\n${difference}`
    ).toEqual(expected);

    steps.forEach(({ line, bars, pointers, trace }, index) => {
      const at = `${what}, step ${index + 1} (line ${line})`;
      expect(barProblems(bars, data), `${at}: problems with the bars`).toEqual([]);
      expect(
        bars.filter((bar) => bar.row !== 'top' || bar.faded || bar.label !== bar.tone),
        `${at}: bars that aren't in the top row, or are faded, or whose label isn't in the bar's tone`
      ).toEqual([]);
      expect(pointers, `${at}: pointers, which only quick sort has`).toEqual([]);
      expect(trace, `${at}: trace, which only quick sort has`).toBeNull();
    });
  });
});

describe('sortSteps against all 24 merge and quick sorting page recordings', () => {
  it.each(RECURSIVE_RECORDINGS)('matches the page recording verbatim for $name', (recording) => {
    const { what, data, steps, expected, actual, difference } = replay(recording);
    expect(
      actual,
      `${what}: line and { top, below, pointers } of every step\n${difference}`
    ).toEqual(expected);

    const isQuick = recording.case.operation.command === 'quick';
    steps.forEach(({ line, bars, pointers, trace }, index) => {
      const at = `${what}, step ${index + 1} (line ${line})`;
      expect(barProblems(bars, data), `${at}: problems with the bars`).toEqual([]);
      expect(
        pointers.map((pointer) => pointer.name),
        `${at}: pointer names, i first, or none`
      ).toEqual(pointers.length === 0 ? [] : ['i', 'j']);
      if (!isQuick) {
        expect(trace, `${at}: trace, which only quick sort has`).toBeNull();
      }
    });
  });
});
