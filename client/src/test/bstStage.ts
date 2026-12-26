import BSTStepAnimationProducer from '@/visualiser-src/binary-search-tree-visualiser/animation-producer/BSTStepAnimationProducer';
import { bstSteps } from '@/visualiser-src/binary-search-tree-visualiser/c/bstSteps';
import GraphicalBST from '@/visualiser-src/binary-search-tree-visualiser/data-structure/GraphicalBST';
import type GraphicalBSTNode from '@/visualiser-src/binary-search-tree-visualiser/data-structure/GraphicalBSTNode';
import type AnimationProducer from '@/visualiser-src/common/AnimationProducer';
import { type CanvasTarget, withCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import type { Session } from '@/Services/debugger/wasm/session';
import type { TreeStep } from '@/Services/compiler/treeSteps';
import { FUNCTIONS } from '@/Services/compiler/__tests__/pageRecordings';
import { operationOf, treeOf } from '@/Services/compiler/__tests__/treeStepsTestKit';
import { type Seen, settleLoad, STAGE } from './stages';

// GraphicalBST and BSTStepAnimationProducer on a jsdom stage (./stages), and
// everything visible in what they draw.

export type Op = { command: string; args: number[] };

export const describeOp = ({ command, args }: Op) => `${command}(${args.join(', ')})`;

/** A GraphicalBST on `target` (STAGE unless given), loaded with `data` as the page loads it, at rest. */
export const loadedBst = (data: number[], target: CanvasTarget = STAGE) => {
  const bst = withCanvasTarget(target, () => {
    const tree = new GraphicalBST();
    tree.load([...data]);
    return tree;
  });
  settleLoad(target);
  return bst;
};

const OPERATIONS: Record<string, (bst: GraphicalBST, args: number[]) => AnimationProducer> = {
  insert: (bst, [value]) => bst.insert(value),
  delete: (bst, [value]) => bst.delete(value),
  rotateLeft: (bst, [value]) => bst.rotateLeft(value),
  rotateRight: (bst, [value]) => bst.rotateRight(value),
  inorderTraversal: (bst) => bst.inorderTraversal(),
  preorderTraversal: (bst) => bst.preorderTraversal(),
  postorderTraversal: (bst) => bst.postorderTraversal(),
};

/** Runs `op` on GraphicalBST, drawing on `target` (STAGE unless given). */
export const onBst = (bst: GraphicalBST, op: Op, target: CanvasTarget = STAGE) =>
  withCanvasTarget(target, () => OPERATIONS[op.command](bst, op.args));

/** Runs `op` on bst.c in `session` and gives bstSteps' steps for it, and the code to show. */
export const compiledSteps = (session: Session, op: Op) => {
  const name = FUNCTIONS[op.command];
  const operation = operationOf(session, name);
  const run = session.call(name, ...op.args);
  const steps = bstSteps(run, operation, treeOf(session));
  return { steps, code: operation.code, run };
};

/** A new producer on `target` (STAGE unless given) for `tree`, showing `code`. */
export const compiledProducer = (
  tree: { root: GraphicalBSTNode | null },
  code: string,
  target: CanvasTarget = STAGE
) =>
  withCanvasTarget(target, () => {
    const producer = new BSTStepAnimationProducer(tree);
    producer.renderCode(code);
    return producer;
  });

/** Calls `producer.play(steps)` with `target` (STAGE unless given) as the stage. */
export const playOn = (
  producer: BSTStepAnimationProducer,
  steps: TreeStep[],
  target: CanvasTarget = STAGE
) => withCanvasTarget(target, () => producer.play(steps));

const round = (value: number) => Math.round(value * 1000) / 1000;
const num = (el: Element, attr: string) => round(Number(el.getAttribute(attr) ?? NaN));
const opacityOf = (el: Element) => {
  const value = el.getAttribute('opacity');
  return value === null ? 1 : round(Number(value));
};
const paintOf = (el: Element, attr: string) => (el.getAttribute(attr) ?? 'none').toLowerCase();

const markerOf = (line: Element) => {
  const ref = /url\("?#([^")]+)"?\)/.exec(line.getAttribute('marker-end') ?? '');
  return ref ? document.getElementById(ref[1]) : null;
};

/**
 * Everything visible in a stage's drawing, in drawing order. Each tree node
 * draws, in the order GenericGraphicalTreeNode creates them, its left edge,
 * right edge, circle and label; an edge's arrowhead is drawn with it.
 */
export const drawingOf = (target: CanvasTarget): Seen[] => {
  const shapes = [...document.querySelector(target.canvas)!.children].filter(
    (el) => el.tagName.toLowerCase() !== 'defs'
  );
  const tags = shapes.map((el) => el.tagName.toLowerCase()).join(' ');
  if (!/^((line line circle text) ?)*$/.test(tags)) {
    throw new Error(
      `${target.canvas} doesn't hold tree nodes (line line circle text, repeated): ${tags}`
    );
  }
  return Array.from({ length: shapes.length / 4 }, (_, i) => {
    const [left, right, circle, label] = shapes.slice(4 * i, 4 * i + 4);
    const value = label.textContent;
    const edge = (side: string, line: Element): Seen[] => {
      if (opacityOf(line) <= 0) return [];
      const seen: Seen[] = [
        {
          name: `${value}'s ${side} edge`,
          look: {
            from: `${num(line, 'x1')},${num(line, 'y1')}`,
            to: `${num(line, 'x2')},${num(line, 'y2')}`,
            stroke: paintOf(line, 'stroke'),
            opacity: opacityOf(line),
          },
        },
      ];
      const marker = markerOf(line);
      if (marker && opacityOf(marker) > 0) {
        seen.push({
          name: `${value}'s ${side} arrowhead`,
          look: { fill: paintOf(marker, 'fill'), opacity: opacityOf(marker) },
        });
      }
      return seen;
    };
    const node: Seen[] = [];
    if (opacityOf(circle) > 0) {
      node.push({
        name: `circle ${value}`,
        look: {
          cx: num(circle, 'cx'),
          cy: num(circle, 'cy'),
          r: num(circle, 'r'),
          fill: paintOf(circle, 'fill'),
          stroke: paintOf(circle, 'stroke'),
          opacity: opacityOf(circle),
        },
      });
    }
    if (opacityOf(label) > 0) {
      node.push({
        name: `label ${value}`,
        look: {
          x: num(label, 'x'),
          y: num(label, 'y'),
          fill: paintOf(label, 'fill'),
          opacity: opacityOf(label),
        },
      });
    }
    return [...edge('left', left), ...edge('right', right), ...node];
  }).flat();
};
