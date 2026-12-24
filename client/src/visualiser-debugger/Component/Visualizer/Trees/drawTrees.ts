import { drawForest, type Forest } from '@/Services/compiler/drawForest';
import type { HeapEntry } from '@/Services/debugger/wasm/heap';
import type { Value } from '@/Services/debugger/wasm/values';
import {
  BinaryTreeAnnotation,
  DataStructureAnnotation,
  DataStructureType,
  isStackVariableLabelled,
  UserAnnotation,
} from '@/visualiser-debugger/Types/annotationType';
import type { ProgramState } from '@/visualiser-debugger/Types/programState';
import { NOT_SET } from '@/visualiser-debugger/Component/Visualizer/Util/util';
import { nodeSpot } from '@/visualiser-src/binary-search-tree-visualiser/util/helpers';

export type DrawnTrees = {
  nodes: { key: string; label: string; x: number; y: number }[];
  edges: Forest['edges'];
  /** The variables pointing at a node. Only nodes with one. */
  names: { key: string; names: string[] }[];
};

const FIRST_COLUMN_X = 100;
const DEEPEST_ROW_Y_ABOVE_LISTS = -100;
const LONGEST_LABEL = 11;

const CHAR_ESCAPES: Record<number, string> = {
  0: '\\0',
  7: '\\a',
  8: '\\b',
  9: '\\t',
  10: '\\n',
  11: '\\v',
  12: '\\f',
  13: '\\r',
  39: "\\'",
  92: '\\\\',
};

const charLabel = (code: number) => {
  const isPrintable = code >= 32 && code <= 126;
  const written = CHAR_ESCAPES[code] ?? (isPrintable ? String.fromCharCode(code) : null);
  return written === null ? String(code) : `'${written}'`;
};

const labelOf = (value: Value, isChar: boolean) => {
  if (value === null) return NOT_SET;
  const label = isChar && typeof value === 'number' ? charLabel(value) : String(value);
  return label.length > LONGEST_LABEL ? `${label.slice(0, LONGEST_LABEL - 1)}…` : label;
};

const isTree = (annotation: DataStructureAnnotation): annotation is BinaryTreeAnnotation =>
  annotation.type === DataStructureType.BinaryTree;

const placeForest = ({ nodes }: Forest, isAboveLists: boolean) => {
  const origin = nodeSpot(0, 0);
  const deepest = nodes.reduce((depth, node) => Math.max(depth, node.depth), 0);
  const rootY = isAboveLists ? DEEPEST_ROW_Y_ABOVE_LISTS - (nodeSpot(0, deepest).y - origin.y) : 0;
  return ({ column, depth }: Forest['nodes'][number]) => {
    const { x, y } = nodeSpot(column, depth);
    return { x: FIRST_COLUMN_X + x - origin.x, y: rootY + y - origin.y };
  };
};

const namesByNode = ({ variables }: ProgramState, { stackAnnotation }: UserAnnotation) => {
  const names = new Map<string, string[]>();
  Object.entries(variables).forEach(([name, variable]) => {
    if (typeof variable.value !== 'string') return;
    if (!isStackVariableLabelled(stackAnnotation, name, variable)) return;
    names.set(variable.value, [...(names.get(variable.value) ?? []), name]);
  });
  return names;
};

/** Every tree at a step, in the shared tree parts' units, or undefined when no struct is a tree. */
export const drawTrees = (
  programState: ProgramState,
  annotation: UserAnnotation
): DrawnTrees | undefined => {
  const annotations = Object.values(annotation.typeAnnotation);
  const trees = annotations.filter(isTree);
  if (trees.length === 0) return undefined;

  const { heap }: { heap: Record<string, HeapEntry> } = programState;
  const forest = drawForest(
    heap,
    trees.map(({ typeName, value, left, right }) => ({
      struct: typeName,
      value: value.name,
      left: left.name,
      right: right.name,
    }))
  );
  const holdsChars = new Set(
    trees.filter(({ value }) => value.isChar).map(({ typeName }) => typeName as string)
  );
  const placeOf = placeForest(forest, trees.length < annotations.length);
  const names = namesByNode(programState, annotation);
  return {
    nodes: forest.nodes.map((node) => ({
      key: node.key,
      label: labelOf(node.value, holdsChars.has(heap[node.key].typeName)),
      ...placeOf(node),
    })),
    edges: forest.edges,
    names: forest.nodes.flatMap(({ key }) => {
      const pointing = names.get(key);
      return pointing === undefined ? [] : [{ key, names: pointing }];
    }),
  };
};
