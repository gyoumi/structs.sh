import type {
  DrawnEdge,
  DrawnNode,
  EdgeEnd,
  NodeTone,
  TreeStep,
} from '../../../Services/compiler/treeSteps';
import GraphicalBSTNode, { type BSTRoot } from '../data-structure/GraphicalBSTNode';
import { boundsAround, nodeSpot, type Spot } from '../util/helpers';
import { type Drawing, type Motion, planSteps, type Side, type StepPlan } from '../util/stepPhases';
import BSTAnimationProducer from './BSTAnimationProducer';
import BSTInsertAnimationProducer from './BSTInsertAnimationProducer';

const columnsOf = (root: GraphicalBSTNode | null) => {
  const places: { node: GraphicalBSTNode; column: number; depth: number }[] = [];
  const walk = (node: GraphicalBSTNode | null, depth: number) => {
    if (node === null) return;
    walk(node.left, depth + 1);
    places.push({ node, column: places.length, depth });
    walk(node.right, depth + 1);
  };
  walk(root, 0);
  return places;
};

const spotOf = ({ column, depth }: Pick<DrawnNode, 'column' | 'depth'>): Spot =>
  nodeSpot(column, depth);

/** Plays a search tree's steps on the drawn tree with the tree pages' own motions. */
export default class BSTStepAnimationProducer extends BSTInsertAnimationProducer {
  private readonly tree: BSTRoot;

  private drawn = new Map<string, GraphicalBSTNode>();

  private rotationCount = 0;

  /** `tree.root` is the tree as drawn. It holds the new tree once `play` returns. */
  constructor(tree: BSTRoot) {
    super();
    this.tree = tree;
  }

  /** Single rotations so far that the program made in one step; a double rotation counts twice. */
  public get rotations(): number {
    return this.rotationCount;
  }

  /** Adds one operation's steps to the timeline. Can be called again for the next one. */
  public play(steps: TreeStep[]): void {
    const rest = this.matchDrawnNodes(steps);
    planSteps(rest, steps).forEach((plan, index) => this.playStep(steps[index], plan));
    const last = steps.at(-1);
    if (last !== undefined) this.tree.root = this.rootOf(last);
  }

  /** Keys the drawn nodes by the steps' keys, matching by value, and returns the tree at rest. */
  private matchDrawnNodes(steps: TreeStep[]): Drawing {
    const keyOfValue = new Map<number, string>();
    steps.forEach((step) =>
      step.nodes.forEach(({ key, value }) => {
        if (!keyOfValue.has(value)) keyOfValue.set(value, key);
      })
    );
    const keyOf = (node: GraphicalBSTNode) => keyOfValue.get(node.value) ?? `drawn ${node.value}`;
    const places = columnsOf(this.tree.root);
    this.drawn = new Map(places.map(({ node }) => [keyOf(node), node]));
    const nodes = places.map(
      ({ node, column, depth }): DrawnNode => ({
        key: keyOf(node),
        value: node.value,
        column,
        depth,
        tone: 'plain',
      })
    );
    const edges = places.flatMap(({ node }) =>
      (['left', 'right'] as const).flatMap((side): DrawnEdge[] => {
        const child = node[side];
        if (child === null) return [];
        return [{ from: keyOf(node), side, end: { at: 'node', key: keyOf(child) }, lit: false }];
      })
    );
    return { nodes, edges };
  }

  private playStep({ line }: TreeStep, plan: StepPlan): void {
    plan.forEach((stage, index) => {
      this.drawTree(stage.drawing);
      if (stage.bounds.kind === 'fit') {
        this.setTargetBounds(boundsAround(stage.bounds.nodes.map(spotOf)));
      }
      for (let passed = 0; passed < stage.passed; passed += 1) this.countNodePassed();
      this.rotationCount += stage.rotated;
      const root = this.rootOf(stage.drawing);
      stage.phases.forEach((phase, at) => {
        phase.forEach((motion) => this.playMotion(motion, root));
        if (index === 0 && at === 0) this.markLine(line);
        this.finishSequence(index === plan.length - 1 && at === stage.phases.length - 1);
      });
    });
  }

