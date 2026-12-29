// The view the locked drawing must show (B50), and when it is at rest. Its
// own copy of the client's numbers (drawnArea.ts + homeView.ts), so a change
// to them there shows up here. Locked, the whole drawing is in view at 100%
// or less, no less than 25%, as near the middle of its nodes' bounding box
// as it can be, moving clear of the right-hand controls only when a control
// would lie over a node or a name. Unit tested in Node.
import { identicalBox, MIN_SCALE, viewSize, type Box, type Pane, type Point } from './viewWatch.ts';

/** The viewBox the locked view shows, and its scale in percent. */
export type Home = { box: Box; scale: number };
/** A cubic Bezier arrow curve in canvas units. */
export type Curve = readonly [Point, Point, Point, Point];
/** A pointer name's text and baseline centre in canvas units. */
export type DrawnName = { name: string; x: number; y: number };
/** All drawn shapes in canvas units: nodes, pointer names, and list arrow curves. */
export type DrawnAreaInput = {
  nodes: readonly Point[];
  names: readonly DrawnName[];
  curves: readonly Curve[];
};
export type HomeSample = { status: 'moving' } | { status: 'measuring' | 'stable'; home: Home; since: number };
export const REST_MS = 300;

type Bounds = { left: number; right: number; top: number; bottom: number };
type Insets = { right: number; top: number; bottom: number };

/** Client drawnArea.ts constants in canvas units (LIST_SCALE = TREE_SCALE = 2). */
const NODE_ROOM = 54;
const ARROW_ROOM = 14;
const NAME_ABOVE = 28;
const NAME_BELOW = 10;
const LETTER_HALF = 12;
const MARGIN = 6;
const CURVE_SAMPLES = 96;

const LOCK_BUTTON = { width: 50, height: 50 };
const PERCENT_LABEL = { width: 60, height: 40 };
const NO_INSETS: Insets = { right: 0, top: 0, bottom: 0 };
const CLEAR_INSETS: readonly Insets[] = [
  { right: PERCENT_LABEL.width, top: 0, bottom: 0 },
  { right: 0, top: LOCK_BUTTON.height, bottom: PERCENT_LABEL.height },
];

/** View units per px at `scale`: the svg fits the whole viewBox, so one axis shows more than it. */
function unitsPerPx(pane: Pane, scale: number): number {
  const size = viewSize(pane, scale);
  return Math.max(size.width / pane.width, size.height / pane.height);
}

const boundsOf = (parts: readonly Bounds[]): Bounds =>
  parts.reduce((whole, part) => ({
    left: Math.min(whole.left, part.left),
    right: Math.max(whole.right, part.right),
    top: Math.min(whole.top, part.top),
    bottom: Math.max(whole.bottom, part.bottom),
  }));

const around = ({ x, y }: Point, room: number): Bounds => ({
  left: x - room,
  right: x + room,
  top: y - room,
  bottom: y + room,
});

const cubicAt = ([p0, p1, p2, p3]: Curve, t: number): Point => {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
};

const nameBounds = ({ name, x, y }: DrawnName): Bounds => ({
  left: x - name.length * LETTER_HALF,
  right: x + name.length * LETTER_HALF,
  top: y - NAME_ABOVE,
  bottom: y + NAME_BELOW,
});

const curveBounds = (curve: Curve): Bounds[] =>
  Array.from({ length: CURVE_SAMPLES + 1 }, (_, i) => around(cubicAt(curve, i / CURVE_SAMPLES), ARROW_ROOM));

/** The centre on one axis: `middle` moved as little as needed to keep [low, high] in view, or their middle when they do not fit. */
function centreOn(middle: number, low: number, high: number, visible: number): number {
  if (high - low > visible) return (low + high) / 2;
  return Math.min(Math.max(middle, high - visible / 2), low + visible / 2);
}

function homeAt(centre: Point, pane: Pane, scale: number): Home {
  const { width, height } = viewSize(pane, scale);
  return { box: { x: centre.x - width / 2, y: centre.y - height / 2, width, height }, scale };
}

