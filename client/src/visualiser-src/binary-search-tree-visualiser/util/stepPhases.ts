import type {
  DrawnEdge,
  DrawnNode,
  EdgeEnd,
  NodeTone,
  TreeStep,
} from '../../../Services/compiler/treeSteps';
import { turnedEdges, turningStages } from './turnedEdges';

/** The tree as drawn at one step, or at rest before the first. */
export type Drawing = Pick<TreeStep, 'nodes' | 'edges'>;

export type Side = DrawnEdge['side'];

type EdgeRef = { from: string; side: Side };

export type Motion =
  | { kind: 'tone'; key: string; tone: NodeTone }
  /** Fades a node's label over to its new value. */
  | { kind: 'value'; key: string; from: number; to: number }
  /** `hidden` when the edge wasn't drawn before, so it appears as it lights. */
  | ({ kind: 'lightEdge'; hidden: boolean } & EdgeRef)
  | ({ kind: 'unlightEdge' } & EdgeRef)
  | { kind: 'create'; key: string; tone: NodeTone }
  | { kind: 'free'; key: string }
  | ({ kind: 'hideEdge' } & EdgeRef)
  | ({ kind: 'moveEdge'; end: EdgeEnd } & EdgeRef)
  /** Puts a hidden line in place at once, before `showEdge` fades it in. */
  | ({ kind: 'placeEdge'; end: EdgeEnd } & EdgeRef)
  | ({ kind: 'showEdge' } & EdgeRef)
  | { kind: 'layout' }
  | { kind: 'plain' };

/** Motions that play together. A step's phases play one after another. */
export type Phase = Motion[];

/** The stage's target bounds: left as they were, or fitted to these nodes. */
export type BoundsChange = { kind: 'keep' } | { kind: 'fit'; nodes: DrawnNode[] };

/** Part of a step: the tree after it, and the phases that get there. */
export type Stage = {
  drawing: Drawing;
  phases: Phase[];
  /** Nodes an insert compares with in this stage: ones that were plain and are now outlined or red. */
  passed: number;
  /** Edges that turned round, as one does in every rotation. */
  rotated: number;
  bounds: BoundsChange;
};

/** A step's stages, one after another: only a rotation has more than one. */
export type StepPlan = Stage[];

type LinkChange =
  | { kind: 'move'; edge: DrawnEdge }
  | { kind: 'hide'; edge: DrawnEdge }
  | { kind: 'reveal'; edge: DrawnEdge };

type Place = { at: 'spot'; column: number; depth: number } | { at: 'missing' };

const SIDE_ORDER: Side[] = ['right', 'left'];

const edgeId = ({ from, side }: EdgeRef) => `${from} ${side}`;

const byKey = (nodes: DrawnNode[]) => new Map(nodes.map((node) => [node.key, node]));

const byEdge = (edges: DrawnEdge[]) => new Map(edges.map((edge) => [edgeId(edge), edge]));

const placeOf = (end: EdgeEnd, nodes: Map<string, DrawnNode>): Place => {
  switch (end.at) {
    case 'node': {
      const node = nodes.get(end.key);
      return node === undefined
        ? { at: 'missing' }
        : { at: 'spot', column: node.column, depth: node.depth };
    }
    case 'gap':
      return { at: 'spot', column: end.column, depth: end.depth };
    case 'missing':
      return { at: 'missing' };
    default:
      return end satisfies never;
  }
};

const samePlace = (a: Place, b: Place) =>
  a.at === 'missing' || b.at === 'missing'
    ? a.at === b.at
    : a.column === b.column && a.depth === b.depth;

const isResting = (drawing: Drawing) =>
  drawing.nodes.every((node) => node.tone === 'plain') && drawing.edges.every((edge) => !edge.lit);

const freedKeys = (before: Drawing, after: Drawing) => {
  const now = byKey(after.nodes);
  return before.nodes.filter((node) => !now.has(node.key)).map((node) => node.key);
};

const createdNodes = (before: Drawing, after: Drawing) => {
  const was = byKey(before.nodes);
  return after.nodes.filter((node) => !was.has(node.key));
};

