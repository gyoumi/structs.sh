import { expect, type Page } from '@playwright/test';
import { TransportControls } from './transport-controls';

/** Where a node was in the stage, frame by frame, while a run's first step played. */
interface FirstStepWatch {
  /** Frames painted while the readout showed Step 0, which is while the first step plays. */
  frames: number;
  /** How many of those had the node drawn wholly inside the stage. */
  framesInside: number;
  /** In the last frame that drew the node: its left and right edges, and the stage's. Null if none did. */
  last: { node: [number, number]; stage: [number, number] } | null;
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
        const seen: FirstStepWatch = { frames: 0, framesInside: 0, last: null };
        const started = performance.now();
        const step = () => {
          const readout = Array.from(bar.parentElement?.querySelectorAll('*') ?? []).find((el) => /^Step \d+ of \d+$/.test(el.textContent ?? ''));
          return readout ? Number(/^Step (\d+)/.exec(readout.textContent ?? '')?.[1]) : null;
        };
        const look = () => {
          const now = step();
          if (now !== null && now > 0) return resolve(seen);
          if (performance.now() - started > 15_000) return resolve(`15 s after Run the readout was at ${now === null ? 'no step' : `Step ${now}`}, not past the first step`);
          if (now === 0) {
            seen.frames += 1;
            const text = Array.from(app.querySelectorAll('svg text')).find((el) => el.textContent?.trim() === String(wanted));
            const circle = text?.previousElementSibling;
            if (circle) {
              const [node, area] = [circle.getBoundingClientRect(), app.getBoundingClientRect()];
              const inside = node.width > 0 && node.left >= area.left - 1 && node.right <= area.right + 1 && node.top >= area.top - 1 && node.bottom <= area.bottom + 1;
              if (inside) seen.framesInside += 1;
              seen.last = { node: [Math.round(node.left), Math.round(node.right)], stage: [Math.round(area.left), Math.round(area.right)] };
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

/** How long the stage takes to pan or zoom at its current speed, in ms. Only while its last move was a smooth one, such as Zoom in. */
export const panDuration = async (page: Page, context: string): Promise<number> => {
  const canvas = page.locator('#visualiser-canvas');
  await expect(canvas, `${context}: the page should draw #visualiser-canvas`).toBeVisible();
  return canvas.evaluate((svg) => Math.round(parseFloat(getComputedStyle(svg).transitionDuration) * 1000));
};
