// Checkpoint 1b.2 properties for the sorting visualiser. The predicates live
// in sortingChecks.ts, which is unit tested in Node.
import { always, eventually, next } from '@antithesishq/bombadil';
import { drawingSelfAnimatingCell } from './drawingHelpers.ts';
import { codePanelCell, playbackCell } from './extractors.ts';
import {
  areSortingPointersValid,
  isSettledSortingValid,
  isSortingEditZeroStep,
  sameMultiset,
  shouldPreserveSortingMultiset,
  sortedMultisetOf,
} from './sortingChecks.ts';
import { sortingCell } from './sortingExtractor.ts';

/** At most two pointers show, in the pointer row and beside the bars. */
export const sortingPointersValid = always(() => areSortingPointersValid(sortingCell.current));

/**
 * Once playback settles the bars form one tidy, evenly spaced row (sorted
 * after a completed sort) with no pointers. Freshly loaded bars are still
 * fading in while the readout is idle, so we require that fade to finish
 * within 4s and check the settled row immediately once it stops.
 */
export const sortingSettledLayoutValid = always(() => {
  if (drawingSelfAnimatingCell.current) {
    return eventually(() => !drawingSelfAnimatingCell.current).within(4, 'seconds');
  }
  return isSettledSortingValid(sortingCell.current, playbackCell.current, codePanelCell.current);
});

/** Add/Remove values edits the data directly, with no steps to play. */
export const sortingEditOpsHaveZeroSteps = always(() =>
  isSortingEditZeroStep(codePanelCell.current, playbackCell.current),
);

/** A step of a sort never adds, drops or changes a drawn value. */
export const sortingPreservesMultiset = always(() => {
  const before = sortingCell.current;
  if (before.kind !== 'drawn' || drawingSelfAnimatingCell.current) return true;
  const beforeValues = sortedMultisetOf(before);
  if (beforeValues === null) return true;
  return next(() => {
    if (!shouldPreserveSortingMultiset(codePanelCell.current)) return true;
    const afterValues = sortedMultisetOf(sortingCell.current);
    if (afterValues === null) return drawingSelfAnimatingCell.current;
    return sameMultiset(beforeValues, afterValues);
  });
});
