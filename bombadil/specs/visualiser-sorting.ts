// Checkpoint 1b.2 spec for the sorting visualiser: every visualiser-shell
// property and action, plus the sorting drawing's own properties (pointers,
// the settled bar row, zero-step Add/Remove values edits, and sorts that
// preserve the drawn values).
//
//   node bombadil/run.mjs --spec bombadil/specs/visualiser-sorting.ts \
//     --path /visualiser/sorting-algorithms --allow-path "/visualiser/sorting-algorithms*"
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
  visualiserActions,
  transportConsistent,
  codePanelConsistent,
  completedPlaybackAtEnd,
  playingMakesProgress,
  operationsConsistent,
  dataActionsConsistent,
  copyFeedbackResets,
  workspaceLoadsOnVisualiserRoute,
  themeConsistent,
  themeSynced,
  zoomControlsConsistent,
  shortcutsDialogConsistent,
  structureNavConsistent,
  noInvalidStageTransform,
} from './visualiser-shell.ts';

export {
  sortingPointersValid,
  sortingSettledLayoutValid,
  sortingEditOpsHaveZeroSteps,
  sortingPreservesMultiset,
} from '../visualiser/sortingProperties.ts';
