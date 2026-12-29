import { beforeAll, beforeEach } from 'vitest';
import { layoutBoxWithGroups } from '@/test/svgLayout';
import { DataStructureType, type UserAnnotation } from '@/visualiser-debugger/Types/annotationType';
import type { FrontendState } from '@/visualiser-debugger/Types/frontendType';
import type { HeapStruct } from '@/visualiser-debugger/Types/programState';
import { type CanvasTarget, namedCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { withCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { drawLists } from '../../Lists/drawLists';
import { GraphicalLists } from '../../Lists/GraphicalLists';
import { sample } from '../../Lists/__tests__/curveSampling';
import {
  type Curve,
  type MadeNode,
  madeState,
  NODE_ANNOTATION,
  type Spot,
} from '../../Lists/__tests__/listsTestKit';
import { drawTrees } from '../../Trees/drawTrees';
import { GraphicalForest } from '../../Trees/GraphicalForest';
import type { Bounds } from '../drawnArea';

// What a step's drawing really takes up, for drawnArea's tests: drawTrees and
// drawLists lay a step out, GraphicalForest and GraphicalLists draw it in jsdom
// as the page's two layers do, and every shape's box is read back from the SVG.

/** Both layers are at scale(2). */
const LAYER_SCALE = 2;

/** jsdom has no fonts: a letter is as wide here as drawnArea takes it to be, and as high as Fredoka's at 18px. */
const LETTER_WIDTH = 12;
const LETTERS_ABOVE = 14;
const LETTERS_BELOW = 4;

const TREES = namedCanvasTarget('parts-trees');
const LISTS = namedCanvasTarget('parts-lists');

const layerHtml = ({ canvas }: CanvasTarget) => `<g id="${canvas.slice(1)}"><defs></defs></g>`;

const num = (el: Element, name: string) => Number(el.getAttribute(name) ?? 0);

const textWidth = (el: Element) => LETTER_WIDTH * (el.textContent ?? '').length;

/** Fresh layers before each test, with every text as wide as LETTER_WIDTH says. */
export const setUpLayers = () => {
  beforeAll(() => {
    (SVGElement.prototype as unknown as SVGGraphicsElement).getBBox = function getBBox(
      this: SVGElement
    ) {
      const box = layoutBoxWithGroups(this);
      if (this.tagName !== 'text' && this.tagName !== 'tspan') return box as DOMRect;
      const width = textWidth(this);
      return { ...box, x: box.x - width / 2, width } as DOMRect;
    };
  });
  beforeEach(() => {
    document.body.innerHTML = `<svg>${layerHtml(TREES)}${layerHtml(LISTS)}</svg>`;
  });
};

/** A tree node made by hand: its address, its key, and what its left and right hold. */
export type MadeTreeNode = { at: string; key: number; left?: string; right?: string };

const LINK = 'struct tnode *';

const ANNOTATION: UserAnnotation = {
  typeAnnotation: {
    ...NODE_ANNOTATION.typeAnnotation,
    'struct tnode': {
      typeName: 'struct tnode',
      type: DataStructureType.BinaryTree,
      value: { name: 'key', typeName: 'int', isChar: false },
      left: { name: 'left', typeName: LINK, isChar: false },
      right: { name: 'right', typeName: LINK, isChar: false },
    },
  },
  stackAnnotation: {},
};

export type Step = {
  lists?: MadeNode[];
  trees?: MadeTreeNode[];
  names?: [name: string, at: string][];
};

/** A step as the page lays it out, from what's on its heap and the pointers in main. */
export const laidOut = ({ lists = [], trees = [], names = [] }: Step): FrontendState => {
  const treeNodes = trees.map(
    ({ at, key, left = '0x0', right = '0x0' }): HeapStruct => ({
      addr: at,
      typeName: 'struct tnode',
      value: {
        key: { typeName: 'int', value: key },
        left: { typeName: LINK, value: left },
        right: { typeName: LINK, value: right },
      },
    })
  );
  const state = madeState(lists, names, treeNodes);
  const ofTrees = new Set(trees.map(({ at }) => at));
  names.forEach(([name, at]) => {
    if (ofTrees.has(at)) state.variables[name].typeName = LINK;
  });
  return { trees: drawTrees(state, ANNOTATION), lists: drawLists(state, ANNOTATION) };
};

export type Part = { what: string; box: Bounds };

const boxOf = (spots: Spot[], room = 0): Bounds => ({
  left: Math.min(...spots.map(({ x }) => x)) - room,
  right: Math.max(...spots.map(({ x }) => x)) + room,
  top: Math.min(...spots.map(({ y }) => y)) - room,
  bottom: Math.max(...spots.map(({ y }) => y)) + room,
});

const inCanvas = ({ left, right, top, bottom }: Bounds): Bounds => ({
  left: left * LAYER_SCALE,
  right: right * LAYER_SCALE,
  top: top * LAYER_SCALE,
  bottom: bottom * LAYER_SCALE,
});

const shown = (layer: Element, selector: string) =>
  [...layer.querySelectorAll(selector)].filter(
    (el) => !el.closest('defs') && !el.closest('[data-pointer-marker]') && num(el, 'opacity') > 0
  );

const partsIn = ({ canvas }: CanvasTarget): Part[] => {
  const layer = document.querySelector(canvas)!;
  const texts = shown(layer, 'text');
  const labels = new Set<Element>();
  const circles = shown(layer, 'circle').map((circle) => {
    const at = { x: num(circle, 'cx'), y: num(circle, 'cy') };
    const label = texts.find(
      (text) => Math.hypot(num(text, 'x') - at.x, num(text, 'y') - at.y) < 1
    );
    if (label) labels.add(label);
    return { at, label: label?.textContent ?? '(no label)', circle };
  });
  const nodes = circles.map(({ at, label, circle }) => ({
    what: `node ${label}`,
    box: boxOf([at], num(circle, 'r') + num(circle, 'stroke-width') / 2),
  }));
  const names = texts
    .filter((text) => !labels.has(text))
    .map((text) => {
      const [x, y, half] = [num(text, 'x'), num(text, 'y'), textWidth(text) / 2];
      return {
        what: `name ${text.textContent}`,
        box: { left: x - half, right: x + half, top: y - LETTERS_ABOVE, bottom: y + LETTERS_BELOW },
      };
    });
  const nearest = (spot: Spot) =>
    [...circles].sort(
      (a, b) =>
        Math.hypot(a.at.x - spot.x, a.at.y - spot.y) - Math.hypot(b.at.x - spot.x, b.at.y - spot.y)
    )[0]?.label;
  const arrows = shown(layer, 'path').map((path) => {
    const n = (path.getAttribute('d') ?? '').match(/-?\d*\.?\d+(?:e-?\d+)?/gi)!.map(Number);
    const curve = [0, 2, 4, 6].map((i) => ({ x: n[i], y: n[i + 1] })) as Curve;
    return {
      what: `arrow ${nearest(curve[0])}->${nearest(curve[3])}`,
      box: boxOf(sample(curve), num(path, 'stroke-width') / 2),
    };
  });
  return [...nodes, ...names, ...arrows].map(({ what, box }) => ({ what, box: inCanvas(box) }));
};

/** Every node, name and list arrow of a step once it's drawn and still, in canvas units. */
export const drawnParts = ({ trees, lists }: FrontendState): Part[] => {
  withCanvasTarget(TREES, () => {
    const forest = new GraphicalForest();
    forest.show(trees);
    forest.finish();
  });
  withCanvasTarget(LISTS, () => {
    const drawn = new GraphicalLists();
    drawn.show(lists);
    drawn.finish();
  });
  return [...partsIn(TREES), ...partsIn(LISTS)];
};

export const around = (parts: Part[]): Bounds => ({
  left: Math.min(...parts.map(({ box }) => box.left)),
  right: Math.max(...parts.map(({ box }) => box.right)),
  top: Math.min(...parts.map(({ box }) => box.top)),
  bottom: Math.max(...parts.map(({ box }) => box.bottom)),
});

/** The part that reaches furthest on each side. */
export const furthest = (parts: Part[]) => {
  const whole = around(parts);
  const at = (side: keyof Bounds) => parts.find(({ box }) => box[side] === whole[side])!.what;
  return { left: at('left'), right: at('right'), top: at('top'), bottom: at('bottom') };
};

export const showBounds = ({ left, right, top, bottom }: Bounds) =>
  `${[left, right].map((n) => Math.round(n * 10) / 10).join('..')} x ${[top, bottom].map((n) => Math.round(n * 10) / 10).join('..')}`;

export const showParts = (parts: Part[]) =>
  parts.map(({ what, box }) => `${what} ${showBounds(box)}`).join('; ');
