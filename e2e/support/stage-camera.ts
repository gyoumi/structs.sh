import { expect, type Page } from '@playwright/test';
import { type ScreenRect, within } from './hash-table-chaining-page';
import { TransportControls } from './transport-controls';

/**
 * Where the stage's camera is, how it got there, and what of the drawing it shows ("Looks and a tidy", 11d in section 28 of
 * docs/structs-compiler.md). Places are in CSS px from the stage's top left. Works for lists and for hash tables.
 */

/** One part of the drawing, such as `bucket 3`, `arc`, `pointer` or `shape 4 (circle)`. */
interface Part {
  name: string;
  box: ScreenRect;
}

/** What the stage shows at one moment. */
export interface StageView {
  camera: { x: number; y: number; scale: number };
  /** The stage less its top inset, which the data buttons take. The full width, though the zoom buttons take a corner. */
  room: ScreenRect;
  zoomButtons: Part[];
  /** The hash table's shown buckets, wrap arc and probe pointer. */
  table: Part[];
  /** Every shown shape and text, whatever the drawing is. */
  shapes: Part[];
}

/** One time the page moved the camera: where from and to, and whether it glides there or jumps. */
interface CameraMove {
  how: 'glides' | 'jumps' | 'cut short';
  from: string;
  to: string;
}

const readStageView = (page: Page): Promise<StageView> =>
  page.getByRole('application').first().evaluate((app): StageView => {
    const svg = app.querySelector<SVGSVGElement>('#visualiser-canvas');
    if (!svg) throw new Error('the stage has no #visualiser-canvas');
    const stage = app.getBoundingClientRect();
    const round = (n: number) => Math.round(n * 10) / 10;
    const boxOf = (el: Element): ScreenRect => {
      const b = el.getBoundingClientRect();
      return { left: round(b.left - stage.left), top: round(b.top - stage.top), right: round(b.right - stage.left), bottom: round(b.bottom - stage.top) };
    };
    const shown = (el: Element) => {
      if (el.closest('defs, marker, clipPath, mask')) return false;
      for (let node: Element | null = el; node && node !== app; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
      }
      return true;
    };
    const partsOf = (selector: string, name: (el: Element, i: number) => string) =>
      Array.from(svg.querySelectorAll(selector))
        .filter(shown)
        .map((el, i) => ({ name: name(el, i), box: boxOf(el) }))
        .filter(({ box }) => box.right > box.left || box.bottom > box.top);
    const buckets = Array.from(svg.querySelectorAll('[data-hash-slot]'))
      .filter(shown)
      .flatMap((slot) => {
        const box = slot.querySelector('[data-hash-box]');
        return box ? [{ name: `bucket ${slot.getAttribute('data-hash-slot')}`, box: boxOf(box) }] : [];
      });
    const matrix = new DOMMatrix(getComputedStyle(svg).transform);
    const insetTop = parseFloat(getComputedStyle(app).getPropertyValue('--fit-inset-top')) || 0;
    const zoom = document.querySelector('[role="toolbar"][aria-label="Zoom"]');
    return {
      camera: { x: round(matrix.e), y: round(matrix.f), scale: Math.round(matrix.a * 1000) / 1000 },
      room: { left: 0, top: insetTop, right: round(stage.width), bottom: round(stage.height) },
      zoomButtons: Array.from(zoom?.querySelectorAll('button') ?? []).map((el) => ({ name: el.getAttribute('aria-label') ?? '?', box: boxOf(el) })),
      table: [...buckets, ...partsOf('[data-hash-wrap]', () => 'arc'), ...partsOf('[data-hash-pointer]', () => 'pointer')],
      shapes: partsOf('circle, line, path, polygon, polyline, rect, text', (el, i) => `shape ${i} (${el.tagName}${el.textContent?.trim() ? ` ${el.textContent.trim()}` : ''})`),
    };
  });

/** Waits for playback, the camera and the drawing to stop moving, then returns what the stage shows. */
export const settledStageView = async (page: Page, context: string): Promise<StageView> => {
  const transport = new TransportControls(page);
  let previous = '';
  let view: StageView | undefined;
  await expect
    .poll(
      async () => {
        view = await readStageView(page);
        const now = JSON.stringify([view, await transport.progress(context)]);
        const still = now === previous;
        previous = now;
        return still;
      },
      { intervals: [250], message: `${context}: the stage's camera and drawing should stop moving` },
    )
    .toBe(true);
  return view!;
};

/**
 * Does `action`, which can be several clicks, before the page runs its next animation frame: its clock, which runs them, is stopped
 * meanwhile. Then lets a few frames run, for what the page put off to them. Call `page.clock.install()` before opening the page.
 */
export const beforeNextFrame = async (page: Page, action: () => Promise<void>): Promise<void> => {
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 60_000);
  await action();
  await page.clock.resume();
  await page.evaluate(async () => {
    for (let frame = 0; frame < 4; frame += 1) await new Promise((resolve) => requestAnimationFrame(resolve));
  });
};

/** Presses Next step, and returns what the stage shows once the step is over. */
export const nextStageView = async (page: Page, context: string): Promise<StageView> => {
  const transport = new TransportControls(page);
  const before = await transport.progress(context);
  await transport.stepForward();
  await expect.poll(() => transport.progress(context), { message: `${context}: Next step from progress ${before} should move Animation progress` }).not.toBe(before);
  return settledStageView(page, context);
};

