// @vitest-environment jsdom
import '@/test/setup';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { stubSvgLayout } from '@/test/svgLayout';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { namedCanvasTarget, withCanvasTarget } from '../../common/canvasTarget';
import { canvasTheme, setCanvasTheme } from '../../common/canvasTheme';
import { treeNodeFontSize } from '../../common/GenericGraphicalTreeNode';
import VisualiserController from '../../controller/VisualiserController';
import LinkedListAnimationProducer from '../animation-producer/LinkedListAnimationProducer';
import { nodePathWidth, topOffset } from '../util/constants';
import { cubicPath, getPointerPath, listNodeFontSize } from '../util/util';
import GraphicalLinkedListNode from './GraphicalLinkedListNode';
import { createPointerArrow, createPointerLabel, drawPointerMarkers } from './pointerMarkers';

// Shared linked-list parts used by both the linked list page and the
// debugger's SVG.js list layer (docs/structs-compiler.md, section 18).

stubSvgLayout({ groups: true });

const STAGE = namedCanvasTarget('shared-list-parts');

const mountStage = () => {
  const id = STAGE.canvas.slice(1);
  document.body.innerHTML =
    `<div id="${STAGE.container}"><svg><g id="${id}"><defs></defs></g></svg></div>` +
    `<svg id="${STAGE.code.slice(1)}"></svg><div id="${STAGE.codeContainer}"></div>`;
};

const onStage = <T>(fn: () => T): T => withCanvasTarget(STAGE, fn);

const playAndFinish = (build: (producer: LinkedListAnimationProducer) => void) =>
  onStage(() => {
    const controller = new VisualiserController();
    const producer = new LinkedListAnimationProducer();
    build(producer);
    producer.finishSequence();
    controller.constructTimeline(producer, () => {});
    controller.finish();
  });

const parseNumbers = (d: string | null) => (d ?? '').match(/-?\d*\.?\d+(?:e-?\d+)?/gi)?.map(Number);

beforeEach(() => {
  mountStage();
  setCanvasTheme(canvasThemes.light);
});

afterEach(() => {
  setCanvasTheme();
});

describe('listNodeFontSize and cubicPath', () => {
  it.each<[number | string, string]>([
    [5, '24'],
    [42, '24'],
    ['??', '24'],
    ['a', '24'],
    ["'a'", treeNodeFontSize("'a'")],
    ['{…}', treeNodeFontSize('{…}')],
    ['3.14159265…', treeNodeFontSize('3.14159265…')],
    [-2147483648, treeNodeFontSize(-2147483648)],
  ])('listNodeFontSize(%j) returns %s, matching treeNodeFontSize', (value, expected) => {
    expect(
      listNodeFontSize(value),
      `listNodeFontSize(${JSON.stringify(value)}): scales string and number labels inside a 50px circle identically to treeNodeFontSize`
    ).toBe(expected);
  });

  it('cubicPath formats a four-point cubic as M x0,y0 C x1,y1 x2,y2 x3,y3', () => {
    const curve = [
      { x: 126, y: 25 },
      { x: 140.5, y: 25 },
      { x: 154, y: 25.25 },
      { x: 168.5, y: 25 },
    ] as const;
    expect(
      cubicPath(curve),
      `cubicPath(${JSON.stringify(curve)}): exact SVG cubic path string`
    ).toBe('M 126,25 C 140.5,25 154,25.25 168.5,25');
  });
});

describe('GraphicalLinkedListNode.drawing and .from', () => {
  it('drawing(label) creates hidden circle, text, path, and owned marker at (0, 0)', () => {
    const drawing = onStage(() => GraphicalLinkedListNode.drawing('{…}'));
    const markerId = drawing.arrowTarget.id();
    expect(
      {
        x: drawing.x,
        y: drawing.y,
        boxTag: drawing.boxTarget.node.tagName.toLowerCase(),
        boxOpacity: Number(drawing.boxTarget.attr('opacity')),
        boxRadius: Number(drawing.boxTarget.attr('r')),
        text: drawing.numberTarget.text(),
        fontSize: String(drawing.numberTarget.attr('font-size')),
        textOpacity: Number(drawing.numberTarget.attr('opacity')),
        pathTag: drawing.pointerTarget.node.tagName.toLowerCase(),
        pathOpacity: Number(drawing.pointerTarget.attr('opacity')),
        markerTag: drawing.arrowTarget.node.tagName.toLowerCase(),
        markerEnd: drawing.pointerTarget.attr('marker-end'),
        markerInDoc: document.getElementById(markerId) !== null,
      },
      'GraphicalLinkedListNode.drawing("{…}"): hidden circle, text scaled with listNodeFontSize, path wired to its own <marker> in <defs>, starting at (0, 0)'
    ).toEqual({
      x: 0,
      y: 0,
      boxTag: 'circle',
      boxOpacity: 0,
      boxRadius: 25,
      text: '{…}',
      fontSize: listNodeFontSize('{…}'),
      textOpacity: 0,
      pathTag: 'path',
      pathOpacity: 0,
      markerTag: 'marker',
      markerEnd: `url(#${markerId})`,
      markerInDoc: true,
    });

    drawing.arrowTarget.remove();
    expect(
      document.getElementById(markerId),
      `removing arrowTarget (#${markerId}): removes the node’s <marker> from <defs>`
    ).toBeNull();
  });

  it('from(input) keeps plotting a quadratic Q pointer path for the linked list page', () => {
    const node = onStage(() => GraphicalLinkedListNode.from(42));
    const plotted = String(node.pointerTarget.attr('d') ?? '');
    const expected = getPointerPath(0, topOffset, nodePathWidth, topOffset);
    expect(
      {
        value: node.value,
        hasQ: plotted.includes('Q'),
        hasC: plotted.includes('C'),
        numbers: parseNumbers(plotted),
      },
      `GraphicalLinkedListNode.from(42): pointerTarget d="${plotted}" preserves Q-path geometry from getPointerPath (${expected})`
    ).toEqual({
      value: 42,
      hasQ: true,
      hasC: false,
      numbers: parseNumbers(expected),
    });
  });
});

