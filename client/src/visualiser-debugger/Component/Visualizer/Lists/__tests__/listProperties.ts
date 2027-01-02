import { DataStructureType, type UserAnnotation } from '@/visualiser-debugger/Types/annotationType';
import type { ProgramState } from '@/visualiser-debugger/Types/programState';
import { crossing, distanceTo, sample } from './curveSampling';
import { type Lists, RADIUS, ARROW_END, type Spot } from './listsTestKit';

// What section 17 promises of every drawing, whatever the pointers do
// ("Arrows", "What this keeps apart" and the first paragraphs), as a list of
// faults in words. An empty list is a drawing that keeps every promise.

const DIAMETER = 2 * RADIUS;
/** How far below the node it points at an arrow from below starts keeping left of its centre. */
const NAMES_START = 55;
/** How far left of that centre it keeps, with this many arrows from below joining there. */
const leftOfTarget = (fromBelow: number) => (fromBelow <= 6 ? 18 : fromBelow <= 10 ? 17 : 15);
const RAD = Math.PI / 180;

const close = (a: number, b: number, within = 1e-6) => Math.abs(a - b) <= within;

/** The list nodes on the heap and where each one's next points, by the annotation. */
export const listNodesOf = (state: ProgramState, annotation: UserAnnotation) => {
  const lists = Object.values(annotation.typeAnnotation).flatMap((a) =>
    a.type === DataStructureType.LinkedList ? [a] : []
  );
  return Object.entries(state.heap).flatMap(([key, entry]) => {
    const list = lists.find(({ typeName }) => typeName === entry.typeName);
    if (!list) return [];
    const next = entry.value[list.next.name]?.value;
    return [{ key, next: typeof next === 'string' ? next : null }];
  });
};

