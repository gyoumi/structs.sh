import type { DrawnArea } from './drawnArea';
import { MIN_SCALE, viewSize, type Size, type View } from './viewState';

/** The centre on one axis: `middle` moved as little as needed to keep [low, high] in view, or halfway between them when they do not fit. */
function centreOn(middle: number, low: number, high: number, visible: number): number {
  if (high - low > visible) return (low + high) / 2;
  return Math.min(Math.max(middle, high - visible / 2), low + visible / 2);
}

/** What the pane shows at `scale`: the svg fits the whole viewBox, so one axis shows more than it. */
function visibleAt(pane: Size, scale: number): Size {
  const view = viewSize(pane, scale);
  const units = Math.max(view.width / pane.width, view.height / pane.height);
  return { width: pane.width * units, height: pane.height * units };
}

/** The view that shows the whole drawing: at most 100%, at least 25%, as near its nodes' middle as it can be. */
export function homeView(area: DrawnArea | null, pane: Size): View {
  if (area === null) return { center: { x: 0, y: 0 }, scale: 100 };
  const { centre, bounds } = area;
  if (!(pane.width > 0 && pane.height > 0)) return { center: centre, scale: 100 };
  const full = visibleAt(pane, 100);
  const fit = Math.min(
    full.width / (bounds.right - bounds.left),
    full.height / (bounds.bottom - bounds.top)
  );
  const scale = Math.min(100, Math.max(MIN_SCALE, 100 * fit));
  const visible = visibleAt(pane, scale);
  return {
    center: {
      x: centreOn(centre.x, bounds.left, bounds.right, visible.width),
      y: centreOn(centre.y, bounds.top, bounds.bottom, visible.height),
    },
    scale,
  };
}
