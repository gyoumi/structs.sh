import type { Page } from '@playwright/test';
import { describeList, LIST_ROLES, READ_LIST_SOURCE, type DescribedList, type ListView } from './list-view';
import { stepToTheEnd, type SteppedBase, type StepWork } from './step-loop';

/** What one Next step left behind: the code line marked, the drawing, and anything the step worked on that was off screen. */
export interface ListStep extends SteppedBase {
  view: ListView;
}

/** Runs inside the page (installed by stepToTheEnd): a settled step keeps its whole view. */
function recordListStep(view: ListView): { view: ListView } {
  return { view };
}

/**
 * Runs inside the page (installed by stepToTheEnd): what a step worked on that was not wholly on screen, inside
 * both the stage and the window. A step works on every node lit in the accent colour (the node being added, the
 * one found, or the one about to be deleted), on `curr` and `prev` while they show, and on the node each of them
 * sits under: the circle and the number of each such node, and the triangle and label of each pointer. Nodes
 * turned red as the walk passes them aren't counted: a long walk leaves more of them than a screen holds.
 */
function listOffScreen({ svg, roles, visible }: StepWork<ListView>): string[] {
  const opacity = (element: Element) => {
    let value = 1;
    for (let el: Element | null = element; el && el !== svg.parentElement; el = el.parentElement) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return 0;
      value *= Number(style.opacity);
    }
    return value;
  };
  const show = (b: { left: number; top: number; right: number; bottom: number }) => `x ${Math.round(b.left)}..${Math.round(b.right)}, y ${Math.round(b.top)}..${Math.round(b.bottom)}`;
  const out: string[] = [];
  const check = (what: string, element: Element | null | undefined) => {
    if (!element) return;
    const box = element.getBoundingClientRect();
    const inside = box.left >= visible.left - 1 && box.right <= visible.right + 1 && box.top >= visible.top - 1 && box.bottom <= visible.bottom + 1;
    if (!inside) out.push(`${what} at ${show(box)}, outside ${show(visible)}`);
  };
  const circles = Array.from(svg.querySelectorAll(':scope > circle')).filter((circle) => opacity(circle) > 0);
  const worked = new Set<Element>(circles.filter((circle) => roles[getComputedStyle(circle).stroke] === 'accent'));
  for (const id of ['current', 'prev']) {
    const group = svg.querySelector(`:scope > g#${id}`);
    if (!group || opacity(group) === 0) continue;
    const triangle = group.querySelector('path');
    const name = id === 'current' ? 'curr' : 'prev';
    check(`${name}'s triangle`, triangle);
    check(`${name}'s label`, group.querySelector('text'));
    if (!triangle) continue;
    const tip = triangle.getBoundingClientRect();
    const under = circles
      .filter((circle) => circle.getBoundingClientRect().bottom <= tip.top + 1)
      .sort((a, b) => Math.abs(a.getBoundingClientRect().left + a.getBoundingClientRect().width / 2 - (tip.left + tip.width / 2)) - Math.abs(b.getBoundingClientRect().left + b.getBoundingClientRect().width / 2 - (tip.left + tip.width / 2)))[0];
    if (under) worked.add(under);
  }
  for (const circle of worked) {
    const value = circle.nextElementSibling?.textContent ?? '?';
    check(`node ${value}`, circle);
    check(`node ${value}'s number`, circle.nextElementSibling);
  }
  return out;
}

/** Reads the linked list visualiser's drawing (#visualiser-canvas) and steps through a run; list-view.ts says how the drawing is read. */
export class ListDrawing {
  constructor(private readonly page: Page) {}

  /** The drawing as it is now. */
  async view(): Promise<ListView> {
    await this.page.locator('#visualiser-canvas').waitFor({ state: 'attached' });
    return this.page.evaluate<ListView>(`(${READ_LIST_SOURCE})(document.querySelector('#visualiser-canvas'), ${JSON.stringify(LIST_ROLES)})`);
  }

  /** `describeList` of the drawing as it is now. */
  async describedNow(): Promise<DescribedList> {
    return describeList(await this.view());
  }

  /**
   * From a paused point, presses Next step until the run's last step, one step at a time, with the checks
   * `stepToTheEnd` in step-loop.ts makes at every step (a tap reaches Next step, the step settles in the drawing
   * and on screen, the readout and play button hold, one code line is marked). Returns what each step left.
   */
  async stepToTheEnd(context: string): Promise<ListStep[]> {
    return stepToTheEnd<{ view: ListView }>(this.page, context, {
      script: [`window.readListView = ${READ_LIST_SOURCE};`, `window.recordListStep = ${recordListStep.toString()};`, `window.listOffScreen = ${listOffScreen.toString()};`].join('\n'),
      read: 'readListView',
      record: 'recordListStep',
      offScreen: 'listOffScreen',
      shapes: ':scope > circle, :scope > path, :scope > text, :scope > g > path, :scope > g > text',
      roles: LIST_ROLES,
    });
  }
}
