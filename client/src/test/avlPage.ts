import type { WrittenStep } from '@/Services/compiler/__tests__/treeStepsTestKit';
import type { PageOperation } from '@/Services/compiler/__tests__/avlRecordings';
import GraphicalAVL from '@/visualiser-src/avl-tree-visualiser/data-structure/GraphicalAVL';
import type AnimationProducer from '@/visualiser-src/common/AnimationProducer';
import { withCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { canvasTheme } from '@/visualiser-src/common/canvasTheme';
import { getPointerStartEndCoordinates } from '@/visualiser-src/common/helpers';
import { canvasPadding, lineDiffY } from '@/visualiser-src/common/settings';
import { nodeSpot } from '@/visualiser-src/binary-search-tree-visualiser/util/helpers';
import { freshStages, pausedController, settleLoad, STAGE } from './stages';

// The hand-written AVL page (GraphicalAVL) on a jsdom stage, read after each
// "Next step" in the notation of the page's recordings
// (e2e/support/tree-notation.ts). Unlike the recordings, it can be asked about
// any tree. Needs stubSvgLayout() and a canvas theme.

const COLUMN_WIDTH = nodeSpot(1, 0).x - nodeSpot(0, 0).x;
/** How far to a node's side the edge to a missing child points. */
const STUB_X = 32;
/** The places searched for the gap an edge points at: room for any tree a page test loads. */
const GRID = { columns: 100, depths: 12 };

const OPERATIONS: Record<string, (avl: GraphicalAVL, args: number[]) => AnimationProducer> = {
  insert: (avl, [value]) => avl.insert(value),
  delete: (avl, [value]) => avl.delete(value),
  inorderTraversal: (avl) => avl.inorderTraversal(),
  preorderTraversal: (avl) => avl.preorderTraversal(),
  postorderTraversal: (avl) => avl.postorderTraversal(),
};

const num = (el: Element, name: string) => Number(el.getAttribute(name) ?? NaN);
const isShown = (el: Element) => num(el, 'opacity') > 0;
const paint = (el: Element, name: string) => (el.getAttribute(name) ?? 'none').toLowerCase();

const toneOf = (circle: Element) => {
  const [fill, stroke] = [paint(circle, 'fill'), paint(circle, 'stroke')];
  const { accent, danger, ink, nodeFill } = canvasTheme;
  const tones: Record<string, string> = {
    [`${accent} ${accent}`]: '[lit]',
    [`${nodeFill} ${accent}`]: '[outline]',
    [`${nodeFill} ${danger}`]: '[red]',
    [`${nodeFill} ${ink}`]: '',
  };
  const found = Object.entries(tones).find(([key]) => key.toLowerCase() === `${fill} ${stroke}`);
  return found ? found[1] : `[fill ${fill}, outline ${stroke}]`;
};

type Point = { x: number; y: number };

type Drawn = Point & {
  value: string;
  label: string;
  tone: string;
  column: number;
  depth: number;
  lines: { side: 'left' | 'right'; line: Element }[];
};

/** The nodes shown on STAGE, by column. A tree node is drawn as its two edges, circle and label. */
const drawnNodes = (): Drawn[] => {
  const shapes = [...document.querySelector(STAGE.canvas)!.children].filter(
    (el) => el.tagName.toLowerCase() !== 'defs'
  );
  const nodes = Array.from({ length: shapes.length / 4 }, (_, i): Drawn & { shown: boolean } => {
    const [left, right, circle, text] = shapes.slice(4 * i, 4 * i + 4);
    const [x, y] = [num(circle, 'cx'), num(circle, 'cy')];
    const value = text.textContent ?? '';
    return {
      shown: isShown(circle),
      value,
      label: value,
      tone: toneOf(circle),
      x,
      y,
      column: (x - canvasPadding) / COLUMN_WIDTH,
      depth: (y - canvasPadding) / lineDiffY,
      lines: [
        { side: 'left' as const, line: left },
        { side: 'right' as const, line: right },
      ],
    };
  })
    .filter(({ shown }) => shown)
    .sort((a, b) => a.column - b.column || a.depth - b.depth);
  return nodes.map((node) => {
    const same = nodes.filter(({ value }) => value === node.value);
    return same.length === 1 ? node : { ...node, label: `${node.value}#${same.indexOf(node) + 1}` };
  });
};

const endsAt = (line: Element, from: Point, to: Point) => {
  const [, [x, y]] = getPointerStartEndCoordinates(from.x, from.y, to.x, to.y);
  return Math.hypot(num(line, 'x2') - x, num(line, 'y2') - y) < 0.5;
};

/** What an edge's tip points at: a drawn node, a missing child's place, or an empty place in the grid. */
const endOf = (line: Element, side: 'left' | 'right', from: Drawn, nodes: Drawn[]) => {
  const node = nodes.find((to) => to !== from && endsAt(line, from, to));
  if (node) return node.label;
  const stub = { x: from.x + (side === 'left' ? -STUB_X : STUB_X), y: from.y + lineDiffY };
  if (endsAt(line, from, stub)) return side === 'left' ? '↙' : '↘';
  const spots = Array.from({ length: GRID.columns * GRID.depths }, (_, i) => ({
    column: i % GRID.columns,
    depth: Math.floor(i / GRID.columns),
  }));
  const gap = spots.find(({ column, depth }) => endsAt(line, from, nodeSpot(column, depth)));
  return gap ? `·${gap.column},${gap.depth}` : `?${num(line, 'x2')},${num(line, 'y2')}`;
};

const colourOf = (line: Element) => {
  const stroke = paint(line, 'stroke');
  if (stroke === canvasTheme.accent.toLowerCase()) return '[lit]';
  return stroke === canvasTheme.ink.toLowerCase() ? '' : `[${stroke}]`;
};

const readStage = () => {
  const nodes = drawnNodes();
  return {
    nodes: nodes.map((n) => `${n.label}${n.tone}@${n.column},${n.depth}`).join(' '),
    edges: nodes
      .flatMap((from) =>
        from.lines
          .filter(({ line }) => isShown(line))
          .map(
            ({ side, line }) => `${from.label}→${endOf(line, side, from, nodes)}${colourOf(line)}`
          )
      )
      .join(' '),
  };
};

export type PageRun = {
  /** Every step, as the page shows it after "Next step". */
  steps: WrittenStep[];
  /** The tree the page holds after the operation, in preorder. */
  data: number[];
};

/** What the hand-written page shows for `operation` on the tree `data` lists in preorder. */
export const runOnPage = (
  data: number[],
  before: PageOperation[],
  { command, args }: PageOperation
): PageRun => {
  freshStages();
  const avl = withCanvasTarget(STAGE, () => {
    const tree = new GraphicalAVL();
    tree.load([...data]);
    return tree;
  });
  settleLoad(STAGE);
  before.forEach((op) =>
    pausedController(withCanvasTarget(STAGE, () => OPERATIONS[op.command](avl, op.args))).finish()
  );
  const producer = withCanvasTarget(STAGE, () => OPERATIONS[command](avl, args));
  const controller = pausedController(producer);
  const steps = controller.stepTimes.map((time) => {
    controller.seekTime(time);
    return { line: controller.currentLine ?? 0, ...readStage() };
  });
  return { steps, data: avl.data };
};
