// Checkpoint 1a spec for any visualiser topic: the shared defaults and
// geometry checks, a finite stage camera, consistent playback and code panel
// state, and guided shell actions.
//
//   node bombadil/run.mjs --spec bombadil/specs/visualiser-shell.ts \
//     --path /visualiser/linked-lists --allow-path "/visualiser/linked-lists*"
import { always } from '@antithesishq/bombadil';
import { stageCell } from '../visualiser/extractors.ts';

export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { visualiserActions } from '../visualiser/actions.ts';

export {
  transportConsistent,
  codePanelConsistent,
  completedPlaybackAtEnd,
  playingMakesProgress,
} from '../visualiser/playbackProperties.ts';

/** The drawing's pan and zoom transform never holds NaN or Infinity. */
export const noInvalidStageTransform = always(() => !stageCell.current.hasInvalidCameraTransform);
