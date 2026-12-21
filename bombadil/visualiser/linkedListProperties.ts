// Checkpoint 1b.1 properties for the linked list visualiser. The predicates
// live in linkedListChecks.ts, which is unit tested in Node.
import { always, eventually, next } from '@antithesishq/bombadil';
import { operationsCell, playbackCell } from './extractors.ts';
import { drawingSelfAnimatingCell } from './drawingHelpers.ts';
import { linkedListCell } from './linkedListExtractor.ts';
import {
  areLinkedListMarkersValid,
  isIndexRangeError,
  isIndexRangeErrorIsolated,
  isSettledLinkedListValid,
  sameValueSequence,
  visibleValuesOf,
} from './linkedListChecks.ts';
import { isSettledPlayback } from './playbackChecks.ts';

/** One head label, one curr and one prev group, and shown markers hang below the nodes. */
export const linkedListMarkersValid = always(() => areLinkedListMarkersValid(linkedListCell.current));

/**
 * Once playback settles the list is a tidy, correctly sized chain with no
 * markers shown. A freshly loaded list is still fading in while the readout is
 * idle, so we require that fade to finish within 4s and check the settled
 * chain immediately once it stops.
 */
export const linkedListSettledChainValid = always(() => {
  if (drawingSelfAnimatingCell.current) {
    return eventually(() => !drawingSelfAnimatingCell.current).within(4, 'seconds');
  }
  return isSettledLinkedListValid(linkedListCell.current, playbackCell.current);
});

/** An out-of-range index error marks only the index input invalid. */
export const linkedListIndexErrorIsolated = always(() =>
  isIndexRangeErrorIsolated(operationsCell.current),
);

/** A step that raises an out-of-range index error leaves the settled list's values unchanged. */
export const linkedListOutOfRangePreservesData = always(() => {
  const before = linkedListCell.current;
  const beforeOps = operationsCell.current;
  if (
    before.kind !== 'drawn' ||
    beforeOps.kind !== 'present' ||
    !isSettledPlayback(playbackCell.current) ||
    drawingSelfAnimatingCell.current ||
    beforeOps.errorText.trim().length > 0
  ) {
    return true;
  }
  const beforeValues = visibleValuesOf(before);
  return next(() => {
    const afterOps = operationsCell.current;
    if (afterOps.kind !== 'present' || !isIndexRangeError(afterOps.errorText)) return true;
    const after = linkedListCell.current;
    return after.kind === 'drawn' && sameValueSequence(beforeValues, visibleValuesOf(after));
  });
});
