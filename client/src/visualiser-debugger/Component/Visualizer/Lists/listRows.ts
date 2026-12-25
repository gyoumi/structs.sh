import type { Spot } from './listArrows';

export type ListNode = {
  key: string;
  /** The node it points at, if that's drawn. */
  next: string | null;
  address: number;
  /** Where it was at the step before, or null if it wasn't drawn. */
  before: Spot | null;
};

export type ListRow = {
  /** Left to right. */
  keys: string[];
  /** The node in an earlier row that the last of these points at. Null for the straight row. */
  joins: string | null;
};

export type List = {
  /** Top to bottom, starting with the straight row. */
  rows: ListRow[];
  /** From 0 on the left. */
  columns: Map<string, number>;
  /** The first and last node of the circle, which the last points back to. */
  circle: { first: string; last: string } | null;
};

type Nodes = ReadonlyMap<string, ListNode>;

/** A list with its circle cut, so every node leads to `end`. */
type Outline = { end: string; circle: string[] };

/** The longest chain that ends at a node. */
type Chain = { length: number; lowestAddress: number };

/** By row, then from the left. Anything that wasn't drawn goes last. */
const comparePlaces = (a: Spot | null, b: Spot | null) => {
  if (a === null || b === null) return Number(a === null) - Number(b === null);
  return a.y - b.y || a.x - b.x;
};

const firstPlace = (keys: string[], nodes: Nodes): Spot | null =>
  keys
    .map((key) => nodes.get(key)!.before)
    .reduce((first, place) => (comparePlaces(place, first) < 0 ? place : first));

/**
 * The leftmost place on the row most of a list's nodes were on, the higher one if two had as many.
 * So a list stays put when a node from another one joins it.
 */
const mainPlace = (keys: string[], nodes: Nodes): Spot | null => {
  const rows = new Map<number, { count: number; first: Spot }>();
  keys.forEach((key) => {
    const { before } = nodes.get(key)!;
    if (before === null) return;
    const row = rows.get(before.y) ?? { count: 0, first: before };
    const first = before.x < row.first.x ? before : row.first;
    rows.set(before.y, { count: row.count + 1, first });
  });
  const [main] = [...rows.values()].sort(
    (a, b) => b.count - a.count || comparePlaces(a.first, b.first)
  );
  return main?.first ?? null;
};

/** Where a circle's row starts when none of it was drawn at the step before. */
const startByAddress = (circle: string[], nodes: Nodes): number => {
  const addresses = circle.map((key) => nodes.get(key)!.address);
  const goingUp = addresses.filter(
    (address, i) => addresses[(i + 1) % addresses.length] > address
  ).length;
  const isBuiltFrontToBack = goingUp * 2 >= circle.length;
  const first = addresses.reduce((a, b) => (isBuiltFrontToBack ? Math.min(a, b) : Math.max(a, b)));
  return addresses.indexOf(first);
};

/** Turns a circle so its row starts with the same node as at the step before. */
const turnCircle = (circle: string[], nodes: Nodes): string[] => {
  const place = firstPlace(circle, nodes);
  const start =
    place === null
      ? startByAddress(circle, nodes)
      : circle.findIndex((key) => nodes.get(key)!.before === place);
  return [...circle.slice(start), ...circle.slice(0, start)];
};

/** One outline for each list, by the lowest address in it. */
const findLists = (nodes: Nodes): Outline[] => {
  const lists: Outline[] = [];
  const found = new Set<string>();
  nodes.forEach(({ key: start }) => {
    const path = new Set<string>();
    let key: string | null = start;
    while (key !== null && !found.has(key) && !path.has(key)) {
      path.add(key);
      key = nodes.get(key)!.next;
    }
    path.forEach((walked) => found.add(walked));
    const walked = [...path];
    if (key === null) {
      lists.push({ end: walked[walked.length - 1], circle: [] });
    } else if (path.has(key)) {
      const circle = turnCircle(walked.slice(walked.indexOf(key)), nodes);
      lists.push({ end: circle[circle.length - 1], circle });
    }
  });
  return lists;
};