/** Every way `lists` breaks a promise of section 17 for `state`. */
export const faultsOf = (
  state: ProgramState,
  annotation: UserAnnotation,
  lists: Lists
): string[] => {
  const hasListRole = Object.values(annotation.typeAnnotation).some(
    ({ type }) => type === DataStructureType.LinkedList
  );
  if (lists === undefined)
    return hasListRole ? ['undefined, though a struct is drawn as a list'] : [];
  if (!hasListRole) return ['a drawing, though no struct is drawn as a list'];

  const faults: string[] = [];
  const heapNodes = listNodesOf(state, annotation);
  const drawn = new Map(lists.nodes.map((node) => [node.key, node]));
  const name = (key: string) => `${drawn.get(key)?.label ?? '?'}@${key}`;

  // Every node drawn once, and nothing else.
  const keys = lists.nodes.map(({ key }) => key).sort();
  const expectedKeys = heapNodes.map(({ key }) => key).sort();
  if (keys.join() !== expectedKeys.join()) {
    faults.push(
      `nodes drawn [${keys.join(' ')}], but the list nodes on the heap are [${expectedKeys.join(' ')}], each once`
    );
  }
  // Every pointer to a drawn node drawn once, and nothing else.
  const arrows = lists.arrows.map(({ from, to }) => `${from}->${to}`).sort();
  const expectedArrows = heapNodes
    .filter(({ next }) => next !== null && drawn.has(next))
    .map(({ key, next }) => `${key}->${next}`)
    .sort();
  if (arrows.join() !== expectedArrows.join()) {
    faults.push(
      `arrows drawn [${arrows.join(' ')}], but the nexts that point at drawn nodes are [${expectedArrows.join(' ')}], each once`
    );
  }

  // No two nodes overlap.
  lists.nodes.forEach((a, i) =>
    lists.nodes.slice(i + 1).forEach((b) => {
      const apart = Math.hypot(a.x - b.x, a.y - b.y);
      if (apart < DIAMETER)
        faults.push(
          `${name(a.key)} and ${name(b.key)} overlap: centres ${apart.toFixed(2)} apart, under ${DIAMETER}`
        );
    })
  );

  const placed = lists.arrows.filter(({ from, to }) => drawn.has(from) && drawn.has(to));
  const paths = placed.map((arrow) => ({ arrow, points: sample(arrow.curve) }));
  const label = ({ from, to }: { from: string; to: string }) => `${name(from)}->${name(to)}`;

  // No arrow crosses another.
  paths.forEach((a, i) =>
    paths.slice(i + 1).forEach((b) => {
      const at = crossing(a.points, b.points);
      if (at)
        faults.push(
          `arrows ${label(a.arrow)} and ${label(b.arrow)} cross near (${at.x.toFixed(1)}, ${at.y.toFixed(1)})`
        );
    })
  );

  // No arrow passes through a node it doesn't join.
  paths.forEach(({ arrow, points }) =>
    lists.nodes
      .filter(({ key }) => key !== arrow.from && key !== arrow.to)
      .forEach((node) => {
        const gap = distanceTo(points, node);
        if (gap < RADIUS)
          faults.push(
            `arrow ${label(arrow)} passes through ${name(node.key)}: ${gap.toFixed(2)} from its centre, under ${RADIUS}`
          );
      })
  );

  // Arrows from below pass right of the centres of nodes in the rows between,
  // and left of the centre of the node they point at from 55 below it.
  paths.forEach(({ arrow, points }) => {
    const [from, to] = [drawn.get(arrow.from)!, drawn.get(arrow.to)!];
    if (from.y <= to.y) return;
    lists.nodes
      .filter(({ y }) => y > to.y && y < from.y)
      .forEach((node) => {
        const level = points.filter(
          (p, i) => i > 0 && (points[i - 1].y - node.y) * (p.y - node.y) <= 0
        );
        const nearest = Math.min(...level.map((p) => p.x - node.x));
        if (nearest <= 0) {
          faults.push(
            `arrow ${label(arrow)} passes ${nearest.toFixed(2)} right of ${name(node.key)}'s centre, level with it; it should pass to the right of it`
          );
        }
      });
    const fromBelow = placed.filter(
      (each) => each.to === arrow.to && drawn.get(each.from)!.y > to.y
    ).length;
    const least = leftOfTarget(fromBelow);
    const under = points.filter(({ y }) => y >= to.y + NAMES_START && y <= from.y);
    const closest = Math.min(...under.map(({ x }) => to.x - x));
    if (under.length > 0 && closest < least - 0.5) {
      faults.push(
        `arrow ${label(arrow)}, one of ${fromBelow} from below, passes ${closest.toFixed(2)} left of ${name(to.key)}'s centre from ${NAMES_START} below it; it should keep at least ${least} left`
      );
    }
  });

  // Arrows into a node: the one along its row at 180°, then those from below
  // min(45, 65 / k) degrees apart, each ending 33.5 from the centre.
  lists.nodes.forEach((node) => {
    const coming = placed
      .map((arrow) => ({ arrow, from: drawn.get(arrow.from)! }))
      .filter(
        ({ arrow, from }) => arrow.to === node.key && !(from.y === node.y && from.x >= node.x)
      );
    if (coming.length === 0) return;
    const angles = coming
      .map(({ arrow }) => {
        const end: Spot = arrow.curve[3];
        const reach = Math.hypot(end.x - node.x, end.y - node.y);
        if (!close(reach, ARROW_END, 1e-6))
          faults.push(
            `arrow ${label(arrow)} ends ${reach.toFixed(3)} from ${name(node.key)}'s centre, not ${ARROW_END}`
          );
        return (Math.atan2(end.y - node.y, end.x - node.x) / RAD + 360) % 360;
      })
      .sort((a, b) => b - a);
    const k = angles.length - 1;
    const step = k === 0 ? 0 : Math.min(45, 65 / k);
    const expected = angles.map((_, i) => 180 - i * step);
    if (!angles.every((angle, i) => close(angle, expected[i], 1e-6))) {
      faults.push(
        `arrows into ${name(node.key)} arrive at [${angles.map((a) => a.toFixed(3)).join(', ')}]°, not evenly spread from 180° as [${expected.map((a) => a.toFixed(3)).join(', ')}]°`
      );
    }
  });

  return faults;
};

/** `lists` in an order that doesn't depend on the order it was built in. */
export const canonical = (lists: Lists) =>
  lists && {
    nodes: [...lists.nodes].sort((a, b) => a.key.localeCompare(b.key)),
    arrows: [...lists.arrows].sort((a, b) => `${a.from}${a.to}`.localeCompare(`${b.from}${b.to}`)),
    names: [...lists.names].sort((a, b) => a.key.localeCompare(b.key)),
  };
