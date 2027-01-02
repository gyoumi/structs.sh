import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { MotionCase } from './motion-cases';
import type { MotionRun, MotionSample } from './motion-recording';
import { type MotionView, motionDifferences } from './motion-view';

/**
 * The recordings in e2e/fixtures/visualiser-motion/<topic>/<case>.json. A sample is saved as what changed since the
 * one before it (null for a shape that went), one line each, so the files stay small and a diff shows what moved.
 */

const DIR = new URL('../fixtures/visualiser-motion/', import.meta.url);

/** What changed since the sample before: a shape's new numbers and colours, null for one it lost or a shape that went. */
type Changes = Record<string, Record<string, number | string | null> | null>;

type SavedSample = Omit<MotionSample, 'view'> & { changed: Changes };

interface SavedMotion {
  about: Record<string, string>;
  case: MotionCase;
  runs: (Omit<MotionRun, 'samples'> & { samples: SavedSample[] })[];
}

const fileOf = ({ topic, name }: Pick<MotionCase, 'topic' | 'name'>) => new URL(`${topic}/${name}.json`, DIR);

const keysOf = (...objects: object[]) => [...new Set(objects.flatMap((object) => Object.keys(object)))];

const changesBetween = (before: MotionView, after: MotionView): Changes =>
  Object.fromEntries(
    keysOf(before, after).flatMap((shape): [string, Changes[string]][] => {
      const [was, is] = [before[shape] ?? {}, after[shape]];
      if (!is) return [[shape, null]];
      const names = keysOf(was, is).filter((name) => was[name] !== is[name]);
      return names.length ? [[shape, Object.fromEntries(names.map((name) => [name, is[name] ?? null]))]] : [];
    }),
  );

const withoutNulls = <T>(object: Record<string, T | null>): Record<string, T> => Object.fromEntries(Object.entries(object).filter((entry): entry is [string, T] => entry[1] !== null));

const applied = (view: MotionView, changes: Changes): MotionView =>
  withoutNulls({ ...view, ...Object.fromEntries(Object.entries(changes).map(([shape, look]) => [shape, look && withoutNulls({ ...view[shape], ...look })])) });

const saved = (samples: MotionSample[]): SavedSample[] => samples.map(({ view, ...sample }, index) => ({ ...sample, changed: changesBetween(samples[index - 1]?.view ?? {}, view) }));

const restored = (samples: SavedSample[]): MotionSample[] => {
  let view: MotionView = {};
  return samples.map(({ changed, ...sample }) => {
    view = applied(view, changed);
    return { ...sample, view };
  });
};

export const writeMotion = (about: Record<string, string>, c: MotionCase, runs: MotionRun[]): void => {
  mkdirSync(new URL(`${c.topic}/`, DIR), { recursive: true });
  const lines = (samples: SavedSample[]) => (samples.length ? `[\n${samples.map((sample) => JSON.stringify(sample)).join(',\n')}\n]` : '[]');
  const written = runs.map(({ steps, narration, samples }) => `{"steps":${steps},"narration":${JSON.stringify(narration)},"samples":${lines(saved(samples))}}`);
  writeFileSync(fileOf(c), `{"about":${JSON.stringify(about)},\n"case":${JSON.stringify(c)},\n"runs":[\n${written.join(',\n')}\n]}\n`);
};

/** A recording as it was made: `about` says of which page and how, and `case` is the case as it was then. */
export interface Recording {
  about: Record<string, string>;
  case: MotionCase;
  runs: MotionRun[];
}

/** The recording of a case, and the case as it was recorded. One with none is an error that says how to make it. */
export const motionOf = (c: MotionCase, context: string): Recording => {
  const file = fileOf(c);
  if (!existsSync(file)) throw new Error(`${context}: e2e/fixtures/visualiser-motion/${c.topic}/${c.name}.json should hold this case's recording, and there is none (pnpm run e2e:record-visualiser writes it)`);
  const motion = JSON.parse(readFileSync(file, 'utf8')) as SavedMotion;
  return { about: motion.about, case: motion.case, runs: motion.runs.map((run) => ({ ...run, samples: restored(run.samples) })) };
};

/** Every recording on disk, as `<topic>/<case>`. */
export const recordedMotions = (): string[] =>
  readdirSync(DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((topic) => readdirSync(new URL(`${topic.name}/`, DIR)).map((file) => `${topic.name}/${file.replace(/\.json$/, '')}`))
    .sort();

/** Where one run differs from its recording: the first few places that do, each with what differs there. */
const runDifferences = (recorded: MotionRun, replayed: MotionRun): string[] => {
  if (recorded.steps !== replayed.steps) return [`it had ${recorded.steps} steps in the recording, has ${replayed.steps} now`];
  if (recorded.narration !== replayed.narration) return [`it ended on "${recorded.narration}" in the recording, ends on "${replayed.narration}" now`];
  if (recorded.samples.length !== replayed.samples.length) return [`it was read at ${recorded.samples.length} places in the recording, at ${replayed.samples.length} now`];
  return recorded.samples
    .flatMap((was, index) => {
      const is = replayed.samples[index];
      const place = `sample ${index + 1} of ${recorded.samples.length}, the progress slider at ${was.at}% (${was.readout})`;
      if (!is || is.at !== was.at) return [`${place}: read at ${is?.at ?? 'no place'} now`];
      const differences = [
        ...(was.readout === is.readout ? [] : [`the readout was "${was.readout}", is "${is.readout}"`]),
        ...(was.line === is.line ? [] : [`the line marked was ${was.line}, is ${is.line}`]),
        ...motionDifferences(was.view, is.view),
      ];
      return differences.length ? [`${place}: ${differences.slice(0, 4).join('; ')}`] : [];
    })
    .slice(0, 3);
};

/** Where a case's runs differ from their recordings, each naming its operation. Empty when they match. */
export const motionProblems = (c: MotionCase, recorded: MotionRun[], replayed: MotionRun[]): string[] => {
  if (recorded.length !== c.operations.length || replayed.length !== c.operations.length) return [`it has ${c.operations.length} operations, ${recorded.length} in the recording and ${replayed.length} now`];
  return c.operations.flatMap(({ command, args }, index) =>
    runDifferences(recorded[index], replayed[index]).map((difference) => `operation ${index + 1}, ${command}(${args.join(', ')}): ${difference}`),
  );
};
