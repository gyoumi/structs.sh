// Checkpoint 1c properties for the tree visualisers. The predicates live in
// treeChecks.ts and avlChecks.ts, which are unit tested in Node.
import { always, eventually, next } from '@antithesishq/bombadil';
import { isSettledAvlValid } from './avlChecks.ts';
import { drawingSelfAnimatingCell } from './drawingHelpers.ts';
import { codePanelCell, playbackCell } from './extractors.ts';
import { isSettledPlayback } from './playbackChecks.ts';
import {
  areVisibleTreeShapesValid,
  isSettledBstValid,
  sameTreeValues,
  shouldPreserveTreeValues,
  sortedTreeValuesOf,
} from './treeChecks.ts';
import { treeCell } from './treeExtractor.ts';

/** Every shown node and edge has finite geometry, and nodes show integers or nothing. */
export const treeVisibleShapesValid = always(() => areVisibleTreeShapesValid(treeCell.current));

/**
 * Once playback settles the drawing is a tidy binary tree that is a strict
 * BST. Freshly loaded trees are still fading in while the readout is idle, so
 * we require that fade to finish within 4s and check the settled tree
 * immediately once it stops.
 */
export const bstSettledTreeValid = always(() => {
  if (drawingSelfAnimatingCell.current) {
    return eventually(() => !drawingSelfAnimatingCell.current).within(4, 'seconds');
  }
  return isSettledBstValid(treeCell.current, playbackCell.current);
});

/**
 * Once playback settles the drawing is a tidy, strict, height-balanced AVL
 * tree. Waits out the load fade-in as `bstSettledTreeValid` does.
 */
export const avlSettledTreeValid = always(() => {
  if (drawingSelfAnimatingCell.current) {
    return eventually(() => !drawingSelfAnimatingCell.current).within(4, 'seconds');
  }
  return isSettledAvlValid(treeCell.current, playbackCell.current);
});

/** A step of a traversal or rotation never adds, drops or changes a drawn value. */
export const treePreservesValuesOnReadOnlyOps = always(() => {
  const before = treeCell.current;
  if (before.kind !== 'drawn' || drawingSelfAnimatingCell.current) return true;
  // Only snapshot beforeValues when settled or already inside a read-only op;
  // interrupting an in-progress Insert/Delete finishes that mutation first.
  if (
    !isSettledPlayback(playbackCell.current) &&
    !shouldPreserveTreeValues(codePanelCell.current)
  ) {
    return true;
  }
  const beforeValues = sortedTreeValuesOf(before);
  if (beforeValues === null) return true;
  return next(() => {
    if (!shouldPreserveTreeValues(codePanelCell.current)) return true;
    const after = treeCell.current;
    if (after.kind !== 'drawn') return true;
    const afterValues = sortedTreeValuesOf(after);
    if (afterValues === null) return drawingSelfAnimatingCell.current;
    return sameTreeValues(beforeValues, afterValues);
  });
});
