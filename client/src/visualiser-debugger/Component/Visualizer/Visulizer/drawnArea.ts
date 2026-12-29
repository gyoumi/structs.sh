import type { FrontendState } from '../../../Types/frontendType';
import type { Coord } from '../../../Types/geometryType';
import type { DrawnLists } from '../Lists/drawLists';
import { samplesOf } from '../Lists/listArrows';
import { LIST_SCALE } from '../Lists/ListLayer';
import { listNameSpots } from '../Lists/listNameSpots';
import type { DrawnTrees } from '../Trees/drawTrees';
import { nameSpots } from '../Trees/nameSpots';
import { TREE_SCALE } from '../Trees/TreeLayer';

export type Bounds = { left: number; right: number; top: number; bottom: number };

/** What a drawing takes up, in canvas units: the middle of its nodes, the bounds of all of it, and each node or name box. */
export type DrawnArea = { centre: Coord; bounds: Bounds; covered: readonly Bounds[] };

/** A node's radius with its stroke, and the room round an arrow's line for its arrowhead. */
const NODE_ROOM = 27;
const ARROW_ROOM = 7;
/** A name's room above and below its baseline, and about the widest a letter is on average. */
const NAME_ABOVE = 14;
const NAME_BELOW = 5;
const LETTER_WIDTH = 12;
/** Canvas units left free around the whole drawing. */
const MARGIN = 6;

/** The bounds of all these parts. Goes one by one, as a long list has too many to spread into `Math.min`. */
const boundsOf = (parts: Bounds[]): Bounds =>
  parts.reduce((whole, part) => ({
    left: Math.min(whole.left, part.left),
    right: Math.max(whole.right, part.right),
    top: Math.min(whole.top, part.top),
    bottom: Math.max(whole.bottom, part.bottom),
  }));

const around = ({ x, y }: Coord, room: number): Bounds => ({
  left: x - room,
  right: x + room,
  top: y - room,
  bottom: y + room,
});

const scaled = ({ left, right, top, bottom }: Bounds, scale: number): Bounds => ({
  left: left * scale,
  right: right * scale,
  top: top * scale,
  bottom: bottom * scale,
});

const nameWidth = (name: string) => name.length * LETTER_WIDTH;

const nameBounds = (spots: ReadonlyMap<string, Coord>): Bounds[] =>
  [...spots].map(([name, { x, y }]) => ({
    left: x - nameWidth(name) / 2,
    right: x + nameWidth(name) / 2,
    top: y - NAME_ABOVE,
    bottom: y + NAME_BELOW,
  }));

const nodeBounds = ({ nodes }: DrawnTrees | DrawnLists): Bounds[] =>
  nodes.map((node) => around(node, NODE_ROOM));

const listArrowBounds = ({ arrows }: DrawnLists): Bounds[] =>
  arrows.flatMap(({ curve }) => samplesOf(curve).map((spot) => around(spot, ARROW_ROOM)));

/** Where a step's trees and lists are, or null when it draws none. */
export const drawnArea = ({ trees, lists }: FrontendState): DrawnArea | null => {
  const inCanvas = (parts: Bounds[], scale: number) => parts.map((part) => scaled(part, scale));
  const nodes = [
    ...(trees === undefined ? [] : inCanvas(nodeBounds(trees), TREE_SCALE)),
    ...(lists === undefined ? [] : inCanvas(nodeBounds(lists), LIST_SCALE)),
  ];
  if (nodes.length === 0) return null;
  const names = [
    ...(trees === undefined ? [] : inCanvas(nameBounds(nameSpots(trees, nameWidth)), TREE_SCALE)),
    ...(lists === undefined
      ? []
      : inCanvas(nameBounds(listNameSpots(lists, nameWidth)), LIST_SCALE)),
  ];
  const arrows = lists === undefined ? [] : inCanvas(listArrowBounds(lists), LIST_SCALE);
  const ofNodes = boundsOf(nodes);
  const whole = boundsOf([...nodes, ...names, ...arrows]);
  return {
    centre: { x: (ofNodes.left + ofNodes.right) / 2, y: (ofNodes.top + ofNodes.bottom) / 2 },
    bounds: {
      left: whole.left - MARGIN,
      right: whole.right + MARGIN,
      top: whole.top - MARGIN,
      bottom: whole.bottom + MARGIN,
    },
    covered: [...nodes, ...names],
  };
};