/** From a run skipped to its end: what the stage shows there, Back to the start, and after each Next step to the end again. */
export const stageViewsOfRun = async (page: Page, context: string): Promise<{ at: string; view: StageView }[]> => {
  const transport = new TransportControls(page);
  const views = [{ at: 'skipped to the end', view: await settledStageView(page, `${context}, skipped to the end`) }];
  await transport.rewind();
  views.push({ at: 'step 0', view: await settledStageView(page, `${context}, Back to the start`) });
  while ((await transport.roundedProgress(context)) < 100) {
    const at = `step ${views.length - 1}`;
    if (views.length > 40) throw new Error(`${context}: more than 40 Next step presses without reaching the end`);
    views.push({ at, view: await nextStageView(page, `${context}, ${at}`) });
  }
  return views;
};

const overlap = (a: ScreenRect, b: ScreenRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** Which of `parts` are not wholly on the stage, below its data buttons, or have a zoom button over them. [] when all can be seen. */
export const hiddenParts = ({ room, zoomButtons }: StageView, parts: Part[]): string[] =>
  parts.flatMap(({ name, box }) => [
    ...(within(box, room) ? [] : [`${name} at ${JSON.stringify(box)} is not wholly inside the stage, ${JSON.stringify(room)}`]),
    ...zoomButtons.filter((button) => overlap(box, button.box)).map((button) => `${name} at ${JSON.stringify(box)} is under ${button.name} at ${JSON.stringify(button.box)}`),
  ]);

export const describeCamera = ({ camera }: StageView): string => `(${camera.x}, ${camera.y}) at ${camera.scale}`;

/** Whether two views have the camera in the same place, to 1px, which a label measured in another font can move it by. */
export const sameCamera = (a: StageView, b: StageView): boolean =>
  Math.abs(a.camera.x - b.camera.x) <= 1 && Math.abs(a.camera.y - b.camera.y) <= 1 && Math.abs(a.camera.scale - b.camera.scale) <= 0.002;

/** The views whose camera isn't where the first one's is, by name. */
export const cameraMoves = (views: { at: string; view: StageView }[]): string[] =>
  views.filter(({ view }) => !sameCamera(view, views[0].view)).map(({ at, view }) => `${at}: ${describeCamera(view)}, not ${describeCamera(views[0].view)}`);

/** Which of the moves `watchCamera` noted went somewhere other than where `view` has the camera, to the pixel `sameCamera` allows. */
export const movesAwayFrom = (view: StageView, moves: CameraMove[]): string[] =>
  moves.flatMap(({ how, from, to }) => {
    const [x, y, scale] = (to.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
    return sameCamera(view, { ...view, camera: { x, y, scale } }) ? [] : [`${how} from ${from} to ${to}`];
  });

/**
 * From now on, notes each time the page moves the camera, and returns a reader of the moves so far. A move glides when a
 * CSS transition carries the canvas from its old place, and is cut short when that transition is dropped before its end
 * with no other in its place. This is read as the page changes the canvas, not from where the canvas is some
 * time later, so how fast the machine draws makes no difference.
 */
export const watchCamera = async (page: Page): Promise<() => Promise<CameraMove[]>> => {
  const canvas = page.locator('#visualiser-canvas');
  await expect(canvas, 'the page should draw #visualiser-canvas before its camera is watched').toBeVisible();
  const watcher = await canvas.evaluateHandle((svg) => {
    const moves: CameraMove[] = [];
    let place = (svg as SVGSVGElement).style.transform;
    let gliding: Animation | null = null;
    const look = () => {
      const now = (svg as SVGSVGElement).style.transform;
      // Reading the animations starts the transition of a style that has just changed.
      const running = svg.getAnimations().find((each) => each instanceof CSSTransition && each.transitionProperty === 'transform') ?? null;
      if (now !== place) moves.push({ how: running && running !== gliding ? 'glides' : 'jumps', from: place, to: now });
      else if (gliding && !running && gliding.playState === 'idle') moves.push({ how: 'cut short', from: place, to: now });
      place = now;
      gliding = running;
    };
    const observer = new MutationObserver(look);
    observer.observe(svg, { attributes: true });
    return () => {
      if (observer.takeRecords().length > 0) look();
      return moves;
    };
  });
  return () => watcher.evaluate((read) => read());
};

/** The bucket the shown probe pointer is under, such as `bucket 3`, or null when it is hidden. */
export const probedBucket = ({ table }: StageView): string | null => {
  const middle = ({ box }: Part) => (box.left + box.right) / 2;
  const pointer = table.find(({ name }) => name === 'pointer');
  return table.find((part) => pointer !== undefined && part.name.startsWith('bucket') && Math.abs(middle(part) - middle(pointer)) <= 2)?.name ?? null;
};

/**
 * Which buckets the pointer moved to out of sight, in a run's views in order. The stage pans to a step's bucket as the step
 * before ends, so each bucket should be in view there already.
 */
export const probedOutOfView = (views: { at: string; view: StageView }[]): string[] =>
  views.slice(1).flatMap(({ at, view }, i) => {
    const bucket = probedBucket(view);
    const before = views[i];
    return hiddenParts(before.view, before.view.table.filter(({ name }) => name === bucket)).map((problem) => `${bucket}, probed at ${at}, as ${before.at} ended: ${problem}`);
  });
