import { withCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import type GraphicalBSTNode from '@/visualiser-src/binary-search-tree-visualiser/data-structure/GraphicalBSTNode';
import { operationOf, sessionWith } from '@/Services/compiler/__tests__/treeStepsTestKit';
import {
  COMPILED,
  type CompareOptions,
  compareTimelines,
  compareTrees,
  compiledProducer,
  compiledSteps,
  describeInput,
  describeOp,
  drawingOf,
  freshStages,
  loadedTree,
  onPage,
  type Op,
  PAGE,
  playOn,
} from './bstStepParity';

// Whole cases for the BSTStepAnimationProducer parity tests: today's page and
// the producer, loaded alike, then one or more operations on both.

const countNodes = (node: GraphicalBSTNode | null): number =>
  node === null
    ? 0
    : 1 +
      countNodes(node.left as GraphicalBSTNode | null) +
      countNodes(node.right as GraphicalBSTNode | null);

/**
 * How many things the page shows at rest, against what a tree of its size
 * should: a circle and a label per node, and an edge and its arrowhead per
 * link. So a case where nothing was visible, and both sides matched by
 * showing nothing, fails.
 */
const atRest = (root: GraphicalBSTNode | null) => {
  const nodes = countNodes(root);
  return { visible: drawingOf(PAGE).length, expected: nodes === 0 ? 0 : 4 * nodes - 2 };
};

export type Checked = {
  /** The page's visible edges at rest, before the first operation and after each. */
  edgesAfter: string[][];
  /** How many things the page showed at rest, before the first operation and after each. */
  visibleAtRest: number[];
  /** What it should have shown: 2 per node and 2 per link. */
  expectedAtRest: number[];
};

/**
 * Loads `data` on both stages and into a bst.c session, then runs `ops` one
 * after another on that one tree, a new producer each, comparing each
 * operation all through its animation and the tree after it.
 */
export const compareOperations = async (
  label: string,
  wasm: Uint8Array<ArrayBuffer>,
  data: number[],
  ops: Op[],
  options: Partial<CompareOptions> = {}
): Promise<Checked> => {
  freshStages();
  const page = loadedTree(PAGE, data);
  const tree = { root: loadedTree(COMPILED, data).root };
  const session = await sessionWith(label, wasm, 'insert', data);
  const visibleEdges = () =>
    drawingOf(PAGE)
      .map((seen) => seen.name)
      .filter((name) => name.endsWith(' edge'));
  const edgesAfter = [visibleEdges()];
  const rest = [atRest(page.root)];
  ops.forEach((op, i) => {
    const context = `${label}: operation ${i + 1} of ${ops.length}, ${describeOp(op)} on [${data}]${i > 0 ? ` after ${ops.slice(0, i).map(describeOp).join(', ')}` : ''}`;
    const pageProducer = onPage(page, op);
    const { steps, code, run } = compiledSteps(session, op);
    const producer = compiledProducer(tree, code);
    playOn(producer, steps);
    compareTimelines(context, describeInput([{ steps, run }]), pageProducer, producer, {
      counted: op.command === 'insert',
      ...options,
    });
    compareTrees(context, page.root, tree.root);
    edgesAfter.push(visibleEdges());
    rest.push(atRest(page.root));
  });
  return {
    edgesAfter,
    visibleAtRest: rest.map((r) => r.visible),
    expectedAtRest: rest.map((r) => r.expected),
  };
};

/**
 * Edges one operation hides and a later one shows again, as "30's left edge:
 * hidden by operation 1, shown by operation 2", from the page's edges at rest
 * before the first operation and after each.
 */
export const hiddenThenShown = (edgesAfter: string[][]) =>
  edgesAfter.flatMap((before, i) =>
    i + 1 >= edgesAfter.length
      ? []
      : before
          .filter((edge) => !edgesAfter[i + 1].includes(edge))
          .flatMap((edge) => {
            const shown = edgesAfter.findIndex(
              (after, j) => j > i + 1 && after.includes(edge) && !edgesAfter[j - 1].includes(edge)
            );
            return shown === -1
              ? []
              : [`${edge}: hidden by operation ${i + 1}, shown by operation ${shown}`];
          })
  );

/**
 * `insertAll(values)` on today's page against one producer on the same data,
 * with `play` called once per value.
 */
export const compareInsertAll = async (
  label: string,
  wasm: Uint8Array<ArrayBuffer>,
  data: number[],
  values: number[],
  options: Partial<CompareOptions> = {}
) => {
  freshStages();
  const page = loadedTree(PAGE, data);
  const tree = { root: loadedTree(COMPILED, data).root };
  const session = await sessionWith(label, wasm, 'insert', data);
  const context = `${label}: insertAll([${values}]) on [${data}]`;
  const pageProducer = withCanvasTarget(PAGE, () => page.insertAll([...values]));
  const played = values.map((value) =>
    compiledSteps(session, { command: 'insert', args: [value] })
  );
  const producer = compiledProducer(tree, operationOf(session, 'insert').code);
  played.forEach(({ steps }) => playOn(producer, steps));
  compareTimelines(context, describeInput(played), pageProducer, producer, {
    counted: true,
    ...options,
  });
  compareTrees(context, page.root, tree.root);
  const { visible, expected } = atRest(page.root);
  return { visibleAtRest: [visible], expectedAtRest: [expected] };
};
