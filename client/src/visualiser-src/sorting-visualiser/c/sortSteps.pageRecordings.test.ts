import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ArrayStep } from '../../../Services/compiler/arraySteps';
import {
  openSession,
  type Session,
  type SessionSnapshot,
} from '../../../Services/debugger/wasm/session';
import sorting from './sorting.c?session';
import { openSorting, type SortingOperation } from './sortingProgram';

// Replays all 41 Bubble, Insertion and Selection recordings in
// e2e/fixtures/visualiser-steps/sorting-algorithms/ through sorting.c /
// openSorting() and verifies every step's line and drawing verbatim.

const RECORDINGS_DIR = 'visualiser-steps/sorting-algorithms';
const RECORDINGS_COUNT = 41;
const ITERATIVE_FILE = /^(bubble|insertion|selection)-.*\.json$/;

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
};

const FILES = readdirSync(fixtureUrl(RECORDINGS_DIR))
  .filter((file) => ITERATIVE_FILE.test(file))
  .sort();

const RECORDINGS: SortingRecording[] = FILES.map((file) => ({
  name: file.replace(/\.json$/, ''),
  ...JSON.parse(readFileSync(fixtureUrl(`${RECORDINGS_DIR}/${file}`), 'utf8')),
}));

const parseAppendArgs = (args: (number | string)[]): number[] =>
  args.flatMap((arg) =>
    typeof arg === 'number'
      ? [arg]
      : arg
          .split(/[\s,]+/)
          .filter(Boolean)
          .map(Number)
  );

/** Formats an ArrayStep into the page notation from e2e/support/sorting-view.ts. */
const formatStep = (step: ArrayStep) => {
  const top = [...step.bars]
    .sort((a, b) => a.slot - b.slot)
    .map((bar) => (bar.tone === 'plain' ? `${bar.value}` : `${bar.value}[${bar.tone}]`))
    .join(' ');
  return { line: step.line, drawing: { top, below: '', pointers: '' } };
};

const describeSteps = (steps: { line: number | null; drawing: { top: string } }[]) =>
  steps.map((s, i) => `${i + 1}. line ${s.line}: ${s.drawing.top}`).join('\n');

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

describe('iterative sorting recordings coverage', () => {
  it(`loads all ${RECORDINGS_COUNT} bubble, insertion and selection fixtures`, () => {
    expect(
      FILES.length,
      `bubble-*.json, insertion-*.json and selection-*.json files in e2e/fixtures/${RECORDINGS_DIR}`
    ).toBe(RECORDINGS_COUNT);
    RECORDINGS.forEach(({ name, case: c }) => {
      expect(
        SORT_COMMANDS[c.operation.command],
        `${name}: operation ${c.operation.command} maps to a sorting.c function`
      ).toBeDefined();
    });
  });
});

describe('sortSteps against all 41 iterative sorting page recordings', () => {
  it.each(RECORDINGS)('matches the page recording verbatim for $name', (recording) => {
    const fn = SORT_COMMANDS[recording.case.operation.command];
    const startValues = valuesAfterBefore(recording);
    const steps = openSorting().run(fn, startValues);
    const actual = steps.map(formatStep);
    const expected = recording.played.steps.map(({ line, drawing }) => ({ line, drawing }));
    const what = `${recording.name}: ${fn} on [${startValues}]`;

    expect(
      actual,
      [
        `${what}: formatted steps (line and { top, below, pointers }) against the page recording`,
        `Expected (${expected.length} steps):\n${describeSteps(expected.slice(0, 30))}`,
        `Actual (${actual.length} steps):\n${describeSteps(actual.slice(0, 30))}`,
      ].join('\n')
    ).toEqual(expected);

    const expectedIds = Array.from({ length: startValues.length }, (_, i) => i);
    steps.forEach((step, index) => {
      expect(
        step.bars.map((b) => b.slot),
        `${what}, step ${index + 1}: slots are 0..n-1`
      ).toEqual(expectedIds);
      expect(
        step.bars.map((b) => b.id).sort((a, b) => a - b),
        `${what}, step ${index + 1}: ids are a permutation of 0..n-1`
      ).toEqual(expectedIds);
    });
  });
});
