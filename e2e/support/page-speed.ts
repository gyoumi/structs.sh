import type { Page } from '@playwright/test';

/**
 * Runs what draws on a page `speed` times faster, from before it loads: performance.now(), the timestamps animation
 * frames get, and (through the DevTools protocol, so Chromium only) the animations the browser runs itself, which
 * Framer Motion uses for opacity. svg.js and Framer Motion time their motions by these alone.
 *
 * Date.now(), setTimeout and setInterval keep real time, so nothing else the page times changes: a toast still
 * shows for its 2 s, and the debugger still gives a program's worker its full time limit.
 *
 * The browser still draws real frames, about 60 a second, so React, Framer Motion and svg.js take turns as they do
 * for a user; each frame is just `speed` times further on. Playwright's own fake clock wasn't used: it moves page
 * time in jumps between frames, and Framer Motion then left list arrows drawn at the canvas's origin (about one step
 * in a hundred), which never happens in real time.
 */
export const speedUp = async (page: Page, speed: number): Promise<void> => {
  if (speed === 1) return;
  await page.addInitScript((factor) => {
    const realNow = performance.now.bind(performance);
    const start = realNow();
    const now = () => start + (realNow() - start) * factor;
    performance.now = now;
    const realFrame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => realFrame(() => callback(now()));
  }, speed);
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('Animation.enable');
  await devtools.send('Animation.setPlaybackRate', { playbackRate: speed });
};
