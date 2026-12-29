// @vitest-environment jsdom
import '@/test/setup';
import { beforeAll, describe, expect, it } from 'vitest';
import { layoutBox } from '@/test/svgLayout';
import { type CanvasTarget, withCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import type { DrawnLists } from '../Lists/drawLists';
import { GraphicalLists } from '../Lists/GraphicalLists';
import { MAIN, opacityOf, setUpForestStages } from '../Trees/__tests__/forestPage';
import type { DrawnTrees } from '../Trees/drawTrees';
import { GraphicalForest } from '../Trees/GraphicalForest';

// What a node drawn in the debugger says, and what hovering it shows, in both layers: the browser
// shows the <title> inside the circle under the pointer, and the label lets the pointer through.

setUpForestStages();

// A browser puts the middle of a text's box a little off its y, further off the larger the text, so
// a label whose size changes isn't in the middle until it's put there again.
const BOX_DROP = 0.1;
beforeAll(() => {
  (SVGElement.prototype as unknown as SVGGraphicsElement).getBBox = function getBBox(
    this: SVGElement
  ) {
    const text = this.closest('text');
    if (text === null) return layoutBox(this) as DOMRect;
    const height = parseFloat(text.getAttribute('font-size') ?? '');
    const width = 0.6 * height * (text.textContent ?? '').length;
    const [x, y] = ['x', 'y'].map((name) => Number(text.getAttribute(name) ?? 0));
    return { x: x - width / 2, y: y + BOX_DROP * height - height / 2, width, height } as DOMRect;
  };
});

const middleOf = (el: SVGGraphicsElement) => {
  const { x, y, width, height } = el.getBBox();
  return { x: Math.round(x + width / 2), y: Math.round((y + height / 2) * 100) / 100 };
};

const target: CanvasTarget = MAIN;
const onStage = <T>(act: () => T) => withCanvasTarget(target, act);

type Spot = { x: number; y: number };
type Layer = { show: (label: string, spot?: Spot) => void; finish: () => void; redraw: () => void };

const START = { x: 100, y: 75 };
const ELSEWHERE = { x: 292, y: 225 };

const treeLayer = (): Layer => {
  const forest = onStage(() => new GraphicalForest());
  const stepOf = (label: string, spot: Spot): DrawnTrees => ({
    nodes: [{ key: '0x1', label, ...spot }],
    edges: [],
    names: [],
  });
  return {
    show: (label, spot = START) => onStage(() => forest.show(stepOf(label, spot))),
    finish: () => onStage(() => forest.finish()),
    redraw: () => onStage(() => forest.redraw()),
  };
};

const listLayer = (): Layer => {
  const lists = onStage(() => new GraphicalLists());
  const stepOf = (label: string, spot: Spot): DrawnLists => ({
    nodes: [{ key: '0x1', label, ...spot }],
    arrows: [],
    names: [],
  });
  return {
    show: (label, spot = START) => onStage(() => lists.show(stepOf(label, spot))),
    finish: () => onStage(() => lists.finish()),
    redraw: () => onStage(() => lists.redraw()),
  };
};

/** The one node on the canvas: its text, every title in it, and what takes the pointer. */
const nodeDrawn = () => {
  const canvas = document.querySelector(target.canvas)!;
  const [circle, ...others] = canvas.querySelectorAll('circle');
  const texts = [...canvas.querySelectorAll('text')];
  if (!circle || others.length > 0 || texts.length !== 1) {
    throw new Error(`expected one node, found ${others.length + (circle ? 1 : 0)} circles`);
  }
  return {
    circle,
    text: texts[0],
    says: texts[0].textContent,
    titles: [...canvas.querySelectorAll('title')].map((title) => title.textContent),
    titlesInCircle: circle.querySelectorAll(':scope > title').length,
  };
};

const LONG = '3.14159265358979';
const OTHER_LONG = '"hello, world"';

describe.each([
  ['a tree', treeLayer],
  ['a list', listLayer],
])('a node of %s', (_, newLayer) => {
  it.each([
    ['7', '7', []],
    ['999', '999', []],
    ['1000', '1000', ['1000']],
    [LONG, '3.141593', [LONG]],
  ])('new with label %s: says %s, with titles %j', (label, says, titles) => {
    const layer = newLayer();
    layer.show(label);
    layer.finish();
    const drawn = nodeDrawn();
    expect(
      { says: drawn.says, titles: drawn.titles, titlesInCircle: drawn.titlesInCircle },
      `a new node with label ${label}: its text, and the titles, each in its circle`
    ).toEqual({ says, titles, titlesInCircle: titles.length });
  });

  it('keeps the title right as its label changes, before and after the motion ends', () => {
    const layer = newLayer();
    const steps: [label: string, says: string, titles: string[]][] = [
      ['5', '5', []],
      [LONG, '3.141593', [LONG]],
      [OTHER_LONG, '"hello…', [OTHER_LONG]],
      ['123456', '123456', ['123456']],
      ['8', '8', []],
      [LONG, '3.141593', [LONG]],
      ['??', '??', []],
    ];
    const seen = steps.map(([label]) => {
      layer.show(label);
      const during = nodeDrawn();
      layer.finish();
      const after = nodeDrawn();
      return { label, during: [during.says, during.titles], after: [after.says, after.titles] };
    });
    expect(
      seen,
      `one node whose label goes ${steps.map(([label]) => label).join(', ')}: what it says and every title on the canvas, right after show() and after finish()`
    ).toEqual(
      steps.map(([label, says, titles]) => ({
        label,
        during: [says, titles],
        after: [says, titles],
      }))
    );
  });

  it('has the one title when redrawn from nothing', () => {
    const layer = newLayer();
    layer.show('5');
    layer.show(LONG);
    layer.redraw();
    const { says, titles } = nodeDrawn();
    expect({ says, titles }, `label 5, then ${LONG}, then redraw()`).toEqual({
      says: '3.141593',
      titles: [LONG],
    });
  });

  it('lets the pointer through its label to the circle', () => {
    const layer = newLayer();
    const through = ['5', LONG, '8'].map((label) => {
      layer.show(label);
      const { text, circle } = nodeDrawn();
      return [text.getAttribute('pointer-events'), circle.getAttribute('pointer-events')];
    });
    expect(
      through,
      `pointer-events of the label and of the circle, for label 5, ${LONG}, then 8`
    ).toEqual([
      ['none', null],
      ['none', null],
      ['none', null],
    ]);
  });

  it('keeps its label in the middle, staying put or moving as the label changes', () => {
    const layer = newLayer();
    const steps: [string, Spot][] = [
      ['5', START],
      [LONG, START],
      ['42', ELSEWHERE],
      [OTHER_LONG, START],
    ];
    const places = steps.map(([label, spot]) => {
      layer.show(label, spot);
      layer.finish();
      const { circle, text } = nodeDrawn();
      return { circle: middleOf(circle), label: middleOf(text), opacity: opacityOf(text) };
    });
    expect(
      places,
      `labels ${steps.map(([label, { x, y }]) => `${label} at ${x},${y}`).join('; ')}: the centres of the circle and of its text`
    ).toEqual(steps.map(([, spot]) => ({ circle: spot, label: spot, opacity: 1 })));
  });
});