/** Outlined, or red at a duplicate, on the way down. A node already passed can light on the way back up. */
const justPassed = (before: Drawing, after: Drawing) => {
  const was = byKey(before.nodes);
  return after.nodes.filter(
    ({ key, tone }) => (tone === 'outline' || tone === 'red') && was.get(key)?.tone === 'plain'
  );
};

const anyMoved = (before: Drawing, after: Drawing) => {
  const was = byKey(before.nodes);
  return after.nodes.some((node) => {
    const old = was.get(node.key);
    return old !== undefined && (old.column !== node.column || old.depth !== node.depth);
  });
};

const linkChanges = (before: Drawing, after: Drawing): LinkChange[] => {
  const freed = new Set(freedKeys(before, after));
  const edgesBefore = byEdge(before.edges);
  const edgesAfter = byEdge(after.edges);
  const nodesBefore = byKey(before.nodes);
  const nodesAfter = byKey(after.nodes);
  const changes: LinkChange[] = [];
  after.edges.forEach((edge) => {
    const old = edgesBefore.get(edgeId(edge));
    if (old === undefined) {
      if (!edge.lit) changes.push({ kind: 'reveal', edge });
    } else if (!samePlace(placeOf(old.end, nodesBefore), placeOf(edge.end, nodesAfter))) {
      changes.push({ kind: 'move', edge });
    }
  });
  before.edges.forEach((edge) => {
    if (!edgesAfter.has(edgeId(edge)) && !freed.has(edge.from)) {
      changes.push({ kind: 'hide', edge });
    }
  });
  const columnOf = (key: string) => nodesAfter.get(key)?.column ?? 0;
  return changes.sort(
    (a, b) =>
      columnOf(b.edge.from) - columnOf(a.edge.from) ||
      SIDE_ORDER.indexOf(a.edge.side) - SIDE_ORDER.indexOf(b.edge.side)
  );
};

const ref = ({ from, side }: EdgeRef): EdgeRef => ({ from, side });

/** One phase per link, from the rightmost parent to the leftmost, right before left. */
const linkPhases = (changes: LinkChange[]): Phase[] =>
  changes.flatMap((change): Phase[] => {
    switch (change.kind) {
      case 'move':
        return [[{ kind: 'moveEdge', end: change.edge.end, ...ref(change.edge) }]];
      case 'hide':
        return [[{ kind: 'hideEdge', ...ref(change.edge) }]];
      case 'reveal':
        return [
          [{ kind: 'placeEdge', end: change.edge.end, ...ref(change.edge) }],
          [{ kind: 'showEdge', ...ref(change.edge) }],
        ];
      default:
        return change satisfies never;
    }
  });

/** Links that change while the whole tree is laid out again: the layout moves every line. */
const linksWithLayout = (changes: LinkChange[]): Motion[] =>
  changes.flatMap((change): Motion[] => {
    switch (change.kind) {
      case 'move':
        return [];
      case 'hide':
        return [{ kind: 'hideEdge', ...ref(change.edge) }];
      case 'reveal':
        return [{ kind: 'showEdge', ...ref(change.edge) }];
      default:
        return change satisfies never;
    }
  });

const valueMotions = (before: Drawing, after: Drawing): Motion[] => {
  const nodesBefore = byKey(before.nodes);
  return after.nodes.flatMap(({ key, value }): Motion[] => {
    const old = nodesBefore.get(key);
    return old === undefined || old.value === value
      ? []
      : [{ kind: 'value', key, from: old.value, to: value }];
  });
};

const lookMotions = (before: Drawing, after: Drawing): Motion[] => {
  const nodesBefore = byKey(before.nodes);
  const edgesBefore = byEdge(before.edges);
  const tones: Motion[] = after.nodes
    .filter((node) => {
      const old = nodesBefore.get(node.key);
      return old !== undefined && old.tone !== node.tone;
    })
    .map(({ key, tone }) => ({ kind: 'tone', key, tone }));
  const edges = after.edges.flatMap((edge): Motion[] => {
    const old = edgesBefore.get(edgeId(edge));
    if (edge.lit === (old?.lit ?? false)) return [];
    return [
      edge.lit
        ? { kind: 'lightEdge', hidden: old === undefined, ...ref(edge) }
        : { kind: 'unlightEdge', ...ref(edge) },
    ];
  });
  return [...tones, ...edges];
};

