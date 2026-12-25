/** A list node, and what decides which of two equally long chains goes first. */
export type ListNode = {
  key: string;
  /** The node it points at, if that's drawn. */
  next: string | null;
  address: number;
  /** Whether a struct that isn't a list node points at it. */
  isHeaded: boolean;
  /** The place of the earliest variable pointing at it, outermost function first, or Infinity. */
  variable: number;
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
type Chain = Omit<ListNode, 'key' | 'next'> & { length: number };

const goesBefore = (a: Chain, b: Chain) =>
  b.length - a.length ||
  Number(b.isHeaded) - Number(a.isHeaded) ||
  // Two chains no variable points into have Infinity each, which don't subtract.
  (a.variable === b.variable ? 0 : a.variable - b.variable) ||
  a.address - b.address;

const extend = (chain: Chain | undefined, node: ListNode): Chain => ({
  length: 1 + (chain?.length ?? 0),
  isHeaded: node.isHeaded || (chain?.isHeaded ?? false),
  variable: Math.min(node.variable, chain?.variable ?? Infinity),
  address: Math.min(node.address, chain?.address ?? Infinity),
});

/**
 * Turns a circle so it ends with the node its row ends with. That's worked out from the addresses
 * alone, so the row stays put as variables move round the circle.
 */
const turnCircle = (circle: string[], nodes: Nodes): string[] => {
  const addresses = circle.map((key) => nodes.get(key)!.address);
  const goingUp = addresses.filter(
    (address, i) => addresses[(i + 1) % addresses.length] > address
  ).length;
  const isBuiltFrontToBack = goingUp * 2 >= circle.length;
  const first = addresses.reduce((a, b) => (isBuiltFrontToBack ? Math.min(a, b) : Math.max(a, b)));
  const start = addresses.indexOf(first);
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

const findPrevious = (nodes: Nodes): Map<string, string[]> => {
  const previous = new Map([...nodes.keys()].map((key) => [key, [] as string[]]));
  nodes.forEach(({ key, next }) => {
    if (next !== null) previous.get(next)!.push(key);
  });
  return previous;
};

/** The nodes pointing at each one of a list, the one on its own row first, and how far each is from the end. */
const orderPrevious = (
  { end, circle }: Outline,
  nodes: Nodes,
  previous: ReadonlyMap<string, string[]>
) => {
  const onCircle = new Set(circle);
  const distance = new Map([[end, 0]]);
  distance.forEach((steps, key) => {
    previous.get(key)!.forEach((from) => {
      if (from !== end) distance.set(from, steps + 1);
    });
  });

  const ordered = new Map<string, string[]>();
  const chains = new Map<string, Chain>();
  [...distance.keys()].reverse().forEach((key) => {
    const into = previous
      .get(key)!
      .filter((from) => from !== end)
      .sort(
        (a, b) =>
          Number(onCircle.has(b)) - Number(onCircle.has(a)) ||
          goesBefore(chains.get(a)!, chains.get(b)!)
      );
    ordered.set(key, into);
    chains.set(key, extend(chains.get(into[0]), nodes.get(key)!));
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

/** Every list, in rows that fit under each other. `nodes` are by key, lowest address first. */
export const findListRows = (nodes: ReadonlyMap<string, ListNode>): List[] => {
  const previous = findPrevious(nodes);
  return findLists(nodes).map((outline) => {
    const { ordered, distance } = orderPrevious(outline, nodes, previous);
    const furthest = [...distance.values()].reduce((a, b) => Math.max(a, b));
    return {
      rows: splitIntoRows(outline.end, ordered),
      columns: new Map([...distance].map(([key, steps]) => [key, furthest - steps])),
      circle: outline.circle.length === 0 ? null : { first: outline.circle[0], last: outline.end },
    };
  });
};
