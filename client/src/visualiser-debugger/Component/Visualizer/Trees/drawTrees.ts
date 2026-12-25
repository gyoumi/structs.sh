import { drawForest, type Forest } from '@/Services/compiler/drawForest';
import type { HeapEntry } from '@/Services/debugger/wasm/heap';
import {
  BinaryTreeAnnotation,
  DataStructureAnnotation,
  DataStructureType,
  UserAnnotation,
} from '@/visualiser-debugger/Types/annotationType';
import type { ProgramState } from '@/visualiser-debugger/Types/programState';
import { labelOf, namesByNode } from '@/visualiser-debugger/Component/Visualizer/Util/nodeText';
import { nodeSpot } from '@/visualiser-src/binary-search-tree-visualiser/util/helpers';

export type DrawnTrees = {
  nodes: { key: string; label: string; x: number; y: number }[];
  edges: Forest['edges'];
  /** The variables pointing at a node. Only nodes with one. */
  names: { key: string; names: string[] }[];
};

const FIRST_COLUMN_X = 100;
const DEEPEST_ROW_Y_ABOVE_LISTS = -100;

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