function viewInside(
  middle: Point,
  bounds: Bounds,
  pane: Pane,
  insets: Insets,
): { centre: Point; scale: number; fits: boolean } {
  const rawWidth = pane.width - insets.right;
  const rawHeight = pane.height - insets.top - insets.bottom;
  const width = Math.max(1, rawWidth);
  const height = Math.max(1, rawHeight);
  const full = unitsPerPx(pane, 100);
  const fit = Math.min((width * full) / (bounds.right - bounds.left), (height * full) / (bounds.bottom - bounds.top));
  const scale = Math.min(100, Math.max(MIN_SCALE, 100 * fit));
  const units = unitsPerPx(pane, scale);
  return {
    centre: {
      x: centreOn(middle.x, bounds.left, bounds.right, width * units) + (insets.right * units) / 2,
      y: centreOn(middle.y, bounds.top, bounds.bottom, height * units) + ((insets.bottom - insets.top) * units) / 2,
    },
    scale,
    fits: rawWidth > 0 && rawHeight > 0 && 100 * fit >= MIN_SCALE - 1e-9,
  };
}

function isCovered(covered: readonly Bounds[], pane: Pane, { centre, scale }: { centre: Point; scale: number }): boolean {
  const units = unitsPerPx(pane, scale);
  const slack = 1e-6 * units;
  const right = centre.x + (pane.width * units) / 2;
  const top = centre.y - (pane.height * units) / 2;
  const bottom = centre.y + (pane.height * units) / 2;
  return covered.some((box) => {
    const underLock = box.right > right - LOCK_BUTTON.width * units + slack && box.top < top + LOCK_BUTTON.height * units - slack;
    const underLabel = box.right > right - PERCENT_LABEL.width * units + slack && box.bottom > bottom - PERCENT_LABEL.height * units + slack;
    return underLock || underLabel;
  });
}

/** The view the client must lock to. No nodes: (0,0) at 100%; a pane with no area: the nodes' middle at 100%. */
export function homeOf(area: DrawnAreaInput, pane: Pane): Home {
  if (area.nodes.length === 0) return homeAt({ x: 0, y: 0 }, pane, 100);
  const nodeBoxes = area.nodes.map((node) => around(node, NODE_ROOM));
  const ofNodes = boundsOf(nodeBoxes);
  const centre = { x: (ofNodes.left + ofNodes.right) / 2, y: (ofNodes.top + ofNodes.bottom) / 2 };
  if (!(pane.width > 0 && pane.height > 0)) return homeAt(centre, pane, 100);
  const nameBoxes = area.names.map(nameBounds);
  const covered = [...nodeBoxes, ...nameBoxes];
  const whole = boundsOf([...covered, ...area.curves.flatMap(curveBounds)]);
  const bounds: Bounds = {
    left: whole.left - MARGIN,
    right: whole.right + MARGIN,
    top: whole.top - MARGIN,
    bottom: whole.bottom + MARGIN,
  };
  const view = viewInside(centre, bounds, pane, NO_INSETS);
  if (!isCovered(covered, pane, view)) return homeAt(view.centre, pane, view.scale);
  const chosen = CLEAR_INSETS.map((insets) => viewInside(centre, bounds, pane, insets))
    .filter((candidate) => candidate.fits)
    .reduce((best, clear) => (best === view || clear.scale > best.scale ? clear : best), view);
  return homeAt(chosen.centre, pane, chosen.scale);
}

const sameHome = (a: Home, b: Home): boolean => a.scale === b.scale && identicalBox(a.box, b.box);

/** A structurally valid drawing may still be sliding into place: the home is stable once it has not changed for REST_MS. */
export function observeHome(state: HomeSample, home: Home | null, now: number): HomeSample {
  if (!home) return { status: 'moving' };
  if (state.status === 'moving' || !sameHome(state.home, home)) return { status: 'measuring', home, since: now };
  return state.status === 'measuring' && now - state.since >= REST_MS ? { ...state, status: 'stable' } : state;
}
