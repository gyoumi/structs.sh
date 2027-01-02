import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

/**
 * The recordings in e2e/fixtures/visualiser-steps/<topic>/<case>.json: one file per case, each with an `about`
 * saying how, when and from which commit it was made, the case it plays, and what the page showed.
 */

const DIR = new URL('../fixtures/visualiser-steps/', import.meta.url);

/** A recording as saved: `case` is the case as it was recorded, so a case changed since is caught. */
export interface Recording<Case, Played> {
  about: Record<string, string>;
  case: Case;
  played: Played;
}

const fileOf = (topic: string, name: string) => new URL(`${topic}/${name}.json`, DIR);

/** The recording of `topic`/`name`, or null when there is none. */
export const readRecording = <Case, Played>(topic: string, name: string): Recording<Case, Played> | null => {
  const file = fileOf(topic, name);
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Recording<Case, Played>) : null;
};

/** Every recording on disk, as `<topic>/<case>`. */
export const recordedCases = (): string[] =>
  existsSync(DIR)
    ? readdirSync(DIR, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .flatMap((topic) =>
          readdirSync(new URL(`${topic.name}/`, DIR))
            .filter((file) => file.endsWith('.json'))
            .map((file) => `${topic.name}/${file.slice(0, -'.json'.length)}`),
        )
        .sort()
    : [];

export const writeRecording = <Case, Played>(topic: string, name: string, recording: Recording<Case, Played>): void => {
  mkdirSync(new URL(`${topic}/`, DIR), { recursive: true });
  writeFileSync(fileOf(topic, name), `${JSON.stringify(recording, null, 1)}\n`);
};

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();

/**
 * The client the page served, as an `about` says it: the commit checked out and the last one that changed client/. When
 * E2E_BASE_URL is the build of another commit, E2E_RECORDED_CLIENT has to say which.
 */
export const clientCommit = (): string => {
  if (process.env.E2E_RECORDED_CLIENT) return process.env.E2E_RECORDED_CLIENT;
  const head = git('rev-parse', '--short=8', 'HEAD');
  const client = git('log', '-1', '--format=%h ("%s")', '--abbrev=8', '--', 'client');
  return `The production build of client/ as it is at ${head} (last changed in ${client}), served by vite preview.`;
};

const show = (value: unknown) => (value === undefined ? '(nothing)' : JSON.stringify(value));

/**
 * The first place `replayed` differs from `recorded`, as `<path>: recorded <value>, replayed <value>` (or `labels`), walking objects
 * key by key in the recorded order and arrays index by index; null when they are equal.
 */
export const firstDifference = (recorded: unknown, replayed: unknown, path = '', labels: [string, string] = ['recorded', 'replayed']): string | null => {
  if (JSON.stringify(recorded) === JSON.stringify(replayed)) return null;
  const here = path || '(the whole value)';
  if (Array.isArray(recorded) && Array.isArray(replayed)) {
    for (let i = 0; i < Math.max(recorded.length, replayed.length); i += 1) {
      const found = firstDifference(recorded[i], replayed[i], `${path}[${i}]`, labels);
      if (found) return found;
    }
  }
  if (recorded && replayed && typeof recorded === 'object' && typeof replayed === 'object' && !Array.isArray(recorded) && !Array.isArray(replayed)) {
    const a = recorded as Record<string, unknown>;
    const b = replayed as Record<string, unknown>;
    for (const key of [...new Set([...Object.keys(a), ...Object.keys(b)])]) {
      const found = firstDifference(a[key], b[key], path ? `${path}.${key}` : key, labels);
      if (found) return found;
    }
  }
  return `${here}: ${labels[0]} ${show(recorded)}, ${labels[1]} ${show(replayed)}`;
};

/** The recording of `topic`/`name`; a case with none is an error that says how to make it. */
export const recordingOf = <Case, Played>(topic: string, name: string, context: string): Recording<Case, Played> => {
  const recording = readRecording<Case, Played>(topic, name);
  if (!recording) throw new Error(`${context}: e2e/fixtures/visualiser-steps/${topic}/${name}.json should hold this case's recording, and there is none (pnpm run e2e:record-visualiser writes it)`);
  return recording;
};
