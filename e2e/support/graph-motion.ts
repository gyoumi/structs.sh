import type { Page } from '@playwright/test';

/** Read both ends of each surviving line in the same animation frame as the moving circles. */
export async function watchGraphMotion(page: Page, step: () => Promise<void>) {
  const watcher = await page.locator('#visualiser-canvas').evaluateHandle(canvas => {
    const visible = (el: Element) => Number(getComputedStyle(el).opacity) > 0;
    const read = () => {
      const nodes = Array.from(canvas.querySelectorAll('circle')).filter(visible).map(circle => ({
        label: Number(circle.nextElementSibling?.textContent),
        x: circle.cx.baseVal.value,
        y: circle.cy.baseVal.value,
      }));
      const endpoint = (point: DOMPoint) => {
        // The 9-12 edge turns 45 degrees. Its interpolated endpoints cut inside the
        // 26-unit rim by up to 26 * (1 - cos(22.5 degrees)), just under two units.
        const hit = nodes.find(node => {
          const distance = Math.hypot(node.x - point.x, node.y - point.y);
          return distance >= 24 && distance <= 26.5;
        });
        return hit?.label ?? -1;
      };
      const edges = Array.from(canvas.querySelectorAll<SVGGeometryElement>('path, line'))
        .filter(line => !line.closest('defs') && visible(line))
        .map(line => [endpoint(line.getPointAtLength(0)), endpoint(line.getPointAtLength(line.getTotalLength()))]
          .sort((a, b) => a - b).join('-'))
        .sort((a, b) => parseInt(a) - parseInt(b));
      return { y9: Math.round(nodes.find(node => node.label === 9)?.y ?? NaN), edges };
    };
    const frames = [read()];
    const sample = () => {
      frames.push(read());
      pending = requestAnimationFrame(sample);
    };
    let pending = requestAnimationFrame(sample);
    return () => {
      cancelAnimationFrame(pending);
      return [...frames, read()];
    };
  });
  try {
    await step();
    return await watcher.evaluate(stop => stop());
  } finally {
    await watcher.dispose();
  }
}