const findPointing = (nodes: Nodes): Map<string, string[]> => {
  const pointing = new Map([...nodes.keys()].map((key) => [key, [] as string[]]));
  nodes.forEach(({ key, next }) => {
    if (next !== null) pointing.get(next)!.push(key);
  });
  return pointing;
};

/** The nodes pointing at each one of a list, the one on its own row first, and how far each is from the end. */
const orderPointing = (
  { end, circle }: Outline,
  nodes: Nodes,
  pointing: ReadonlyMap<string, string[]>
) => {
  const onCircle = new Set(circle);
  const distance = new Map([[end, 0]]);
  distance.forEach((steps, key) => {
    pointing.get(key)!.forEach((from) => {
      if (from !== end) distance.set(from, steps + 1);
    });
  });

  const ordered = new Map<string, string[]>();
  const chains = new Map<string, Chain>();

  /** How far left the longest chain ending at `from` was on the row `joined` was on, or Infinity. */
  const placeOnRowBefore = (from: string, joined: ListNode) => {
    let furthestLeft = Infinity;
    let key: string | undefined = from;
    while (key !== undefined) {
      const { before } = nodes.get(key)!;
      if (before !== null && before.y === joined.before?.y) {
        furthestLeft = Math.min(furthestLeft, before.x);
      }
      [key] = ordered.get(key)!;
    }
    return furthestLeft;
  };

  const goesBefore = (a: string, b: string, joined: ListNode) => {
    const [chainA, chainB] = [chains.get(a)!, chains.get(b)!];
    if (chainA.length !== chainB.length) return chainB.length - chainA.length;
    const [placeA, placeB] = [placeOnRowBefore(a, joined), placeOnRowBefore(b, joined)];
    if (placeA !== placeB) return placeA - placeB;
    return (
      comparePlaces(nodes.get(a)!.before, nodes.get(b)!.before) ||
      chainA.lowestAddress - chainB.lowestAddress
    );
  };

  [...distance.keys()].reverse().forEach((key) => {
    const node = nodes.get(key)!;
    const into = pointing
      .get(key)!
      .filter((from) => from !== end)
      .sort((a, b) => Number(onCircle.has(b)) - Number(onCircle.has(a)) || goesBefore(a, b, node));
    ordered.set(key, into);
    const longest = chains.get(into[0]);
    chains.set(key, {
      length: 1 + (longest?.length ?? 0),
      lowestAddress: Math.min(node.address, longest?.lowestAddress ?? Infinity),
    });
  });
  return { ordered, distance };
};

const splitIntoRows = (end: string, ordered: ReadonlyMap<string, string[]>): ListRow[] => {
  const rows: ListRow[] = [];
  const pending: { last: string; joins: string | null }[] = [{ last: end, joins: null }];
  while (pending.length > 0) {
    const { last, joins } = pending.pop()!;
    const fromLast: string[] = [];
    let key: string | undefined = last;
    while (key !== undefined) {
      fromLast.push(key);
      [key] = ordered.get(key)!;
    }
    rows.push({ keys: [...fromLast].reverse(), joins });
    // The last one added is the next row, so the leftmost node's longest chain is added last.
    fromLast.forEach((joined) => {
      const others = ordered.get(joined)!.slice(1);
      others.reverse().forEach((other) => pending.push({ last: other, joins: joined }));
    });
  }
  return rows;
};

/**
 * Every list, in rows that fit under each other, in the order they were in at the step before.
 * `nodes` are by key, lowest address first, which is the order of lists that weren't drawn then.
 */
export const findListRows = (nodes: ReadonlyMap<string, ListNode>): List[] => {
  const pointing = findPointing(nodes);
  return findLists(nodes)
    .map((outline) => {
      const { ordered, distance } = orderPointing(outline, nodes, pointing);
      const furthest = [...distance.values()].reduce((a, b) => Math.max(a, b));
      const circle =
        outline.circle.length === 0 ? null : { first: outline.circle[0], last: outline.end };
      return {
        place: mainPlace([...distance.keys()], nodes),
        list: {
          rows: splitIntoRows(outline.end, ordered),
          columns: new Map([...distance].map(([key, steps]) => [key, furthest - steps])),
          circle,
        },
      };
    })
    .sort((a, b) => comparePlaces(a.place, b.place))
    .map(({ list }) => list);
};
