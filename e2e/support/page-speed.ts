import type { Page } from '@playwright/test';

/**
 * Runs every clock a page has `speed` times faster, from before it loads: performance.now(), Date.now(), the
 * timestamps animation frames get, setTimeout and setInterval, and (through the DevTools protocol, so Chromium
 * only) the animations the browser runs itself, which Framer Motion uses for opacity.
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
    const realDateNow = Date.now;
    const startDate = realDateNow();
    Date.now = () => startDate + (realDateNow() - startDate) * factor;
    const realFrame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => realFrame(() => callback(now()));
    const realTimeout = window.setTimeout.bind(window);
    const realInterval = window.setInterval.bind(window);
    const timers = window as unknown as Record<'setTimeout' | 'setInterval', (handler: TimerHandler, ms?: number, ...rest: unknown[]) => number>;
    timers.setTimeout = (handler, ms = 0, ...rest) => realTimeout(handler, (Number(ms) || 0) / factor, ...rest);
    timers.setInterval = (handler, ms = 0, ...rest) => realInterval(handler, (Number(ms) || 0) / factor, ...rest);
  }, speed);
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('Animation.enable');
  await devtools.send('Animation.setPlaybackRate', { playbackRate: speed });
};
