import type { MotionCase } from './motion-cases';
import type { MotionRun, MotionSample } from './motion-recording';
import type { ShapeLook } from './motion-view';

/**
 * The one way the page is meant to differ from the recordings of separate chaining, which are of the hash-table-v2
 * branch's page: there `curr` and `prev` sit this many pixels right of the middle of their node, and here in the middle,
 * as they do on the linked list page (section 28 of docs/structs-compiler.md, 11b). That page puts a marker's left edge 11
 * pixels from the node's, so the distance is half the width of its label less 15: `curr` is 34.40625 wide and `prev`
 * 36.296875, measured in that page on 28 December 2026. It is the same at every node, and on the way between two.
 */
export const MARKERS_OFF_CENTRE = { curr: 2.203, prev: 3.148 };

/** A marker's arrow or label moved left by `by`: its label's `x`, or every `x` of its arrow's path. */
const movedLeft = (look: ShapeLook, by: number): ShapeLook =>
  Object.fromEntries(Object.entries(look).map(([name, value]) => [name, typeof value === 'number' && /^(x|d\d*[02468])$/.test(name) ? Number((value - by).toFixed(3)) : value]));

const centred = (sample: MotionSample): MotionSample => ({
  ...sample,
  view: Object.fromEntries(
    Object.entries(sample.view).map(([shape, look]) => {
      const marker = /^(curr|prev)'s (path|text)$/.exec(shape)?.[1] as keyof typeof MARKERS_OFF_CENTRE | undefined;
      return [shape, marker ? movedLeft(look, MARKERS_OFF_CENTRE[marker]) : look];
    }),
  ),
});

/** A case's recorded runs as this page should draw them: as recorded, but for the two markers of a chained table. */
export const asDrawnHere = ({ chains }: MotionCase, recorded: MotionRun[]): MotionRun[] => (chains ? recorded.map((run) => ({ ...run, samples: run.samples.map(centred) })) : recorded);
