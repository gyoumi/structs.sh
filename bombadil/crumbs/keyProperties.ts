// Checkpoint 3a.7a properties for the slots, Run and Skip by keyboard and
// where the focus goes on /crumbs: those of runRules.ts (3a.3), of the keys
// extractor's model (keyExtractor.ts), and two of its own. Within 1s of each
// focus move (a Tab, a click, Run, an arrow swap, a stop going away, an
// arrival) the page focuses the stop the focus watch says, with its ring when
// a key brought it there (focusWatch.ts); as the subject only changes with a
// move, a focus that wanders by itself fails too. Within 1s of each key on the
// help it is open or closed as the keys left it, with its text. The generator
// waits while a check is open (keyExtractor.ts, waitFor), so a page that
// never matches fails rather than being moved on from.
import { keyCell } from './keyExtractor.ts';
import { runPropertiesOf, settlesWithinOf } from './runRules.ts';

const model = () => keyCell.current;
const rules = runPropertiesOf(model);
const settlesWithin = settlesWithinOf(model);

export const crumbShown = rules.crumbShown;
export const editorMatches = rules.editorMatches;
export const stagesMatch = rules.stagesMatch;
export const scoreMatches = rules.scoreMatches;
export const triesNeverPast3 = rules.triesNeverPast3;
export const runMovesOn = rules.runMovesOn;
export const fastRunEnds = rules.fastRunEnds;
export const controlsReachable = rules.controlsReachable;
export const speedMatches = rules.speedMatches;
export const staysOnPage = rules.staysOnPage;
export const noAlerts = rules.noAlerts;
export const gameGoesOn = rules.gameGoesOn;

/** The page focuses the stop the focus watch says, with its ring when a key brought it there, within 1s of each focus move. */
export const focusMatches = settlesWithin(1, (m) => m.focusMove, (m) => m.focusDifference !== null);

/** The help is open or closed as the keys left it, with its text when open, within 1s of each key on it. */
export const helpMatches = settlesWithin(1, (m) => m.helpMove, (m) => m.helpDifference !== null);
