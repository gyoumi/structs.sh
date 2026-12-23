// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { RECORDINGS } from '@/Services/compiler/__tests__/pageRecordings';
import {
  compareAtRest,
  compareCode,
  compareOperation,
  compareOperations,
  loadedPair,
  onBst,
} from '@/test/bstPageParity';
import { describeOp, freshStages, onPage, type Op } from '@/test/bstStepParity';
import { stubSvgLayout } from '@/test/svgLayout';
import { openBst } from '../c/bstProgram';

// The BST page on bst.c (step 3 in docs/structs-compiler.md) against the
// hand-written BST it replaced, for the page's 63 recordings and every
// rotation the page refuses. GraphicalBST runs bst.c, which opens
// asynchronously, so each test waits for openBst() first. Needs the
// instrumenter built first: `pnpm run instrumenter`.

stubSvgLayout();
beforeAll(async () => {
  await openBst();
});
beforeEach(() => {
  setCanvasTheme(canvasThemes.light);
  freshStages();
});
afterEach(() => setCanvasTheme());

const op = (command: string, ...args: number[]): Op => ({ command, args });

describe('GraphicalBST on bst.c plays exactly like the hand-written page', () => {
  it.each(RECORDINGS)('recording $name', ({ name, case: { data, operation } }) => {
    const { atRest } = compareOperations(`recording ${name}`, data, [operation]);
    expect(
      atRest.visible,
      `recording ${name}: things the page shows at rest afterwards, 2 per node and 2 per link, or the comparison saw nothing`
    ).toBe(atRest.expected);
  });

  it.each(RECORDINGS.filter((r) => r.name.includes('full-7')).slice(0, 4))(
    'recording $name, in the dark theme',
    ({ name, case: { data, operation } }) => {
      setCanvasTheme(canvasThemes.dark);
      freshStages();
      const { atRest } = compareOperations(`recording ${name}, dark theme`, data, [operation]);
      expect(
        atRest.visible,
        `recording ${name}, dark theme: things the page shows at rest afterwards, 2 per node and 2 per link, or the comparison saw nothing`
      ).toBe(atRest.expected);
    }
  );
});

const FULL = [50, 30, 70, 20, 40, 60, 80];

const REFUSED: { name: string; data: number[]; op: Op }[] = [
  { name: 'rotateLeft of a value not in the tree', data: FULL, op: op('rotateLeft', 45) },
  { name: 'rotateRight of a value not in the tree', data: FULL, op: op('rotateRight', 45) },
  { name: 'rotateLeft of a leaf (no right child)', data: FULL, op: op('rotateLeft', 20) },
  { name: 'rotateRight of a leaf (no left child)', data: FULL, op: op('rotateRight', 80) },
  {
    name: 'rotateLeft of a node with only a left child',
    data: [50, 30, 20],
    op: op('rotateLeft', 30),
  },
  {
    name: 'rotateRight of a node with only a right child',
    data: [50, 70, 80],
    op: op('rotateRight', 70),
  },
  { name: 'rotateLeft of the root with no right child', data: [50, 30], op: op('rotateLeft', 50) },
  { name: 'rotateRight of the root with no left child', data: [50, 70], op: op('rotateRight', 50) },
  { name: 'rotateLeft on an empty tree', data: [], op: op('rotateLeft', 5) },
  { name: 'rotateRight on an empty tree', data: [], op: op('rotateRight', 5) },
];

describe('rotations the page refuses', () => {
  it.each(REFUSED)(
    '$name: shows the code, plays nothing, keeps the tree',
    ({ name, data, op: refused }) => {
      const pair = loadedPair(data);
      const context = `${name}: ${describeOp(refused)} on [${data}]`;
      const pageProducer = onPage(pair.page, refused);
      const producer = onBst(pair.bst, refused);
      compareCode(context, pageProducer, producer);
      expect(
        producer.code,
        `${context}: the code shown, the ${refused.command} code (the page shows it with no steps)`
      ).toContain(refused.command === 'rotateLeft' ? 'rotate_left' : 'rotate_right');
      expect(
        producer.allRunners.flatMap((info) => info.runners).length,
        `${context}: runners on the producer (nothing plays)`
      ).toBe(0);
      expect(pair.bst.data, `${context}: GraphicalBST.data afterwards, unchanged`).toEqual(
        pair.page.data
      );
      compareAtRest(context);
      const next = data.length > 0 ? op('delete', data[0]) : op('insert', 5);
      compareOperation(`${context}, then the next operation`, pair, next);
      compareOperation(`${context}, then a traversal`, pair, op('inorderTraversal'));
    }
  );

  it('refuses several rotations in a row, then rotates', () => {
    const { atRest } = compareOperations('refused rotations in a row', FULL, [
      op('rotateLeft', 20),
      op('rotateRight', 99),
      op('rotateLeft', 80),
      op('rotateRight', 50),
      op('rotateLeft', 50),
      op('preorderTraversal'),
    ]);
    expect(
      atRest.visible,
      `refused rotations in a row: things the page shows at rest afterwards, 2 per node and 2 per link, or the comparison saw nothing`
    ).toBe(atRest.expected);
  });
});

describe('documentation and validateOperation once bst.c is open', () => {
  it('offers the same operations, and lets every one run', () => {
    const { bst, page } = loadedPair(FULL);
    // injectIds numbers every visualiser's operations from one counter, so ids differ.
    const withoutIds = (docs: typeof page.documentation) =>
      Object.fromEntries(Object.entries(docs).map(([command, { id, ...rest }]) => [command, rest]));
    expect(
      withoutIds(bst.documentation),
      "GraphicalBST.documentation (the page's operations, arguments, descriptions and menu, without injectIds' ids), against the hand-written page's"
    ).toEqual(withoutIds(page.documentation));
    const commands = Object.keys(bst.documentation);
    commands.forEach((command) => {
      const args = bst.documentation[command].args.map(() => '5');
      expect(
        bst.validateOperation?.(command, args) ?? 'no validateOperation',
        `GraphicalBST.validateOperation('${command}', [${args}]) with bst.c open: '' lets it run`
      ).toBe('');
    });
  });
});
