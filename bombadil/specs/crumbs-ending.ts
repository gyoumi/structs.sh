// Checkpoint 3a.4 spec for the end of today's crumb (/crumbs), against the
// crumbs fixture API (bombadil/fixtureApi.mjs). The generator finishes the
// days of the six array crumbs, mostly one after the other, now and then
// another day, a finished one, the undated crumb, or starting the days over;
// it plays each game's three tries quickly, steered so the best try is often
// not the last, a miss follows a solved try, or all miss; and once over it
// shares through a stand-in for the clipboard that copies, refuses or is
// missing (never the real one), reloads, leaves and comes back, and clicks
// what is frozen. Once over the score card's last words, the streak badge,
// the share note and what Share copied must be right; a finished dated
// crumb must come back over just as it was, an undated one fresh; and every
// check of 3a.3 but the Speed menu's still holds. The playback toolbar is
// 3a.5's, the theme and About 3a.6's, the keyboard 3a.7a's (crumbs-keys.ts),
// 3a.7b's (crumbs-toolbar-keys.ts), 3a.7c's (crumbs-drawing-keys.ts) and
// 3a.7d's (crumbs-header-keys.ts), the phone 3a.8's.
//
//   node bombadil/run.mjs --crumbs-api --spec bombadil/specs/crumbs-ending.ts \
//     --path /crumbs --allow-path /crumbs --allow-path /
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
  noInvalidSvgGeometry,
  noHorizontalOverflow,
} from '../shared/defaults.ts';

export { endActions } from '../crumbs/endActions.ts';

export {
  crumbShown,
  editorMatches,
  stagesMatch,
  scoreMatches,
  triesNeverPast3,
  runMovesOn,
  controlsReachable,
  staysOnPage,
  noAlerts,
  gameGoesOn,
  endMatches,
  streakMatches,
  shareWorks,
} from '../crumbs/endProperties.ts';
