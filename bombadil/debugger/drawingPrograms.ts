// The drawing expected at a line for the drawing spec (2c.4): for a generated
// program from its own text (drawingHeap.ts), for an unedited known program
// from tables worked out by hand from e2e/programs/*.c. Pure, unit tested in Node.
import { expectedDrawingFor, type ExpectedDrawing, type NodeConfig } from './drawingGraph.ts';
import { heapAt } from './drawingHeap.ts';
import type { BinaryGraph } from './drawingNames.ts';
import { isDrawingSource } from './drawingProgram.ts';
import { PROGRAM_SOURCES } from './programs.ts';

/** The file the spec writes its programs into. */
export const DRAWING_FILE = 'drawing.c';

const treeGraph = (
  nodes: readonly [string, readonly string[]][],
  edges: readonly [number, number, 'left' | 'right'][],
): ExpectedDrawing => ({
  mode: 'tree',
  graph: {
    nodes: nodes.map(([text, names]) => ({ text, names })),
    edges: edges.map(([from, to, side]) => ({ from, to, side })),
  } satisfies BinaryGraph,
});

const listOf = (trees: readonly string[]): ExpectedDrawing => (trees.length === 0 ? { mode: 'empty' } : { mode: 'list', trees });

type Known =
  | { role: 'linkedList'; field: 'next'; steps: Readonly<Record<number, ExpectedDrawing>> }
  | { role: 'binaryTree'; left: 'left'; right: 'right'; steps: Readonly<Record<number, ExpectedDrawing>> };

/**
 * By source line of main, the drawing at that line with the program's default
 * configuration, for every line at which the picture is the same whenever shown.
 */
const KNOWN: Readonly<Record<string, Known>> = {
  'bst.c': {
    role: 'binaryTree',
    left: 'left',
    right: 'right',
    steps: {
      26: { mode: 'empty' },
      27: { mode: 'empty' },
      28: treeGraph([['5', ['tree']]], []),
      29: treeGraph([['5', ['tree']], ['3', []]], [[0, 1, 'left']]),
      30: treeGraph([['5', ['tree']], ['3', []], ['8', []]], [[0, 1, 'left'], [0, 2, 'right']]),
      31: treeGraph([['5', ['tree']], ['3', []], ['8', []]], [[0, 1, 'left'], [0, 2, 'right']]),
    },
  },
  // Three prepends, reverse at 37, delete_first at 38.
  'delete.c': {
    role: 'linkedList',
    field: 'next',
    steps: {
      33: listOf([]),
      34: listOf([]),
      35: listOf(['3<-list']),
      36: listOf(['3(2<-list)']),
      37: listOf(['3(2(1<-list))']),
      38: listOf(['1(2(3<-list))']),
      39: listOf(['1(2<-list)']),
      40: listOf(['1(2<-list)']),
    },
  },
  'append.c': {
    role: 'linkedList',
    field: 'next',
    steps: {
      28: listOf([]),
      29: listOf([]),
      30: listOf(['1<-list']),
      31: listOf(['2(1<-list)']),
      32: listOf(['3(2(1<-list))']),
    },
  },
  // Line 17 is the loop, shown once per turn: left out.
  'loop_prepend.c': {
    role: 'linkedList',
    field: 'next',
    steps: {
      16: listOf([]),
      18: listOf(['1(2(3<-list))']),
      19: listOf(['1(2(3<-list))', '8(9<-other)']),
      20: listOf(['1(2(3<-list))', '8(9<-other)']),
    },
  },
};

export const KNOWN_PROGRAMS: readonly string[] = Object.keys(KNOWN);

/** The drawing expected at this line, or null when not known. */
export function treesAt(name: string, text: string, line: number, config: NodeConfig | null): ExpectedDrawing | null {
  if (config === null) return null;
  if (isDrawingSource(text)) {
    const heap = heapAt(text, line);
    return heap && expectedDrawingFor(heap, config);
  }
  const known = Object.hasOwn(KNOWN, name) ? KNOWN[name] : null;
  if (!known || text !== PROGRAM_SOURCES[name]) return null;
  const matches =
    known.role === 'linkedList'
      ? config.role === 'linkedList' && config.next === known.field
      : config.role === 'binaryTree' && config.left === known.left && config.right === known.right;
  if (!matches) return null;
  return Object.hasOwn(known.steps, line) ? known.steps[line] : null;
}
