// Checkpoint 3a.5 properties for playing back a run of today's crumb: those
// of 3a.3 (runRules.ts) but runMovesOn (a paused try stands still) and
// fastRunEnds, of the playback extractor's model (playExtractor.ts); there
// controlsReachable also needs all five buttons and the slider's rail while a
// run is loaded, gameGoesOn counts toolbar moves, and speedMatches checks the
// Speed menu with all eleven speeds (speedChoice.ts). And five more about the
// toolbar. The generator only waits while a check is open (playActions.ts), so
// a toolbar that never lands fails rather than being moved on from.
import { always, eventually } from '@antithesishq/bombadil';
import { playCell, type PlayModel } from './playExtractor.ts';
import { runPropertiesOf, settlesWithinOf } from './runRules.ts';

const model = () => playCell.current;
const rules = runPropertiesOf(model);
const settlesWithin = settlesWithinOf(model);

export const crumbShown = rules.crumbShown;
export const editorMatches = rules.editorMatches;
export const stagesMatch = rules.stagesMatch;
export const scoreMatches = rules.scoreMatches;
export const triesNeverPast3 = rules.triesNeverPast3;
export const controlsReachable = rules.controlsReachable;
export const staysOnPage = rules.staysOnPage;
export const noAlerts = rules.noAlerts;
export const gameGoesOn = rules.gameGoesOn;
/** The Speed menu opens when clicked, lists the eleven speeds in order, and says the one chosen (1× after an arrival), within 2s. */
export const speedMatches = rules.speedMatches;

/** Whenever `differs` holds, it stops within the model's own limit at that moment, unless the subject `of` changes first. */
const settlesInTime = (limit: (m: PlayModel) => number, of: (m: PlayModel) => string | null, differs: (m: PlayModel) => boolean) =>
  always(() => {
    const current = model();
    if (!differs(current)) return true;
    const subject = of(current);
    return eventually(() => of(model()) !== subject || !differs(model())).within(limit(current), 'seconds');
  });

/**
 * The toolbar shows what its watch says (playbackWatch.ts): within 1s of each
 * action (Next with one stage, which plays to the next step: 2s plus 7s over
 * the speed, at most 11s; Run 2s, as the first may wait for the wasm) it has
 * landed where the action must land, and no part is off while a run is loaded.
 * A new action restarts it.
 */
export const toolbarMatches = settlesInTime((m) => m.toolbarLimit, (m) => m.toolbarMove, (m) => m.toolbarDifference !== null);

/** Once landed on paused or complete, nothing moves without an action: not the toolbar, and not the stages once settled. */
export const pausedHolds = always(() => model().pausedMoved === null);

/** While playing, the slider moves, or playback stops, within 3s: at every speed down to 0.25× it moves a tenth well within that. */
export const playingMovesOn = settlesWithin(3, (m) => m.playingAt, (m) => m.playingAt !== null);

/** The same place of a run looks the same each time, and as the slider goes up the step and every count but Margin never go down (placeMemory.ts). */
export const samePlaceSameView = always(() => model().placeDifference === null);

/** Within one run, one rate per unit of speed fits every stretch of playing, and no action that should only play moves the place on faster (speedRates.ts, playTrail.ts). */
export const speedIsReal = always(() => model().ratesDifference === null);
