import type { MotionCase } from './motion-cases';
import type { MotionRun, MotionSample } from './motion-recording';
import type { VisualiserOperation } from './visualiser-cases';

/**
 * Two ways the page is meant to differ from the recordings of a switch of strategy, which are of the
 * feat/hash-table-reinsert branch's page (the end of 11c in section 28 of docs/structs-compiler.md). Each puts what this
 * page should show in place of what was recorded, so that the comparison still checks it:
 *
 * - From the second key on, the recorded pointer fades in with some of the last key's colour. Here it has the probe
 *   colour all through, as the first key's has.
 * - On a phone, a switch from a row to a column starts from the column's top left. The recorded one starts where the row
 *   was panned to. A switch from a column to a row starts in the same place on both pages, so nothing is changed there.
 */

/** The probe pointer, the only polygon the hash table draws. */
const POINTER = "(no label)'s polygon";

const opacityOf = (sample: MotionSample): number => Number(sample.view[POINTER]?.opacity ?? 0);

/** The samples of a run read going forwards, before the slider first goes back. */
const goingForwards = (samples: MotionSample[]): MotionSample[] => {
  const turn = samples.findIndex((sample, i) => i > 0 && sample.at < samples[i - 1].at);
  return turn < 0 ? samples : samples.slice(0, turn);
};

/** Where on the slider the pointer fades in, one stretch for each key: after `from`, where it is hidden, and up to `to`, where it is all there. */
const fadesIn = (samples: MotionSample[]): { from: number; to: number }[] => {
  const forwards = goingForwards(samples);
  return forwards.flatMap((sample, i) => {
    if (i === 0 || opacityOf(sample) === 0 || opacityOf(forwards[i - 1]) > 0) return [];
    const shown = forwards.slice(i).find((later) => opacityOf(later) === 1);
    return shown ? [{ from: forwards[i - 1].at, to: shown.at }] : [];
  });
};

const withProbeColour = (samples: MotionSample[]): MotionSample[] => {
  const probe = samples.find((sample) => opacityOf(sample) > 0)?.view[POINTER].fill;
  const laterKeys = fadesIn(samples).slice(1);
  if (probe === undefined) return samples;
  return samples.map((sample) => {
    const opacity = opacityOf(sample);
    const isFadingIn = opacity > 0 && opacity < 1 && laterKeys.some(({ from, to }) => sample.at > from && sample.at <= to);
    return isFadingIn ? { ...sample, view: { ...sample.view, [POINTER]: { ...sample.view[POINTER], fill: probe } } } : sample;
  });
};

/**
 * The clear step, as it is first read, with the camera at the drawing's top left. The stage never pans past the drawing's
 * ends, so its top left is as far right and as far down as the camera goes in the run.
 */
const fromTopLeft = (samples: MotionSample[]): MotionSample[] => {
  const clearEnds = samples.findIndex(({ readout }) => !readout.startsWith('Step 0 of '));
  const furthest = (axis: 'x' | 'y') => Math.max(...samples.map(({ view }) => Number(view.camera[axis])));
  const camera = { x: furthest('x'), y: furthest('y') };
  return samples.map((sample, i) => (i < clearEnds ? { ...sample, view: { ...sample.view, camera: { ...sample.view.camera, ...camera } } } : sample));
};

const PROBED = ['switchToLinear', 'switchToQuadratic', 'switchToDouble'];

/** Whether the table is a column of chains before operation `index`: as the last switch left it, or as it opened. */
const isColumnBefore = ({ chains, operations }: MotionCase, index: number): boolean => {
  const last = operations.slice(0, index).findLast(({ command }: VisualiserOperation) => command.startsWith('switchTo'));
  return last ? last.command === 'switchToChaining' : chains !== undefined;
};

/** A case's recorded runs with those two differences made. A run that isn't such a switch is returned as it is. */
export const switchesAsDrawnHere = (c: MotionCase, recorded: MotionRun[]): MotionRun[] => {
  if (c.topic !== 'hash-tables') return recorded;
  return recorded.map((run, index) => {
    const command = c.operations[index]?.command ?? '';
    if (PROBED.includes(command)) return { ...run, samples: withProbeColour(run.samples) };
    const rowToColumn = command === 'switchToChaining' && !isColumnBefore(c, index);
    return rowToColumn && c.screen === 'phone' ? { ...run, samples: fromTopLeft(run.samples) } : run;
  });
};
