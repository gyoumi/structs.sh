import { actualNodeDiameter, markerLength } from '@/visualiser-src/common/constants';
import { nodePathWidth } from '@/visualiser-src/linked-list-visualiser/util/constants';

export type Spot = { x: number; y: number };

/** A cubic: its start, two control points, and the middle of its arrowhead. */
export type Curve = [Spot, Spot, Spot, Spot];

const NODE_RADIUS = actualNodeDiameter / 2;
const ARROW_END_RADIUS = NODE_RADIUS + markerLength / 2;

/** The room an arrow back takes above its row at its lowest, and where its control point is then. */
const LOWEST_ROOM_ABOVE = 63;
const LOWEST_CONTROL_ABOVE = 105;

/** The lanes arrows from below go up in, between a column's nodes and the next one's. */
const FIRST_LANE = 40;
const LANES_WIDTH = 34;
const LANE_BEND = 14;

/** How far arrows from below spread round a node from the straight one, and the widest gap. */
const SPREAD = 65;
const WIDEST_GAP = 45;

const CURVE_SAMPLES = 96;

const inRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** The spot at an angle round `centre`: 180° is to its left, 90° straight down. */
const spotAround = (centre: Spot, degrees: number, distance: number): Spot => ({
  x: centre.x + distance * Math.cos(inRadians(degrees)),
  y: centre.y + distance * Math.sin(inRadians(degrees)),
});

const partWay = (from: Spot, to: Spot, share: number): Spot => ({
  x: from.x + (to.x - from.x) * share,
  y: from.y + (to.y - from.y) * share,
});

export const straightArrow = (from: Spot, to: Spot): Curve => {
  const start = spotAround(from, 0, NODE_RADIUS);
  const end = spotAround(to, 180, ARROW_END_RADIUS);
  return [start, partWay(start, end, 1 / 3), partWay(start, end, 2 / 3), end];
};

/** The arrow from the last node of the `nth` row, from 1, of `count` that join at `to` from below. */
export const joiningArrow = (from: Spot, to: Spot, nth: number, count: number): Curve => {
  const angle = 180 - Math.min(WIDEST_GAP, SPREAD / count) * nth;
  const lane = FIRST_LANE + (LANES_WIDTH * nth) / (count + 1);
  const toLane = (nodePathWidth - lane) / -Math.cos(inRadians(angle));
  return [
    spotAround(from, 0, NODE_RADIUS),
    { x: from.x + lane + LANE_BEND, y: from.y },
    spotAround(to, angle, toLane),
    spotAround(to, angle, ARROW_END_RADIUS),
  ];
};

const controlAbove = (columnsCrossed: number) =>
  Math.max(LOWEST_CONTROL_ABOVE, 22 + 10 * columnsCrossed);

/** The room above a row for an arrow back over this many columns, whether or not it has one. */
export const roomAbove = (columnsCrossed: number) =>
  LOWEST_ROOM_ABOVE + (controlAbove(columnsCrossed) - LOWEST_CONTROL_ABOVE) / 2;

/** The arrow from the last node of a circle back to its first. */
export const arrowBack = (from: Spot, to: Spot, columnsCrossed: number): Curve => {
  const start = spotAround(from, 225, NODE_RADIUS);
  const end = spotAround(to, 315, ARROW_END_RADIUS);
  const control = { x: (from.x + to.x) / 2, y: from.y - controlAbove(columnsCrossed) };
  return [start, partWay(start, control, 2 / 3), partWay(end, control, 2 / 3), end];
};

const cubicAt = ([p0, p1, p2, p3]: Curve, t: number): Spot => {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
};

/** Spots along a curve, close enough together to stand for all of it. */
export const samplesOf = (curve: Curve): Spot[] =>
  Array.from({ length: CURVE_SAMPLES + 1 }, (_, i) => cubicAt(curve, i / CURVE_SAMPLES));
