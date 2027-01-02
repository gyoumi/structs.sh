import { expect, type Page } from '@playwright/test';
import type { CrumbsStageView } from './crumbs-stage-view';
import { MobileDebugger } from './debugger-mobile';
import type { DebuggerPage } from './debugger-page';

export type ScreenshotViewport = 'desktop' | 'phone';
export type ScreenshotTheme = 'light' | 'dark';

/**
 * Guard against accidentally running screenshot specs against host fonts instead of the
 * pinned Docker image. Set SCREENSHOTS_ALLOW_HOST=1 only for local debugging.
 */
export function assertDockerBrowser(): void {
  if (!process.env.PW_SCREENSHOT_WS_ENDPOINT && !process.env.SCREENSHOTS_ALLOW_HOST) {
    throw new Error(
      'Screenshot baselines must run inside Docker so font rendering matches CI. ' +
        'Run `pnpm run e2e:screenshots` (or `pnpm run e2e:screenshots:update` to update baselines).',
    );
  }
}

/** Pins `new Date()` so year-dependent text (such as the landing footer) never drifts across machines or years. */
export async function pinScreenshotClock(page: Page): Promise<void> {
  await page.clock.setFixedTime(new Date('2026-12-21T00:00:00Z'));
}

/**
 * Opens hello.c in the debugger in the requested theme, waits for the background compiler
 * preload to finish so no "Loading compiler N%" progress text fluctuates, verifies Ace has
 * painted the file, and confirms the Code pane is active on phones.
 */
export async function openDebuggerForScreenshot(
  debuggerPage: DebuggerPage,
  { viewport, theme }: { viewport: ScreenshotViewport; theme: ScreenshotTheme },
): Promise<void> {
  await debuggerPage.page.addInitScript((dark) => {
    localStorage.setItem('darkMode', JSON.stringify(dark));
  }, theme === 'dark');
  await debuggerPage.openProgram('hello.c');
  await debuggerPage.waitForCompilerDownload();
  if (viewport === 'phone') {
    await new MobileDebugger(debuggerPage).expectPane('Code');
  }
  await expect(
    debuggerPage.page.locator('.ace_scroller'),
    `debugger (${viewport}-${theme}): Ace editor should have rendered hello.c before screenshotting`,
  ).toContainText('hello from structs');
}

/**
 * Waits for web fonts and all <img> elements to decode, clears focus so transient focus rings
 * cannot flake, scrolls the page to the top and the code list to the deterministic 6px-margin
 * offset for its current line, and waits two animation frames for layout and paint to settle.
 */
export async function prepareForScreenshot(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      Array.from(document.images, (img) =>
        img.complete
          ? img.decode().catch(() => {})
          : new Promise<void>((resolve) => {
              img.addEventListener(
                'load',
                () => {
                  void img.decode().catch(() => {}).finally(resolve);
                },
                { once: true },
              );
              img.addEventListener('error', () => resolve(), { once: true });
            }),
      ),
    );
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    // Put the code panel at the exact top-aligned scroll offset that keeps the current line
    // within CodeListing's 6px margin, regardless of earlier lines visited before Skip to end.
    const codeList = document.querySelector<HTMLElement>('ol[aria-label="Code for this operation"]');
    if (codeList) {
      let scroller: HTMLElement | null = codeList;
      while (scroller && scroller !== document.body) {
        const { overflowY } = getComputedStyle(scroller);
        if ((overflowY === 'auto' || overflowY === 'scroll') && scroller.scrollHeight > scroller.clientHeight) {
          break;
        }
        scroller = scroller.parentElement;
      }
      if (scroller && scroller !== document.body) {
        scroller.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        const current = codeList.querySelector<HTMLElement>('[data-current]');
        if (current) {
          const item = current.getBoundingClientRect();
          const box = scroller.getBoundingClientRect();
          const below = item.bottom - (box.bottom - 6);
          if (below > 0) scroller.scrollBy({ top: below, behavior: 'instant' });
        }
      }
    }
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  });
}

/** Waits for web fonts before running a visualiser operation whose SVG text measures font metrics. */
export async function waitForWebFonts(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

/** Confirms the Playback toolbar has finished its run and settled on the Replay button. */
export async function expectReplayReady(page: Page, context: string): Promise<void> {
  await expect(
    page.getByRole('toolbar', { name: 'Playback' }).getByRole('button', { name: 'Replay', exact: true }),
    `${context}: Playback toolbar should offer Replay once the run has finished`,
  ).toBeVisible();
}

/**
 * Waits for CRUMBS playback to finish (Replay button visible) and for every stage's colours
 * and drawn numbers to stop changing. Works on both desktop and phone viewports.
 */
export async function waitForCrumbsToSettle(page: Page, crumbsStage: CrumbsStageView, context: string): Promise<void> {
  await expectReplayReady(page, context);
  let previous = '';
  await expect
    .poll(
      async () => {
        const looks = await crumbsStage.looks();
        const contents = await crumbsStage.contents();
        if (looks.length === 0) return false;
        const now = JSON.stringify({ looks, contents });
        const settled = now === previous;
        previous = now;
        return settled;
      },
      { intervals: [200], message: `${context}: CRUMBS stage colours and drawn values should stop changing` },
    )
    .toBe(true);
}
