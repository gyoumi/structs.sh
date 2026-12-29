import { expect } from '@playwright/test';
import type { DebuggerPage } from './debugger-page';
import { drawingView } from './debugger-pan';

/** The parts of the drawing a user can see, and those more than 1px outside the svg. */
export type DrawingFit = { seen: string[]; outside: string[] };

/**
 * Each visible node's circle (as "node 3"), pointer name ("list") and arrow
 * ("arrow 3->1") of the tree and list layers, and which of them have their box
 * more than 1px outside the svg's. A layer's shapes are siblings: a text in the
 * middle of a circle is that node's value and any other is a name, and an arrow
 * goes between the nodes nearest its two ends. Shapes at opacity 0, such as those
 * on their way out from the step before, are left out.
 */
export async function drawingFit({ visualiser }: DebuggerPage): Promise<DrawingFit> {
  return visualiser.locator('svg:has(circle)').evaluate((svg) => {
    const frame = svg.getBoundingClientRect();
    const isOutside = (element: Element) => {
      const box = element.getBoundingClientRect();
      return box.left < frame.left - 1 || box.top < frame.top - 1 || box.right > frame.right + 1 || box.bottom > frame.bottom + 1;
    };
    const parts: [string, Element][] = [];
    for (const layer of svg.querySelectorAll('#debugger-trees-canvas, #debugger-lists-canvas')) {
      const shown = <T extends SVGGraphicsElement>(selector: string) =>
        [...layer.querySelectorAll<T>(selector)].filter((el) => !el.closest('defs') && el.checkVisibility({ opacityProperty: true }));
      const names = new Set(shown<SVGTextElement>('text'));
      const nodes = shown<SVGCircleElement>('circle').map((circle) => {
        const { x, y, width, height } = circle.getBBox();
        const centre = { x: x + width / 2, y: y + height / 2 };
        const value = [...names].find((text) => {
          const box = text.getBBox();
          return Math.hypot(box.x + box.width / 2 - centre.x, box.y + box.height / 2 - centre.y) < width / 2;
        });
        if (value) names.delete(value);
        parts.push([`node ${value?.textContent ?? '(no value)'}`, circle]);
        return { centre, value: value?.textContent ?? '(no value)' };
      });
      for (const name of names) parts.push([name.textContent?.trim() ?? '', name]);
      const nodeAt = (end: DOMPoint) => {
        const away = nodes.map(({ centre }) => Math.hypot(centre.x - end.x, centre.y - end.y));
        return nodes[away.indexOf(Math.min(...away))]?.value;
      };
      for (const arrow of shown<SVGGeometryElement>('line[marker-end], path[marker-end]')) {
        const length = arrow.getTotalLength();
        parts.push([`arrow ${nodeAt(arrow.getPointAtLength(0))}->${nodeAt(arrow.getPointAtLength(length))}`, arrow]);
      }
    }
    return {
      seen: parts.map(([name]) => name).sort(),
      outside: parts.filter(([, element]) => isOutside(element)).map(([name]) => name).sort(),
    };
  });
}

/** The viewBox and percent label once two reads 300ms apart agree: the locked view's 1.25s glide has ended. */
export async function settledDrawingView(debuggerPage: DebuggerPage) {
  let last = '';
  await expect.poll(async () => {
    const now = JSON.stringify(await drawingView(debuggerPage));
    const still = now === last;
    last = now;
    return still;
  }, { message: 'the debugger drawing\'s viewBox and label should come to rest', intervals: [300], timeout: 10_000 }).toBe(true);
  return drawingView(debuggerPage);
}
