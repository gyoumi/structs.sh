import { asKey } from '@/Services/compiler/treeShape';
import type { HeapEntry } from '@/Services/debugger/wasm/heap';
import type { Value } from '@/Services/debugger/wasm/values';
import {
  DataStructureAnnotation,
  DataStructureType,
  LinkedListAnnotation,
  UserAnnotation,
} from '@/visualiser-debugger/Types/annotationType';
import type { ProgramState, Stack } from '@/visualiser-debugger/Types/programState';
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

const pointersIn = (value: Value): string[] => {
  if (typeof value === 'string') return [value];
  if (value === null || typeof value === 'number') return [];
  return Object.values(value).flatMap(pointersIn);
};

/** Every variable's value, from the function the run starts in to the one it's in now. */
const variablesFromOutermost = ({ variables, caller }: ProgramState): Value[] => {
  const stacks: Stack[] = [variables];
  for (let outer = caller; outer; outer = outer.caller) stacks.push(outer.variables);
  return stacks.reverse().flatMap((stack) => Object.values(stack).map(({ value }) => value));
};

const readNodes = (heap: Heap, variables: Value[], lists: Annotations): Map<string, ListNode> => {
  const entries = Object.values(heap).sort((a, b) => Number(a.addr) - Number(b.addr));
  const headed = new Set(
    entries
      .filter(({ typeName }) => !lists.has(typeName))
      .flatMap(({ value }) => Object.values(value).flatMap((field) => pointersIn(field.value)))
  );
  const pointers = variables.flatMap(pointersIn);
  const earliest = new Map(pointers.map((value, place) => [value, place] as const).reverse());
  return new Map(
    entries.flatMap(({ addr, typeName, value }) => {
      const list = lists.get(typeName);
      if (list === undefined) return [];
      const next = asKey(value[list.next.name]?.value);
      const node: ListNode = {
        key: addr,
        next: next !== null && lists.has(heap[next]?.typeName) ? next : null,
        address: Number(addr),
        isHeaded: headed.has(addr),
        variable: earliest.get(addr) ?? Infinity,
      };
      return [[addr, node] as const];
    })
  );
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

/** Every list at a step, in the shared list parts' units, or undefined when no struct is a list. */
export const drawLists = (
  programState: ProgramState,
  annotation: UserAnnotation
): DrawnLists | undefined => {
  const annotations = Object.values(annotation.typeAnnotation).filter(isList);
  if (annotations.length === 0) return undefined;

  const listsByStruct: Annotations = new Map(annotations.map((list) => [list.typeName, list]));
  const { heap }: { heap: Heap } = programState;
  const nodes = readNodes(heap, variablesFromOutermost(programState), listsByStruct);
  const lists = findListRows(nodes);
  const names = namesByNode(programState, annotation);
  const spots = placeLists(lists, names);
  const labelAt = (key: string) => {
    const { typeName, value } = heap[key];
    const { value: shown } = listsByStruct.get(typeName)!;
    const field = value[shown.name];
    const isSet = field !== undefined && !field.unset;
    return labelOf(isSet ? field.value : null, shown.typeName === 'char');
  };
  const keys = lists.flatMap(({ rows }) => rows.flatMap((row) => row.keys));
  return {
    nodes: keys.map((key) => ({ key, label: labelAt(key), ...spots.get(key)! })),
    arrows: lists.flatMap((list) => drawArrows(list, spots)),
    names: namesAt(keys, names),
  };
};
