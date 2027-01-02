import type { Page } from '@playwright/test';
import { arrowheadOf, paintedBox, paintShows, shownStrength, strokeShows } from './drawing-geometry';
import { describeList, type DescribedList, type ListView } from './list-notation';
import { LIST_ROLES, PAINTED_SHAPES, READ_LIST_SOURCE } from './list-view';
import { stepToTheEnd, type SteppedBase, type StepWork } from './step-loop';

/** What one Next step left behind: the code line marked, the drawing, and anything the step worked on that was off screen. */
export interface ListStep extends SteppedBase {
  view: ListView;
}

/** Runs inside the page (installed by stepToTheEnd): a settled step keeps its whole view. */
function recordListStep(view: ListView): { view: ListView } {
  return { view };
}

/** The helpers listOffScreen finds on `window`, installed by `ListDrawing.stepToTheEnd`. */
interface OffScreenHelpers {
  listShownStrength: typeof shownStrength;
  listPaintShows: typeof paintShows;
  listStrokeShows: typeof strokeShows;
  listPaintedBox: typeof paintedBox;
  listArrowheadOf: typeof arrowheadOf;
  listPaintedShapes: string;
}

/**
 * Runs inside the page (installed by stepToTheEnd): every shape drawn after a step that is not wholly on screen,
 * inside both the stage and the window, or that the stage's own controls (the zoom buttons, the topic chip, ...)
 * cover, and every node drawn narrower than the smallest size (24.33px). A list too long for the stage at that size is
 * panned, so shapes away from the one being worked on may be named; `workedOnOffScreen` keeps those that matter. Read are
 * each node's circle, number and arrow, the word head and the head arrow, and the triangle and label of `curr`
 * and `prev`. A shape is drawn as list-view.ts judges it: its fill, its stroke or its arrowhead painted, some
 * size, and shown through every ancestor (shownStrength). Its extent is what it paints (paintedBox: its stroke's
 * width and its arrowhead included). Each is named by what it is in the list. Today's build keeps what is
 * being worked on clear of the controls on both the desktop and the phone, at every step of every long run, and has no
 * clip or mask on any shape or anything above it.
 */
function listOffScreen({ svg, visible, controls }: StepWork<ListView>): string[] {
  const { listShownStrength: strength, listPaintShows: fills, listStrokeShows: strokes, listPaintedBox: paintedBoxOf, listArrowheadOf: headOf, listPaintedShapes: selector } = window as unknown as OffScreenHelpers;
  const show = (b: { left: number; top: number; right: number; bottom: number }) => `x ${Math.round(b.left)}..${Math.round(b.right)}, y ${Math.round(b.top)}..${Math.round(b.bottom)}`;
  const valueOf = (circle: Element | null | undefined) => (circle?.tagName === 'circle' ? (circle.nextElementSibling?.textContent ?? '?') : '?');
  const name = (shape: Element): string => {
    const pointer = shape.closest('g#current, g#prev');
    if (pointer) return `${pointer.id === 'current' ? 'curr' : 'prev'}'s ${shape.tagName === 'text' ? 'label' : 'triangle'}`;
    if (shape.tagName === 'circle') return `node ${valueOf(shape)}`;
    if (shape.tagName === 'text') return shape.textContent?.trim() === 'head' && shape.previousElementSibling?.tagName !== 'circle' ? 'the word head' : `node ${valueOf(shape.previousElementSibling)}'s number`;
    if (shape.tagName === 'path' && shape.nextElementSibling?.tagName === 'circle') return `node ${valueOf(shape.nextElementSibling)}'s arrow`;
    if (shape.tagName === 'path' && shape.previousElementSibling?.textContent?.trim() === 'head') return 'the head arrow';
    return `a ${shape.tagName}`;
  };
  const out: string[] = [];
  for (const shape of Array.from(svg.querySelectorAll<SVGGraphicsElement>(selector))) {
    if (shape.closest('defs, marker, clipPath, mask, pattern, symbol') || strength(shape) === 0) continue;
    const box = paintedBoxOf(shape, fills, strokes, headOf);
    if (!box || (box.right - box.left === 0 && box.bottom - box.top === 0)) continue;
    // A clip or mask on the shape or anything above it can hide it without changing its box. Today's page has none.
    for (let el: Element | null = shape; el; el = el.parentElement) {
      const style = getComputedStyle(el);
      const clip = style.clipPath !== 'none' ? `clip-path ${style.clipPath}` : style.maskImage && style.maskImage !== 'none' ? `mask ${style.maskImage}` : '';
      if (clip) out.push(`${name(shape)} clipped by the ${clip} on <${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}>`);
    }
    if (shape.tagName === 'circle') {
      const { width } = shape.getBoundingClientRect();
      if (width < 24) out.push(`${name(shape)} too small, ${Math.round(width * 10) / 10}px wide`);
    }
    const inside = box.left >= visible.left - 1 && box.right <= visible.right + 1 && box.top >= visible.top - 1 && box.bottom <= visible.bottom + 1;
    if (!inside) out.push(`${name(shape)} painted at ${show(box)}, outside ${show(visible)}`);
    for (const control of controls) {
      const covered = box.right > control.left + 0.5 && box.left < control.right - 0.5 && box.bottom > control.top + 0.5 && box.top < control.bottom - 0.5;
      if (covered) out.push(`${name(shape)} painted at ${show(box)}, under the stage's control ${control.name} at ${show(control)}`);
    }
  }
  return out;
}

/**
 * What of the part a step works on is off screen, from its `offScreen`: `curr` and the node above it, or, with `curr`
 * hidden, every lit node, such as one just made. Any node too small and any shape clipped counts too, wherever it is.
 */
export const workedOnOffScreen = ({ view, offScreen }: ListStep): string[] => {
  const curr = view.pointers.find((pointer) => pointer.name === 'curr');
  const nodes = curr ? view.nodes.filter((node) => node.row === 'row' && node.place === curr.place) : view.nodes.filter((node) => node.colour !== 'plain');
  const names = [...(curr ? ["curr's triangle", "curr's label"] : []), ...nodes.flatMap((node) => [`node ${node.value}`, `node ${node.value}'s number`])];
  return offScreen.filter((what) => / too small, | clipped by /.test(what) || names.some((name) => what.startsWith(`${name} painted at `)));
};

/** The shapes of the list drawing that must hold still before a step counts as settled. */
export const LIST_SHAPES = ':scope > circle, :scope > path, :scope > text, :scope > g > path, :scope > g > text';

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
      script: [
        `window.readListView = ${READ_LIST_SOURCE};`,
        `window.recordListStep = ${recordListStep.toString()};`,
        `window.listShownStrength = ${shownStrength.toString()};`,
        `window.listPaintShows = ${paintShows.toString()};`,
        `window.listStrokeShows = ${strokeShows.toString()};`,
        `window.listPaintedBox = ${paintedBox.toString()};`,
        `window.listArrowheadOf = ${arrowheadOf.toString()};`,
        `window.listPaintedShapes = ${JSON.stringify(PAINTED_SHAPES)};`,
        `window.listOffScreen = ${listOffScreen.toString()};`,
      ].join('\n'),
      read: 'readListView',
      record: 'recordListStep',
      offScreen: 'listOffScreen',
      shapes: LIST_SHAPES,
      roles: LIST_ROLES,
    });
  }
}
