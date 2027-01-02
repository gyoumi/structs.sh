// Keyboard-only spec for `linked-list-index-drift` on /crumbs against the
// crumbs fixture API (desktop and 390x844 phone): exercises OperationBuilder
// entirely by keyboard (Tab navigation, select switching, Value/Index typing
// and Backspace, Enter-in-input, Enter/Space on Add/Remove/Clear/Run/Skip,
// invalid Enter rejection, keyboard 5x Speed selection, and over-phase Tab
// wrap past Share) while checking focus and focus rings on every Tab stop.
//
//   node bombadil/run.mjs --crumbs-api --spec bombadil/specs/crumbs-index-drift-keys.ts \
//     --path /crumbs --allow-path /crumbs --allow-path /
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { driftKeyActions } from '../crumbs/driftKeyActions.ts';

export {
  crumbShown,
  editorMatches,
  readoutsValid,
  readoutsMonotonic,
  drawingValid,
  scoreMatches,
  triesNeverPast3,
  controlsReachable,
  staysOnPage,
  noAlerts,
  gameGoesOn,
  runMovesOn,
  runCompletes,
  skipCompletes,
  skipReachable,
  scoringCompletes,
  runShown,
  focusMatches,
  speedMatches,
} from '../crumbs/driftKeyProperties.ts';
