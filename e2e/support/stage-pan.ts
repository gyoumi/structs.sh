import { expect, type Page } from '@playwright/test';
import { TransportControls } from './transport-controls';

/** Where a node was in the stage, frame by frame, while a run's first step played. */
interface FirstStepWatch {
  /** Frames painted while the readout showed Step 0, which is while the first step plays. */
  frames: number;
  /** How many of those had the node at least half faded in and wholly inside the stage. */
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
 */
export const watchFirstStep = async (page: Page, value: number, run: () => Promise<void>, context: string): Promise<FirstStepWatch> => {
  const stage = await page.getByRole('application').first().elementHandle();
  const toolbar = await new TransportControls(page).toolbar.elementHandle();
  if (!stage || !toolbar) throw new Error(`${context}: the page has no stage or no Playback toolbar`);
  const watching = page.evaluate(
    ([app, bar, wanted]) =>
      new Promise<FirstStepWatch | string>((resolve) => {
        const seen: FirstStepWatch = { frames: 0, framesInside: 0, last: null, panFrom: 0, panned: [] };
        const started = performance.now();
        const step = () => {
          const readout = Array.from(bar.parentElement?.querySelectorAll('*') ?? []).find((el) => /^Step \d+ of \d+$/.test(el.textContent ?? ''));
          return readout ? Number(/^Step (\d+)/.exec(readout.textContent ?? '')?.[1]) : null;
        };
        const opacityOf = (el: Element) => {
          let opacity = 1;
          for (let at: Element | null = el; at && at !== app; at = at.parentElement) {
            const style = getComputedStyle(at);
            opacity *= style.display === 'none' || style.visibility === 'hidden' ? 0 : Number(style.opacity);
          }
          return opacity;
        };
        const look = () => {
          const now = step();
          const canvas = app.querySelector('#visualiser-canvas');
          const pan = Math.round((canvas?.getBoundingClientRect().left ?? NaN) - app.getBoundingClientRect().left);
          if (now !== null && now > 0) return resolve(seen);
          if (performance.now() - started > 15_000) return resolve(`15 s after Run the readout was at ${now === null ? 'no step' : `Step ${now}`}, not past the first step`);
          if (now === null) seen.panFrom = pan;
          if (now === 0) {
            seen.frames += 1;
            seen.panned.push(pan);
            const text = Array.from(app.querySelectorAll('svg text')).find((el) => el.textContent?.trim() === String(wanted));
            const circle = text?.previousElementSibling;
            if (text && circle) {
              const opacity = Math.min(opacityOf(circle), opacityOf(text));
              const [node, area] = [circle.getBoundingClientRect(), app.getBoundingClientRect()];
              const inside = node.width > 0 && node.left >= area.left - 1 && node.right <= area.right + 1 && node.top >= area.top - 1 && node.bottom <= area.bottom + 1;
              if (inside && opacity >= 0.5) seen.framesInside += 1;
              seen.last = { node: [Math.round(node.left), Math.round(node.right)], stage: [Math.round(area.left), Math.round(area.right)], opacity: Math.round(opacity * 100) / 100 };
            }
          }
          requestAnimationFrame(look);
        };
        look();
      }),
    [stage, toolbar, value] as const,
  );
  const [watched] = await Promise.all([watching, run()]);
  if (typeof watched === 'string') throw new Error(`${context}: ${watched}`);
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