describe('pointerMarkers', () => {
  it('createPointerArrow() returns a hidden <g data-pointer-marker="true"> with the triangle path', () => {
    const arrow = onStage(() => createPointerArrow());
    const path = arrow.node.querySelector('path');
    expect(
      {
        tag: arrow.node.tagName.toLowerCase(),
        markerAttr: arrow.node.getAttribute('data-pointer-marker'),
        opacity: Number(arrow.attr('opacity')),
        pathD: path?.getAttribute('d'),
        fill: path?.getAttribute('fill')?.toUpperCase(),
        stroke: path?.getAttribute('stroke')?.toUpperCase(),
      },
      'createPointerArrow(): hidden <g data-pointer-marker="true"> holding the list page’s triangle path in currFill/currStroke'
    ).toEqual({
      tag: 'g',
      markerAttr: 'true',
      opacity: 0,
      pathD: 'M18 27L25 1L32 27L25 23L18 27Z',
      fill: canvasTheme.currFill.toUpperCase(),
      stroke: canvasTheme.currStroke.toUpperCase(),
    });
  });

  it('createPointerLabel(name) returns a hidden <text> styled in canvasTheme pointerLabelColor', () => {
    const label = onStage(() => createPointerLabel('head'));
    expect(
      {
        tag: label.node.tagName.toLowerCase(),
        text: label.text(),
        opacity: Number(label.attr('opacity')),
        fontFamily: label.attr('font-family'),
        fontSize: String(label.attr('font-size')).replace(/px$/, ''),
        fontWeight: String(label.attr('font-weight')),
        anchor: label.attr('text-anchor'),
        fill: String(label.attr('fill')).toUpperCase(),
      },
      'createPointerLabel("head"): hidden standalone <text> with fontFamily, size 18, weight 600, middle anchor, pointerLabelColor'
    ).toEqual({
      tag: 'text',
      text: 'head',
      opacity: 0,
      fontFamily: canvasTheme.fontFamily,
      fontSize: '18',
      fontWeight: '600',
      anchor: 'middle',
      fill: canvasTheme.pointerLabelColor.toUpperCase(),
    });
  });

  it('drawPointerMarkers() keeps non-hidden labels inside #current/#prev and preserves the glyph fallback', () => {
    onStage(() => drawPointerMarkers());
    const curr = document.querySelector(`${STAGE.canvas} #current`);
    const prev = document.querySelector(`${STAGE.canvas} #prev`);
    const currText = curr?.querySelector('text');
    const prevText = prev?.querySelector('text');
    expect(
      {
        currOpacity: Number(curr?.getAttribute('opacity')),
        prevOpacity: Number(prev?.getAttribute('opacity')),
        currLabel: currText?.textContent,
        currLabelHidden: currText?.getAttribute('opacity') === '0',
        prevLabel: prevText?.textContent,
        prevLabelHidden: prevText?.getAttribute('opacity') === '0',
      },
      'drawPointerMarkers() with textPointerLabels=true: hidden #current and #prev groups with non-hidden child labels curr and prev'
    ).toEqual({
      currOpacity: 0,
      prevOpacity: 0,
      currLabel: 'curr',
      currLabelHidden: false,
      prevLabel: 'prev',
      prevLabelHidden: false,
    });

    mountStage();
    setCanvasTheme({ ...canvasThemes.light, textPointerLabels: false });
    onStage(() => drawPointerMarkers());
    const currGlyph = document.querySelector(`${STAGE.canvas} #current`);
    const prevGlyph = document.querySelector(`${STAGE.canvas} #prev`);
    expect(
      {
        currTexts: currGlyph?.querySelectorAll('text').length,
        currPaths: currGlyph?.querySelectorAll('path').length,
        prevTexts: prevGlyph?.querySelectorAll('text').length,
        prevPaths: prevGlyph?.querySelectorAll('path').length,
      },
      'drawPointerMarkers() with textPointerLabels=false: uses glyph <path> fallback instead of <text> in #current and #prev'
    ).toEqual({
      currTexts: 0,
      currPaths: 2,
      prevTexts: 0,
      prevPaths: 2,
    });
  });
});

