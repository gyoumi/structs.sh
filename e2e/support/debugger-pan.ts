import { expect } from '@playwright/test';
import type { DebuggerPage } from './debugger-page';

type Point = { x: number; y: number };
type Start = 'edge' | 'pointer' | 'label' | 'background';

/** Screen positions in the two-node list. Shapes on their way out can still be in the SVG, see-through. */
async function positions(debuggerPage: DebuggerPage) {
  return debuggerPage.visualiser.locator('#debugger-lists-canvas').evaluate((list) => {
    const centre = (element: Element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    };
    const shown = (selector: string) =>
      [...list.querySelectorAll(selector)].filter((el) => !el.closest('defs') && el.checkVisibility({ opacityProperty: true }));
    const parts: Record<string, Point> = {};
    const texts = shown('text');
    for (const circle of shown('circle')) {
      const at = centre(circle);
      const label = texts.find((text) => Math.hypot(centre(text).x - at.x, centre(text).y - at.y) < circle.getBoundingClientRect().width / 2);
      if (label) parts[`node ${label.textContent}`] = at;
    }
    for (const arrow of shown('path[marker-end]')) parts.edge = centre(arrow);
    for (const marker of shown('g[data-pointer-marker="true"]')) parts.pointer = centre(marker);
    const name = texts.find((text) => text.textContent === 'list');
    if (name) {
      parts.label = centre(name);
      parts.background = { x: name.getBoundingClientRect().left - 6, y: parts.label.y };
    }
    return parts;
  });
}

export async function unlockDrawing({ page }: DebuggerPage) {
  await page.getByRole('button', { name: 'Unlock Visualizer View', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Lock Visualizer View', exact: true }),
    'after unlocking the debugger drawing, the control should offer to lock it').toBeVisible();
}

export async function dragDrawing(debuggerPage: DebuggerPage, start: Start, dx: number) {
  const { page } = debuggerPage;
  const before = await positions(debuggerPage);
  const context = `linked_list.c line 19, dragging ${start} by ${dx}px`;
  expect(Object.keys(before).sort(), `${context} needs both nodes, the edge and the list pointer and label`)
    .toEqual(['background', 'edge', 'label', 'node 2', 'node 3', 'pointer']);
  const { x, y } = before[start];
  await page.mouse.move(x, y);
  await page.mouse.down();
  // Move through the label. Jumping to the far side in one event can miss native text selection.
  await page.mouse.move(x + dx, y, { steps: 8 });
  await page.mouse.up();
  // Let the browser paint the final pointer movement before checking for a stationary drawing.
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));

  const after = await positions(debuggerPage);
  expect(Object.keys(after).sort(), `${context} should leave every part visible`).toEqual(Object.keys(before).sort());
  const movement = Object.entries(before)
    .filter(([name]) => name !== 'background')
    .map(([name, from]) => ({ name, dx: after[name].x - from.x, dy: after[name].y - from.y }));
  const pan = after['node 2'].x - before['node 2'].x;
  return { movement, pan, selected: await page.evaluate(() => window.getSelection()?.toString()) };
}
