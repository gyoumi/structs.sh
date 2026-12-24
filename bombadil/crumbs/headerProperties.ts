// Checkpoint 3a.6 properties for the theme and About on /crumbs, of the
// header extractor's model (headerExtractor.ts): within 1s of each toggle
// click, arrival and leaving the page shows the theme its watch says
// (themeWatch.ts), on /crumbs and on /; a switch at rest changes colours and
// nothing else (recolour.ts); within 1s of each change of its watch About
// shows what it must (aboutWatch.ts); and the toggle and About can be clicked.
// All of 3a.5's properties (playProperties.ts) hold as well, across every
// switch and use of About. The generator only waits while a check is open
// (headerActions.ts), so a page that never matches fails rather than being
// moved on from.
import { always, eventually } from '@antithesishq/bombadil';
import { headerCell } from './headerExtractor.ts';
import { settlesWithinOf } from './runRules.ts';

const model = () => headerCell.current;
const settlesWithin = settlesWithinOf(model);

/**
 * The page shows the theme its watch says within 1s of each toggle click,
 * arrival and leaving: data-theme, the toggle, what is saved, the colours of
 * the page, its heading, each stage and the About tooltip, and no shape left
 * in the other theme's colours.
 */
export const themeMatches = settlesWithin(1, (m) => m.themeMove, (m) => m.themeDifference !== null);

/** A theme switch while the stages rest redraws the same shapes in the same places, each colour turned into its pair of the other theme. */
export const themeOnlyRecolours = always(() => model().recolourDifference === null);

/** About shows what its watch says within 1s of each change (and so whenever nothing happens): closed, or open below its button with its two paragraphs. */
export const aboutMatches = settlesWithin(1, (m) => m.aboutMove, (m) => m.aboutDifference !== null);

/** Within 4s, always, the toggle and About can be clicked on /crumbs. */
export const headerReachable = always(() => !model().blocked || eventually(() => !model().blocked).within(4, 'seconds'));
