import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { Drawn, Places } from './debugger-picture';

/**
 * The recordings in e2e/fixtures/debugger-steps/<program>.json (docs/structs-compiler.md, section 13): what the
 * visual debugger draws at each step of a program in e2e/programs/, and where.
 *
 * A file has an `about`, then one step per line. A step's `drawn` or `places` is "as before" when it's the same as
 * the step before's, so a diff shows only what changes. `places` is null on a step whose drawing was worked out by
 * hand because today's is wrong (`about.byHand` says why): there's no layout to record yet.
 */

const DIR = new URL('../fixtures/debugger-steps/', import.meta.url);
const AS_BEFORE = 'as before';

/** One step as recorded. */
export type RecordedStep = { line: number | null; drawn: Drawn; places: Places | null };

export type DebuggerRecording = { about: Record<string, string>; steps: RecordedStep[] };

type StoredStep = { line: number | null; drawn: Drawn | typeof AS_BEFORE; places: Places | null | typeof AS_BEFORE };

const fileOf = (program: string) => new URL(`${program.replace(/\.c$/, '')}.json`, DIR);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The recording of `program` (as `bst.c`), or null when there is none. */
export const readDebuggerRecording = (program: string): DebuggerRecording | null => {
  const file = fileOf(program);
  if (!existsSync(file)) return null;
  const stored = JSON.parse(readFileSync(file, 'utf8')) as { about: Record<string, string>; steps: StoredStep[] };
  const steps: RecordedStep[] = [];
  for (const { line, drawn, places } of stored.steps) {
    const before = steps.at(-1);
    steps.push({
      line,
      drawn: drawn === AS_BEFORE ? before!.drawn : drawn,
      places: places === AS_BEFORE ? before!.places : places,
    });
  }
  return { about: stored.about, steps };
};

export const writeDebuggerRecording = (program: string, { about, steps }: DebuggerRecording): void => {
  mkdirSync(DIR, { recursive: true });
  const lines = steps.map((step, i) => {
    const before = steps[i - 1];
    const stored: StoredStep = {
      line: step.line,
      drawn: before && same(before.drawn, step.drawn) ? AS_BEFORE : step.drawn,
      places: before && step.places !== null && same(before.places, step.places) ? AS_BEFORE : step.places,
    };
    return `  ${JSON.stringify(stored)}`;
  });
  writeFileSync(fileOf(program), `{\n "about": ${JSON.stringify(about, null, 2).replace(/\n/g, '\n ')},\n "steps": [\n${lines.join(',\n')}\n ]\n}\n`);
};

/** Every program with a recording, as `bst.c`. */
export const recordedPrograms = (): string[] =>
  existsSync(DIR)
    ? readdirSync(DIR)
        .filter((file) => file.endsWith('.json'))
        .map((file) => `${file.slice(0, -'.json'.length)}.c`)
        .sort()
    : [];
