import type { MotionCase } from './motion-cases';
import type { MotionRun, MotionSample } from './motion-recording';
import { switchesAsDrawnHere } from './motion-switches';
import type { ShapeLook } from './motion-view';

/**
 * How the page is meant to differ from the recordings of separate chaining, a switch to it included, which are of
 * the hash-table-v2 and feat/hash-table-reinsert branches' pages: there `curr` and `prev` sit this many pixels right of
 * the middle of their node, and here in the middle, as they do on the linked list page (section 28 of
 * docs/structs-compiler.md, 11b). Those pages put a marker's left edge 11 pixels from the node's, so the distance is half
 * the width of its label less 15: `curr` is 34.40625 wide and `prev` 36.296875, measured in the hash-table-v2 page on
 * 28 December 2026. It is the same at every node, and on the way between two.
 */
export const MARKERS_OFF_CENTRE = { curr: 2.203, prev: 3.148 };

/** A marker's arrow or label moved left by `by`: its label's `x`, or every `x` of its arrow's path. */
const movedLeft = (look: ShapeLook, by: number): ShapeLook =>
  Object.fromEntries(Object.entries(look).map(([name, value]) => [name, typeof value === 'number' && /^(x|d\d*[02468])$/.test(name) ? Number((value - by).toFixed(3)) : value]));

/** A marker's triangle. An arrow of the chain drawn just before a marker is named after it too, as a `path`, and curves. */
const TRIANGLE = 'M L L L L Z';

/** Which marker a shape is part of. A switch draws a pair for each key it inserts, so their names may be numbered. */
const markerOf = (shape: string, look: ShapeLook) => {
  const [, marker, kind] = /^(curr|prev)'s (path|text)(?: \d+)?$/.exec(shape) ?? [];
  return marker && (kind === 'text' || look.d === TRIANGLE) ? (marker as keyof typeof MARKERS_OFF_CENTRE) : null;
};

const centred = (sample: MotionSample): MotionSample => ({
  ...sample,
  view: Object.fromEntries(
    Object.entries(sample.view).map(([shape, look]) => {
      const marker = markerOf(shape, look);
      return [shape, marker ? movedLeft(look, MARKERS_OFF_CENTRE[marker]) : look];
    }),
  ),
});

/**
 * A case's recorded runs as this page should draw them: as recorded, but for the two markers of a table that is or becomes
 * chained, and what motion-switches.ts lists for a switch of strategy.
 */
export const asDrawnHere = (c: MotionCase, recorded: MotionRun[]): MotionRun[] => {
  const { chains, operations } = c;
  const runs = switchesAsDrawnHere(c, recorded);
  const isChained = chains !== undefined || operations.some(({ command }) => command === 'switchToChaining');
  return isChained ? runs.map((run) => ({ ...run, samples: run.samples.map(centred) })) : runs;
};
