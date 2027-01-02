import { asKey } from '@/Services/compiler/treeShape';
import type { HeapEntry } from '@/Services/debugger/wasm/heap';
import type { Value } from '@/Services/debugger/wasm/values';
import {
  DataStructureAnnotation,
  DataStructureType,
  LinkedListAnnotation,
  UserAnnotation,
} from '@/visualiser-debugger/Types/annotationType';
import type { ProgramState } from '@/visualiser-debugger/Types/programState';
import {
  labelOf,
  namesAt,
  namesByNode,
  type NodeNames,
} from '@/visualiser-debugger/Component/Visualizer/Util/nodeText';
import { nodePathWidth } from '@/visualiser-src/linked-list-visualiser/util/constants';
import {
  arrowBack,
  type Curve,
  joiningArrow,
  roomAbove,
  type Spot,
  straightArrow,
} from './listArrows';
import { findListRows, type List, type ListNode, type ListRow } from './listRows';

export type DrawnLists = {
  nodes: ({ key: string; label: string } & Spot)[];
  arrows: { from: string; to: string; curve: Curve }[];
  /** The variables pointing at a node. Only nodes with one. */
  names: NodeNames[];
};

/** What a step needs from the drawing of the step before. */
export type PlacesBefore = { nodes: ({ key: string } & Spot)[] };

type Heap = Record<string, HeapEntry>;
type Annotations = ReadonlyMap<string, LinkedListAnnotation>;
type Names = ReadonlyMap<string, string[]>;

const FIRST_COLUMN_X = 100;
const FIRST_ROW_Y = 25;
const ROOM_FOR_TWO_NAMES = 98;
const ROOM_FOR_ANOTHER_NAME = 20;
const GAP_BETWEEN_ROWS = 21;
const ROOM_ABOVE_JOINING_ROW = 26;

const isList = (annotation: DataStructureAnnotation): annotation is LinkedListAnnotation =>
  annotation.type === DataStructureType.LinkedList;

type NodeFields = { label: string; next: string | null };

/** A list node can share its address with a struct that starts with it. Prefer the outer role. */
const nodeAt = (entry: HeapEntry, lists: Annotations): NodeFields | null => {
  const own = lists.get(entry.typeName);
  if (own) {
    const field = entry.value[own.value.name];
    const next = entry.value[own.next.name];
    if (!field || !next) return null;
    return {
      label: labelOf(field.unset ? null : field.value, own.value.isChar),
      next: asKey(next.value),
    };
  }

  let fields: Record<string, Value> | undefined;
  for (let start = entry.startsWith; start; start = start.startsWith) {
    let inner: Value = fields ? fields[start.field] : entry.value[start.field].value;
    while (Array.isArray(inner)) [inner] = inner;
    if (inner === null || typeof inner !== 'object') return null;
    fields = inner;
    const list = lists.get(start.typeName);
    if (list) {
      const value = fields[list.value.name];
      const next = fields[list.next.name];
      if (value === undefined || next === undefined) return null;
      return { label: labelOf(value, list.value.isChar), next: asKey(next) };
    }
  }
  return null;
};

const readNodes = (heap: Heap, lists: Annotations, previous: PlacesBefore | undefined) => {
  const spotsBefore = new Map(previous?.nodes.map(({ key, x, y }) => [key, { x, y }]));
  const nodes = new Map<string, ListNode & { label: string }>();
  Object.values(heap)
    .sort((a, b) => Number(a.addr) - Number(b.addr))
    .forEach((entry) => {
      const fields = nodeAt(entry, lists);
      if (!fields) return;
      const key = entry.addr;
      nodes.set(key, {
        key,
        ...fields,
        address: Number(key),
        before: spotsBefore.get(key) ?? null,
      });
    });
  nodes.forEach((node) => {
    if (node.next !== null && !nodes.has(node.next)) node.next = null;
  });
  return nodes;
};

const columnsCrossed = ({ circle, columns }: List) =>
  circle === null ? 0 : columns.get(circle.last)! - columns.get(circle.first)!;

const roomBelow = ({ keys }: ListRow, names: Names) => {
  const most = keys.reduce((count, key) => Math.max(count, names.get(key)?.length ?? 0), 2);
  return ROOM_FOR_TWO_NAMES + ROOM_FOR_ANOTHER_NAME * (most - 2);
};

const placeLists = (lists: List[], names: Names): Map<string, Spot> => {
  const spots = new Map<string, Spot>();
  // Where the row above ends. The first list has just the room for the lowest arrow back over it.
  let bottom = FIRST_ROW_Y - roomAbove(0) - GAP_BETWEEN_ROWS;
  lists.forEach((list) => {
    list.rows.forEach((row) => {
      const above = row.joins === null ? roomAbove(columnsCrossed(list)) : ROOM_ABOVE_JOINING_ROW;
      const y = bottom + GAP_BETWEEN_ROWS + above;
      row.keys.forEach((key) => {
        spots.set(key, { x: FIRST_COLUMN_X + nodePathWidth * list.columns.get(key)!, y });
      });
      bottom = y + roomBelow(row, names);
    });
  });
  return spots;
};

const drawArrows = (list: List, spots: ReadonlyMap<string, Spot>): DrawnLists['arrows'] => {
  const spotOf = (key: string) => spots.get(key)!;
  const joining = new Map<string, string[]>();
  list.rows.forEach(({ keys, joins }) => {
    if (joins === null) return;
    const last = keys[keys.length - 1];
    if (joining.has(joins)) joining.get(joins)!.push(last);
    else joining.set(joins, [last]);
  });
  const alongRows = list.rows.flatMap(({ keys }) =>
    keys.slice(1).map((to, i) => ({
      from: keys[i],
      to,
      curve: straightArrow(spotOf(keys[i]), spotOf(to)),
    }))
  );
  const fromBelow = [...joining].flatMap(([to, froms]) =>
    froms.map((from, i) => ({
      from,
      to,
      curve: joiningArrow(spotOf(from), spotOf(to), i + 1, froms.length),
    }))
  );
  if (list.circle === null) return [...alongRows, ...fromBelow];
  const { first, last } = list.circle;
  const back = arrowBack(spotOf(last), spotOf(first), columnsCrossed(list));
  return [...alongRows, ...fromBelow, { from: last, to: first, curve: back }];
};

/**
 * Every list at a step, in the shared list parts' units, or undefined when no struct is a list.
 * `previous` is what this returned for the step before, so nothing moves without a reason.
 */
export const drawLists = (
  programState: ProgramState,
  annotation: UserAnnotation,
  previous?: PlacesBefore
): DrawnLists | undefined => {
  const annotations = Object.values(annotation.typeAnnotation).filter(isList);
  if (annotations.length === 0) return undefined;

  const listsByStruct: Annotations = new Map(annotations.map((list) => [list.typeName, list]));
  const { heap }: { heap: Heap } = programState;
  const nodes = readNodes(heap, listsByStruct, previous);
  const lists = findListRows(nodes);
  const names = namesByNode(programState, annotation);
  const spots = placeLists(lists, names);
  const keys = lists.flatMap(({ rows }) => rows.flatMap((row) => row.keys));
  return {
    nodes: keys.map((key) => ({ key, label: nodes.get(key)!.label, ...spots.get(key)! })),
    arrows: lists.flatMap((list) => drawArrows(list, spots)),
    names: namesAt(keys, names),
  };
};