/** The tones and lit edges a step already has, set again so the step keeps its time. */
const sameTones = (drawing: Drawing): Motion[] => [
  ...drawing.nodes
    .filter((node) => node.tone !== 'plain')
    .map(({ key, tone }): Motion => ({ kind: 'tone', key, tone })),
  ...drawing.edges
    .filter((edge) => edge.lit)
    .map((edge): Motion => ({ kind: 'lightEdge', hidden: false, ...ref(edge) })),
];

const stepPhases = (before: Drawing, after: Drawing, closeUp: boolean): Phase[] => {
  const created = createdNodes(before, after);
  const relaidOut = closeUp || created.length > 0 || anyMoved(before, after);
  const changes = linkChanges(before, after);
  const together: Motion[] = [
    ...created.map(({ key, tone }): Motion => ({ kind: 'create', key, tone })),
    ...freedKeys(before, after).map((key): Motion => ({ kind: 'free', key })),
    ...(relaidOut && !closeUp && created.length === 0 ? [{ kind: 'layout' } as const] : []),
    ...valueMotions(before, after),
    ...(isResting(after) ? [{ kind: 'plain' } as const] : lookMotions(before, after)),
    ...(relaidOut ? linksWithLayout(changes) : []),
  ];
  const [firstLinks = [], ...laterLinks] = relaidOut ? [] : linkPhases(changes);
  const main: Phase[] = [[...together, ...firstLinks], ...laterLinks];
  const nothingChanged = main[0].length === 0;
  if (closeUp) return [[{ kind: 'layout' }], ...(nothingChanged ? [] : main)];
  return nothingChanged ? [sameTones(after)] : main;
};

/** For each step that creates a node, the step that sets the stage's bounds for it. */
const boundsSteps = (drawings: Drawing[], steps: TreeStep[]): Map<number, DrawnNode[]> => {
  const fits = new Map<number, DrawnNode[]>();
  steps.forEach((step, index) => {
    const created = createdNodes(drawings[index], step);
    if (created.length === 0) return;
    const keys = new Set(created.map((node) => node.key));
    const parent = step.edges.find((edge) => edge.end.at === 'node' && keys.has(edge.end.key));
    const toned =
      parent === undefined
        ? -1
        : steps.findIndex(
            (later, at) =>
              at <= index &&
              justPassed(drawings[at], later).some((node) => node.key === parent.from)
          );
    fits.set(toned === -1 ? index : toned, step.nodes);
  });
  return fits;
};

/** How to play `steps` from the tree at `rest`: each step compared with the one before it. */
export const planSteps = (rest: Drawing, steps: TreeStep[]): StepPlan[] => {
  const drawings: Drawing[] = [rest, ...steps];
  const fits = boundsSteps(drawings, steps);
  return steps.map((step, index): StepPlan => {
    const before = drawings[index];
    const turned = turnedEdges(before, step);
    const turning = turningStages(before, step, turned);
    // A tree that lost a node closes up in the last step.
    const closeUp =
      index === steps.length - 1 &&
      drawings.some((drawing, at) => at < index && freedKeys(drawing, drawings[at + 1]).length > 0);
    const fit = turned.length > 0 ? step.nodes : fits.get(index);
    return [
      ...turning.map(
        (drawing, at): Stage => ({
          drawing,
          phases: stepPhases(turning[at - 1] ?? before, drawing, false),
          passed: 0,
          rotated: 0,
          bounds: { kind: 'keep' },
        })
      ),
      {
        drawing: step,
        phases: stepPhases(turning.at(-1) ?? before, step, closeUp),
        passed: justPassed(before, step).length,
        rotated: turned.length,
        bounds: fit === undefined ? { kind: 'keep' } : { kind: 'fit', nodes: fit },
      },
    ];
  });
};
