// @vitest-environment jsdom
import '@/test/setup';
import { Timeline } from '@svgdotjs/svg.js';
import { afterEach, describe, expect, it } from 'vitest';
import { stubSvgLayout } from '@/test/svgLayout';
import { namedCanvasTarget, withCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import GraphicalLinkedListNode from '@/visualiser-src/linked-list-visualiser/data-structure/GraphicalLinkedListNode';
import { createPointerArrow } from '@/visualiser-src/linked-list-visualiser/data-structure/pointerMarkers';
import ListAnimationProducer, { markerTranslate } from './ListAnimationProducer';

stubSvgLayout({ groups: true });

const TARGET = namedCanvasTarget('list-motion-test');

const mountCanvas = (): SVGSVGElement => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  group.id = TARGET.canvas.slice(1);
  group.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'defs'));
  svg.appendChild(group);
  document.body.appendChild(svg);
  return svg;
};

afterEach(() => {
  document.body.innerHTML = '';
});

describe('ListAnimationProducer.moveMarker easing parity', () => {
  it('moves the pointer marker at the same ease-out pace as its node mid-animation', () => {
    mountCanvas();
    const from = { x: 100, y: 25 };
    const to = { x: 202, y: 207 };

    const { node, marker, producer } = withCanvasTarget(TARGET, () => {
      const drawing = GraphicalLinkedListNode.drawing('5');
      drawing.boxTarget.cx(from.x).cy(from.y).opacity(1);
      drawing.numberTarget.cx(from.x).cy(from.y).opacity(1);
      drawing.x = from.x;
      drawing.y = from.y;

      const arrow = createPointerArrow();
      arrow.transform(markerTranslate(from)).opacity(1);

      const anim = new ListAnimationProducer();
      anim.moveNodeTo(drawing, to);
      anim.moveMarker(arrow, to);
      anim.finishSequence();
      return { node: drawing, marker: arrow, producer: anim };
    });

    const timeline = new Timeline().persist(true);
    producer.allRunners[0].runners.forEach((runner) => {
      timeline.schedule(runner, 0, 'absolute');
    });

    [100, 200, 300].forEach((ms) => {
      timeline.time(ms);
      const circleX = Number(node.boxTarget.cx());
      const circleY = Number(node.boxTarget.cy());
      const { translateX = 0, translateY = 0 } = marker.transform();
      const markerX = translateX + 25;
      const markerTop = translateY;

      expect(
        {
          dx: Math.round((markerX - circleX) * 100) / 100,
          dy: Math.round((markerTop - (circleY + 26)) * 100) / 100,
        },
        `moveMarker and moveNodeTo from (${from.x},${from.y}) to (${to.x},${to.y}) at t=${ms}ms (of 400ms): marker must stay locked at (circle.x, circle.y + 26)`
      ).toEqual({ dx: 0, dy: 0 });
    });
  });
});