describe('LinkedListAnimationProducer shared motion primitives', () => {
  const curveA = [
    { x: 126, y: 25 },
    { x: 140, y: 25 },
    { x: 154, y: 25 },
    { x: 168.5, y: 25 },
  ] as const;
  const curveB = [
    { x: 126, y: 207 },
    { x: 171, y: 207 },
    { x: 157, y: 70 },
    { x: 178.3, y: 48.7 },
  ] as const;

  it('createNodeAtSpot, moveNodeTo, and freeNodeDrawing place, move, and fade out a node drawing', () => {
    const drawing = onStage(() => GraphicalLinkedListNode.drawing('7'));

    playAndFinish((producer) => producer.createNodeAtSpot(drawing, { x: 100, y: 25 }));
    expect(
      {
        cx: drawing.boxTarget.cx(),
        cy: drawing.boxTarget.cy(),
        boxOpacity: Number(drawing.boxTarget.attr('opacity')),
        textX: drawing.numberTarget.cx(),
        textY: drawing.numberTarget.cy(),
        textOpacity: Number(drawing.numberTarget.attr('opacity')),
      },
      'createNodeAtSpot(drawing, { x: 100, y: 25 }) after finish(): circle and label sit at (100, 25) with opacity 1'
    ).toEqual({ cx: 100, cy: 25, boxOpacity: 1, textX: 100, textY: 25, textOpacity: 1 });

    playAndFinish((producer) => producer.moveNodeTo(drawing, { x: 202, y: 207 }));
    expect(
      {
        cx: drawing.boxTarget.cx(),
        cy: drawing.boxTarget.cy(),
        textX: drawing.numberTarget.cx(),
        textY: drawing.numberTarget.cy(),
      },
      'moveNodeTo(drawing, { x: 202, y: 207 }) after finish(): circle and label move together to (202, 207)'
    ).toEqual({ cx: 202, cy: 207, textX: 202, textY: 207 });

    playAndFinish((producer) => {
      producer.showArrow(drawing.pointerTarget, curveA);
    });
    playAndFinish((producer) => producer.freeNodeDrawing(drawing));
    expect(
      {
        boxOpacity: Number(drawing.boxTarget.attr('opacity')),
        textOpacity: Number(drawing.numberTarget.attr('opacity')),
        pathOpacity: Number(drawing.pointerTarget.attr('opacity')),
      },
      'freeNodeDrawing(drawing) after finish(): circle, text, and outgoing path all fade to opacity 0'
    ).toEqual({ boxOpacity: 0, textOpacity: 0, pathOpacity: 0 });
  });

  it('showArrow plots the cubic synchronously before fading in; moveArrow morphs cubic→cubic; hideArrow fades out', () => {
    const drawing = onStage(() => GraphicalLinkedListNode.drawing('1'));

    onStage(() => {
      const producer = new LinkedListAnimationProducer();
      producer.showArrow(drawing.pointerTarget, curveA);
      const immediateD = String(drawing.pointerTarget.attr('d') ?? '');
      expect(
        {
          hasC: immediateD.includes('C'),
          numbers: parseNumbers(immediateD),
          opacityBeforePlay: Number(drawing.pointerTarget.attr('opacity')),
        },
        `showArrow(path, curveA) BEFORE timeline runs: plots cubic synchronously (d="${immediateD}") while still hidden`
      ).toEqual({
        hasC: true,
        numbers: [126, 25, 140, 25, 154, 25, 168.5, 25],
        opacityBeforePlay: 0,
      });

      const controller = new VisualiserController();
      producer.finishSequence();
      controller.constructTimeline(producer, () => {});
      controller.finish();
    });

    expect(
      Number(drawing.pointerTarget.attr('opacity')),
      'showArrow(path, curveA) after finish(): arrow opacity is 1'
    ).toBe(1);

    playAndFinish((producer) => producer.moveArrow(drawing.pointerTarget, curveB));
    const morphedD = String(drawing.pointerTarget.attr('d') ?? '');
    expect(
      {
        hasC: morphedD.includes('C'),
        numbers: parseNumbers(morphedD)?.map((n) => Math.round(n * 10) / 10),
      },
      `moveArrow(path, curveB) after finish(): morphs full cubic without truncation (d="${morphedD}")`
    ).toEqual({
      hasC: true,
      numbers: [126, 207, 171, 207, 157, 70, 178.3, 48.7],
    });

    playAndFinish((producer) => producer.hideArrow(drawing.pointerTarget));
    expect(
      Number(drawing.pointerTarget.attr('opacity')),
      'hideArrow(path) after finish(): arrow opacity fades to 0'
    ).toBe(0);
  });
});
