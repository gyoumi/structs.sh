// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { namedCanvasTarget, withCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { canvasThemes } from '@/visualiser/canvasThemes';
import {
  compareAtRest,
  compareDoOperation,
  compareOperation,
  loadedBst,
  loadedController,
  loadedPair,
  onBst,
  type Pair,
} from '@/test/bstPageParity';
import {
  COMPILED,
  describeOp,
  freshStages,
  loadedTree,
  type Op,
  PAGE,
  settleLoad,
} from '@/test/bstStepParity';
import HandWrittenBST from '@/test/handWrittenBst/HandWrittenBST';
import { stubSvgLayout } from '@/test/svgLayout';
import { openBst } from '../c/bstProgram';
import GraphicalBST from './GraphicalBST';

// The BST page on bst.c (step 3 in docs/structs-compiler.md) against the
// hand-written BST it replaced, through the rest of what the page does: Run
// through VisualiserController.doOperation, a theme switch (snapshotState and
// restoreState), generate, and every way a tree gets drawn without an
// operation (a link's load, Clear, another tree on another stage), after which
// the C tree has to be the drawn one. Needs the instrumenter built first:
// `pnpm run instrumenter`.

/** A third stage, for a second GraphicalBST, as Structs CRUMBS draws one beside the page. */
const OTHER = namedCanvasTarget('other');

const bare = (selector: string) => selector.replace(/^#/, '');

stubSvgLayout();
beforeAll(async () => {
  await openBst();
});
beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  freshStages();
  document.body.insertAdjacentHTML(
    'beforeend',
    `<div id="${OTHER.container}"><svg id="${bare(OTHER.canvas)}"></svg></div><svg id="${bare(OTHER.code)}"></svg><div id="${OTHER.codeContainer}"></div>`
  );
});
afterEach(() => {
  setCanvasTheme();
  vi.restoreAllMocks();
});

const op = (command: string, ...args: number[]): Op => ({ command, args });

const FULL = [50, 30, 70, 20, 40, 60, 80];

describe('Run, through VisualiserController.doOperation', () => {
  it('plays every operation like the page, one after another on one tree', () => {
    const page = loadedTree(PAGE, FULL);
    const controller = loadedController(FULL);
    [
      op('insert', 65),
      op('rotateLeft', 20),
      op('delete', 30),
      op('rotateRight', 50),
      op('rotateLeft', 40),
      op('preorderTraversal'),
      op('insert', 65),
      op('inorderTraversal'),
      op('delete', 70),
      op('postorderTraversal'),
    ].forEach((next, i) => {
      const rest = compareDoOperation(`doOperation ${i + 1}`, page, controller, next);
      expect(
        rest.visible,
        `doOperation ${i + 1}, ${describeOp(next)}: things the page shows at rest afterwards, 2 per node and 2 per link, or the comparison saw nothing`
      ).toBe(rest.expected);
    });
    compareAtRest('after ten operations through doOperation');
  });

  it('plays a refused rotation like the page: its code, nothing played, then the next one', () => {
    const page = loadedTree(PAGE, FULL);
    const controller = loadedController(FULL);
    compareDoOperation('refused rotation', page, controller, op('rotateRight', 20));
    expect(
      { duration: controller.duration, stepTimes: controller.stepTimes },
      'doOperation(rotateRight, 20), a leaf: the timeline, empty'
    ).toEqual({ duration: 0, stepTimes: [] });
    compareDoOperation('after the refused rotation', page, controller, op('insert', 10));
  });

  it('plays on an empty tree, and after Clear', () => {
    const page = loadedTree(PAGE, []);
    const controller = loadedController([]);
    compareDoOperation('empty tree', page, controller, op('insert', 8));
    compareDoOperation('empty tree', page, controller, op('insert', 3));
    withCanvasTarget(COMPILED, () => controller.clearDataStructure());
    const cleared = loadedTree(PAGE, []);
    expect(controller.data, 'after Clear: controller.data').toEqual([]);
    compareDoOperation('after Clear', cleared, controller, op('insert', 5));
    compareDoOperation('after Clear', cleared, controller, op('inorderTraversal'));
  });
});

