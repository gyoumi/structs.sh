import { expect, type Page } from '@playwright/test';
import { parseStep, TransportControls } from './transport-controls';

/** One frame of page time, in ms: the page's clock runs animation frames this far apart while a step is watched. */
const FRAME = 16;
/** Page time a first step gets to end in, in ms. At 5× one lasts well under a second. */
const LONGEST_STEP = 3_000;

/** A smooth move of the stage. Times are in ms of page time since Run, places are the drawing's left edge in px from the stage's. */
interface Pan {
  startsAt: number;
  endsAt: number;
  from: number;
  to: number;
}

/** Where a node was in the stage, frame by frame, while a run's first step played. */
interface FirstStepWatch {
  /** When the readout went from Step 0 to the next, in ms of page time since Run. */
  stepEndsAt: number;
  /** The smooth moves the stage started during the step. A jump isn't one. */
  pans: Pan[];
  /** Frames of the step with the node at least half faded in and wholly inside the stage. */
  framesInside: number;
  /** In the last frame that had the node: its left and right edges, the stage's, and the node's opacity. Null if none did. */
  last: { node: [number, number]; stage: [number, number]; opacity: number } | null;
  /** How far the drawing's left edge was from the stage's, in px: before the run, then in each frame. */
  panFrom: number;
  panned: number[];
}

/**
 * Calls `run`, which should start a run, and watches the node numbered `value` in every frame until the run's first
 * step ends. The numbers and circles are the ones StageGeometry reads.
 *
 * How fast the machine draws makes no difference: the page's clock is stopped, then run a frame at a time, and the
 * stage's CSS transition, which that clock doesn't drive, is paused and moved along with it. Call `page.clock.install()`
 * before opening the page. The clock runs on when this returns.
 */
export const watchFirstStep = async (page: Page, value: number, run: () => Promise<void>, context: string): Promise<FirstStepWatch> => {
  const transport = new TransportControls(page);
  const stage = await page.getByRole('application').first().elementHandle();
  const readout = await transport.stepReadout.elementHandle();
  if (!stage || !readout) throw new Error(`${context}: the page has no stage or no step readout`);
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 60_000);
  const watcher = await page.evaluateHandle(
    ([app, steps, wanted]) => {
      const canvas = app.querySelector('#visualiser-canvas');
      if (!canvas) throw new Error('the stage has no #visualiser-canvas');
      const place = () => Math.round(canvas.getBoundingClientRect().left - app.getBoundingClientRect().left);
      const ran = performance.now();
      const sinceRun = () => Math.round(performance.now() - ran);
      const seen: FirstStepWatch = { stepEndsAt: NaN, pans: [], framesInside: 0, last: null, panFrom: place(), panned: [] };
      let moving: { animation: Animation; startsAt: number } | null = null;

      // Runs as soon as the page has restyled the canvas, before the browser can draw it. getAnimations() starts the transition.
      const hold = () => {
        const animation = canvas.getAnimations().find((each) => each instanceof CSSTransition && each.transitionProperty === 'transform');
        if (!animation || animation === moving?.animation) return;
        const startsAt = sinceRun();
        const lasts = Number(animation.effect?.getComputedTiming().endTime);
        animation.pause();
        animation.currentTime = lasts;
        const to = place();
        animation.currentTime = 0;
        seen.pans.push({ startsAt, endsAt: startsAt + Math.round(lasts), from: place(), to });
        moving = { animation, startsAt };
      };
      new MutationObserver(hold).observe(canvas, { attributes: true });
      new MutationObserver(() => {
        if (Number.isNaN(seen.stepEndsAt) && /^\s*Step [1-9]/.test(steps.textContent ?? '')) seen.stepEndsAt = sinceRun();
      }).observe(steps, { childList: true, characterData: true, subtree: true });

      const opacityOf = (el: Element) => {
        let opacity = 1;
        for (let at: Element | null = el; at && at !== app; at = at.parentElement) {
          const style = getComputedStyle(at);
          opacity *= style.display === 'none' || style.visibility === 'hidden' ? 0 : Number(style.opacity);
        }
        return opacity;
      };
      /** Moves the stage's transition to the page's time, then looks at the frame. */
      const look = () => {
        // An idle one was cancelled by a later move, and setting its time would bring it back.
        if (moving && moving.animation.playState !== 'idle') moving.animation.currentTime = sinceRun() - moving.startsAt;
        seen.panned.push(place());
        const text = Array.from(app.querySelectorAll('svg text')).find((el) => el.textContent?.trim() === String(wanted));
        const circle = text?.previousElementSibling;
        if (!text || !circle) return;
        const opacity = Math.min(opacityOf(circle), opacityOf(text));
        const [node, area] = [circle.getBoundingClientRect(), app.getBoundingClientRect()];
        const inside = node.width > 0 && node.left >= area.left - 1 && node.right <= area.right + 1 && node.top >= area.top - 1 && node.bottom <= area.bottom + 1;
        if (inside && opacity >= 0.5) seen.framesInside += 1;
        seen.last = { node: [Math.round(node.left), Math.round(node.right)], stage: [Math.round(area.left), Math.round(area.right)], opacity: Math.round(opacity * 100) / 100 };
      };
      /** What was seen before the step ended. The next step's pan starts in the frame that ends it, so isn't one of the pans. */
      const end = (): FirstStepWatch => {
        if (Number.isNaN(seen.stepEndsAt)) throw new Error(`the readout went from Step 0 to "${steps.textContent}", not to a later step`);
        return { ...seen, pans: seen.pans.filter((pan) => pan.startsAt < seen.stepEndsAt) };
      };
      return { look, end };
    },
    [stage, readout, value] as const,
  );

  const watch = async (): Promise<FirstStepWatch> => {
    const step = async () => parseStep(await transport.readout())?.step;
    await expect.poll(step, { message: `${context}: the step the readout shows after Run, before the page's clock moves` }).toBe(0);
    for (let time = 0; time < LONGEST_STEP; time += FRAME) {
      await page.clock.runFor(FRAME);
      if ((await step()) !== 0) return watcher.evaluate((watching) => watching.end());
      await watcher.evaluate((watching) => watching.look());
    }
    throw new Error(`${context}: ${LONGEST_STEP}ms of page time after Run the readout was still at Step 0`);
  };
  // `run` may wait for frames after its click, so the clock has to go on for it to finish.
  const [watched] = await Promise.all([watch().finally(() => page.clock.resume()), run()]);
  return watched;
};

/** The places the stage was at part of the way from where it was before the run to where it was as the first step ended. */
export const placesDuringPan = ({ panFrom, panned }: FirstStepWatch): number[] => {
  const to = panned.at(-1) ?? panFrom;
  return panned.filter((at) => at > Math.min(panFrom, to) + 2 && at < Math.max(panFrom, to) - 2);
};

/** How long the stage takes to pan or zoom at its current speed, in ms. Only while its last move was a smooth one, such as Zoom in. */
export const panDuration = async (page: Page, context: string): Promise<number> => {
  const canvas = page.locator('#visualiser-canvas');
  await expect(canvas, `${context}: the page should draw #visualiser-canvas`).toBeVisible();
  return canvas.evaluate((svg) => Math.round(parseFloat(getComputedStyle(svg).transitionDuration) * 1000));
};
