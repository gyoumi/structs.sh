import type { Coord } from '../../../Types/geometryType';
import type { Bounds, DrawnArea } from './drawnArea';
import { MIN_SCALE, viewSize, type Size, type View } from './viewState';

/** The controls over the drawing, in px from its right edge and from its top or bottom, with a little room. */
const LOCK_BUTTON = { width: 50, height: 50 };
const PERCENT_LABEL = { width: 60, height: 40 };

type Insets = { right: number; top: number; bottom: number };

const NO_INSETS: Insets = { right: 0, top: 0, bottom: 0 };
/** Two ways to keep the whole drawing clear of both controls: left of them, or between them. */
const CLEAR_INSETS: readonly Insets[] = [
  { right: PERCENT_LABEL.width, top: 0, bottom: 0 },
  { right: 0, top: LOCK_BUTTON.height, bottom: PERCENT_LABEL.height },
];

/** The centre on one axis: `middle` moved as little as needed to keep [low, high] in view, or halfway between them when they do not fit. */
function centreOn(middle: number, low: number, high: number, visible: number): number {
  if (high - low > visible) return (low + high) / 2;
  return Math.min(Math.max(middle, high - visible / 2), low + visible / 2);
}

/** View units per px at `scale`: the svg fits the whole viewBox, so one axis shows more than it. */
function unitsPerPx(pane: Size, scale: number): number {
  const view = viewSize(pane, scale);
  return Math.max(view.width / pane.width, view.height / pane.height);
}

/** The view that shows all of `bounds` in the part of the pane inside `insets`, as near `middle` as it can be. */
function viewInside(
  middle: Coord,
  bounds: Bounds,
  pane: Size,
  insets: Insets
): { view: View; fits: boolean } {
  const rawWidth = pane.width - insets.right;
  const rawHeight = pane.height - insets.top - insets.bottom;
  const width = Math.max(1, rawWidth);
  const height = Math.max(1, rawHeight);
  const full = unitsPerPx(pane, 100);
  const fit = Math.min(
    (width * full) / (bounds.right - bounds.left),
    (height * full) / (bounds.bottom - bounds.top)
  );
  const scale = Math.min(100, Math.max(MIN_SCALE, 100 * fit));
  const units = unitsPerPx(pane, scale);
  return {
    view: {
      center: {
        x:
          centreOn(middle.x, bounds.left, bounds.right, width * units) + (insets.right * units) / 2,
        y:
          centreOn(middle.y, bounds.top, bounds.bottom, height * units) +
          ((insets.bottom - insets.top) * units) / 2,
      },
      scale,
    },
    fits: rawWidth > 0 && rawHeight > 0 && 100 * fit >= MIN_SCALE - 1e-9,
  };
}

/** Whether a control lies over any drawn node or pointer name in this view. */
function isCovered(covered: readonly Bounds[], pane: Size, { center, scale }: View): boolean {
  const units = unitsPerPx(pane, scale);
  const slack = 1e-6 * units;
  const right = center.x + (pane.width * units) / 2;
  const top = center.y - (pane.height * units) / 2;
  const bottom = center.y + (pane.height * units) / 2;
  return covered.some((box) => {
    const underLock =
      box.right > right - LOCK_BUTTON.width * units + slack &&
      box.top < top + LOCK_BUTTON.height * units - slack;
    const underLabel =
      box.right > right - PERCENT_LABEL.width * units + slack &&
      box.bottom > bottom - PERCENT_LABEL.height * units + slack;
    return underLock || underLabel;
  });
}

/**
 * The view that shows the whole drawing: at most 100%, at least 25%, as near
 * its nodes' middle as it can be. Only where a control would lie over a node or
 * a name does the drawing move clear of the controls, zoomed out as little as it can be.
 */
export function homeView(area: DrawnArea | null, pane: Size): View {
  if (area === null) return { center: { x: 0, y: 0 }, scale: 100 };
  const { centre, bounds, covered } = area;
  if (!(pane.width > 0 && pane.height > 0)) return { center: centre, scale: 100 };
  const { view } = viewInside(centre, bounds, pane, NO_INSETS);
  if (!isCovered(covered, pane, view)) return view;
  // A drawing too big even for 25% inside either clear region stays as it was.
  return CLEAR_INSETS.map((insets) => viewInside(centre, bounds, pane, insets))
    .filter((candidate) => candidate.fits)
    .map((candidate) => candidate.view)
    .reduce((best, clear) => (best === view || clear.scale > best.scale ? clear : best), view);
}