describe('a theme switch: snapshotState, then restoreState in the other theme', () => {
  it('rebuilds the same tree, and the next operation plays like the page', () => {
    const pair = loadedPair(FULL);
    compareOperation('before the switch', pair, op('delete', 50));
    const state = pair.bst.snapshotState();
    expect(state, 'GraphicalBST.snapshotState() after delete(50)').toEqual(
      pair.page.snapshotState()
    );
    setCanvasTheme(canvasThemes.dark);
    freshStages();
    const rebuilt: Pair = {
      page: withCanvasTarget(PAGE, () => new HandWrittenBST()),
      bst: withCanvasTarget(COMPILED, () => new GraphicalBST()),
    };
    withCanvasTarget(PAGE, () => rebuilt.page.restoreState(pair.page.snapshotState()));
    withCanvasTarget(COMPILED, () => rebuilt.bst.restoreState(state));
    settleLoad(PAGE);
    settleLoad(COMPILED);
    compareAtRest('restored in the dark theme');
    compareOperation('after the switch', rebuilt, op('rotateLeft', 60));
    compareOperation('after the switch', rebuilt, op('insert', 55));
  });
});

/** Park-Miller, so both sides generate from the same numbers. */
const seeded = (seed: number) => {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
};

describe('generate', () => {
  it.each([1, 2, 3])(
    'seed %i: generates the same tree, and operations on it play like the page',
    (seed) => {
      const random = vi.spyOn(Math, 'random');
      random.mockImplementation(seeded(seed));
      const page = withCanvasTarget(PAGE, () => {
        const tree = new HandWrittenBST();
        tree.generate();
        return tree;
      });
      random.mockImplementation(seeded(seed));
      const bst = withCanvasTarget(COMPILED, () => {
        const tree = new GraphicalBST();
        tree.generate();
        return tree;
      });
      random.mockRestore();
      settleLoad(PAGE);
      settleLoad(COMPILED);
      expect(bst.data, `generate() with Math.random seeded ${seed}: data`).toEqual(page.data);
      compareAtRest(`generate() with Math.random seeded ${seed}`);
      const [root, ...rest] = page.data;
      const pair = { page, bst };
      compareOperation(`generated, seed ${seed}`, pair, op('delete', root));
      compareOperation(`generated, seed ${seed}`, pair, op('rotateLeft', rest[0]));
      compareOperation(`generated, seed ${seed}`, pair, op('insert', 51));
    }
  );
});

describe('the C tree is always the drawn tree', () => {
  it('after a link loads another tree, through the controller as the page does', () => {
    const page = loadedTree(PAGE, FULL);
    const controller = loadedController(FULL);
    compareDoOperation('before the link', page, controller, op('insert', 65));
    const linked = [10, 5, 15, 12];
    withCanvasTarget(COMPILED, () => controller.loadData([...linked]));
    settleLoad(COMPILED);
    const relinked = loadedTree(PAGE, linked);
    compareAtRest(`controller.loadData([${linked}]) after insert(65) on [${FULL}]`);
    compareDoOperation(`after loadData([${linked}])`, relinked, controller, op('delete', 10));
    const rest = compareDoOperation(
      `after loadData([${linked}])`,
      relinked,
      controller,
      op('preorderTraversal')
    );
    expect(
      rest.visible,
      `after loadData([${linked}]), then a traversal: things the page shows at rest afterwards, 2 per node and 2 per link, or the comparison saw nothing`
    ).toBe(rest.expected);
  });

  it('with another GraphicalBST running operations in between, as Structs CRUMBS does', () => {
    const pair = loadedPair(FULL);
    const other = loadedBst([3, 1, 2], OTHER);
    const otherRuns: [Op, number[]][] = [
      [op('insert', 9), [3, 1, 2, 9]],
      [op('delete', 3), [9, 1, 2]],
      [op('rotateRight', 9), [1, 9, 2]],
    ];
    otherRuns.forEach(([run, after], i) => {
      onBst(other, run, OTHER);
      expect(
        other.data,
        `the other GraphicalBST, on [3, 1, 2] then ${otherRuns
          .slice(0, i + 1)
          .map(([o]) => describeOp(o))
          .join(', ')}: its data`
      ).toEqual(after);
      compareOperation(
        `after the other tree's ${describeOp(run)}`,
        pair,
        [op('delete', 30), op('rotateLeft', 50), op('inorderTraversal')][i]
      );
    });
  });

  it('in a new GraphicalBST, after one with a different tree ran', () => {
    const first = loadedPair([8, 4, 12]);
    compareOperation('the first tree', first, op('delete', 8));
    freshStages();
    const second = loadedPair([]);
    compareOperation('a new, empty tree', second, op('insert', 6));
    const rest = compareOperation('a new, empty tree', second, op('postorderTraversal'));
    expect(
      rest.visible,
      `a new tree with 6 inserted, then a traversal: things the page shows at rest afterwards, 2 per node and 2 per link, or the comparison saw nothing`
    ).toBe(rest.expected);
  });
});