  /** Highlights the step's line if it isn't already, or to keep a step with nothing else to show. */
  private markLine(line: number): void {
    if (!this.highlightedLines.includes(line) || this.currentSequence.length === 0) {
      this.highlightCode(line);
    }
  }

  /** Puts every node at its place in `drawing`, with the links its edges show. */
  private drawTree(drawing: Drawing): void {
    drawing.nodes.forEach(({ key, value, column, depth }) => {
      const node = this.drawn.get(key) ?? GraphicalBSTNode.from(value);
      this.drawn.set(key, node);
      node.value = value;
      const { x, y } = nodeSpot(column, depth);
      node.x = x;
      node.y = y;
      node.left = null;
      node.right = null;
    });
    drawing.edges.forEach(({ from, side, end }) => {
      if (end.at === 'node') this.node(from)[side] = this.node(end.key);
    });
  }

  private rootOf(drawing: Drawing): GraphicalBSTNode | null {
    const root = drawing.nodes.find((node) => node.depth === 0);
    return root === undefined ? null : this.node(root.key);
  }

  private node(key: string): GraphicalBSTNode {
    return this.drawn.get(key)!;
  }

  private lineOf(from: string, side: Side) {
    const node = this.node(from);
    return side === 'left'
      ? { line: node.leftLineTarget, arrow: node.leftArrowTarget }
      : { line: node.rightLineTarget, arrow: node.rightArrowTarget };
  }

  private endSpot({ from, side, end }: { from: string; side: Side; end: EdgeEnd }): Spot {
    switch (end.at) {
      case 'node':
        return this.node(end.key);
      case 'gap':
        return spotOf(end);
      case 'missing': {
        const [x, y] = BSTAnimationProducer.childCoords(this.node(from), side);
        return { x, y };
      }
      default:
        return end satisfies never;
    }
  }

  private toneNode(node: GraphicalBSTNode, tone: NodeTone): void {
    switch (tone) {
      case 'plain':
        this.unhighlightNode(node);
        return;
      case 'outline':
        this.halfHighlightNode(node);
        return;
      case 'lit':
        this.highlightNode(node);
        return;
      case 'red':
        this.halfHighlightNodeRed(node);
        return;
      default:
        tone satisfies never;
    }
  }

  private playMotion(motion: Motion, root: GraphicalBSTNode | null): void {
    switch (motion.kind) {
      case 'tone':
        this.toneNode(this.node(motion.key), motion.tone);
        return;
      case 'value':
        this.updateNodeValue(this.node(motion.key), motion.from, motion.to);
        return;
      case 'create': {
        const node = this.node(motion.key);
        this.createAndLayoutNode(node, root, motion.tone === 'lit');
        if (motion.tone !== 'lit' && motion.tone !== 'plain') this.toneNode(node, motion.tone);
        return;
      }
      case 'free':
        this.freeNode(this.node(motion.key));
        return;
      case 'lightEdge': {
        const { line, arrow } = this.lineOf(motion.from, motion.side);
        this.highlightLine(line, arrow, motion.hidden);
        return;
      }
      case 'unlightEdge': {
        const { line, arrow } = this.lineOf(motion.from, motion.side);
        this.unhighlightLine(line, arrow);
        return;
      }
      case 'hideEdge':
        this.hideLine(this.lineOf(motion.from, motion.side).line);
        return;
      case 'moveEdge': {
        const { line } = this.lineOf(motion.from, motion.side);
        this.updateLine(line, this.node(motion.from), this.endSpot(motion));
        return;
      }
      case 'placeEdge': {
        const { line } = this.lineOf(motion.from, motion.side);
        this.updateLine(line, this.node(motion.from), this.endSpot(motion), true, 1);
        return;
      }
      case 'showEdge':
        this.showLine(this.lineOf(motion.from, motion.side).line);
        return;
      case 'layout':
        if (root !== null) this.updateBST(root);
        return;
      case 'plain':
        if (root !== null) this.unhighlightBST(root);
        return;
      default:
        motion satisfies never;
    }
  }
}
